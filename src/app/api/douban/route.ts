import { NextResponse } from 'next/server';

import { DoubanItem, DoubanResult } from '@/lib/types';

export const runtime = 'edge';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36';

// 豆瓣上游从边缘节点访问偏慢（实测 3-7 秒）且偶发限流：
// 单次 8 秒超时，失败自动重试一次，避免一次抖动就整栏「加载失败」。
async function fetchDouban(url: string, accept: string): Promise<Response> {
  const attempt = async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': UA,
          Referer: 'https://movie.douban.com/',
          Accept: accept,
        },
      });
      if (!response.ok) {
        throw new Error(`HTTP error! Status: ${response.status}`);
      }
      // 在超时窗口内把 body 读完再返回
      const body = await response.text();
      return new Response(body, { status: response.status });
    } finally {
      clearTimeout(timeoutId);
    }
  };
  try {
    return await attempt();
  } catch {
    await new Promise((r) => setTimeout(r, 800));
    return attempt();
  }
}

async function fetchDoubanJson(url: string): Promise<any> {
  const res = await fetchDouban(url, 'application/json, text/plain, */*');
  return JSON.parse(await res.text());
}

// 豆瓣旧接口 j/search_subjects 对部分 tv 标签（美剧/日剧/日本动画）已返回空列表，
// 改走 j/new_search_subjects（豆瓣现行探索接口）按地区/标签过滤，返回结构与旧接口对齐。
const NEW_API_TAGS: Record<string, Record<string, string>> = {
  美剧: { tags: '电视剧', countries: '美国' },
  日剧: { tags: '电视剧', countries: '日本' },
  日本动画: { tags: '日本动画' },
  动漫: { tags: '日本动画' },
};

interface NewSearchItem {
  id: string;
  title: string;
  cover: string;
  rate: string;
}

async function fetchNewSearchSubjects(
  filters: Record<string, string>,
  pageSize: number,
  pageStart: number
): Promise<DoubanItem[]> {
  // 新接口每页固定 20 条；需要的页并行拉取，避免串行等待叠加超时
  const pageCount = Math.ceil(pageSize / 20);
  const starts = Array.from(
    { length: pageCount },
    (_, i) => pageStart + i * 20
  );
  const results = await Promise.allSettled(
    starts.map(async (start) => {
      const params = new URLSearchParams({
        sort: 'U',
        range: '0,10',
        start: String(start),
        ...filters,
      });
      const data = await fetchDoubanJson(
        `https://movie.douban.com/j/new_search_subjects?${params.toString()}`
      );
      return (data.data || []) as NewSearchItem[];
    })
  );
  const items: DoubanItem[] = [];
  const seen = new Set<string>();
  let anyOk = false;
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    anyOk = true;
    for (const item of r.value) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push({
        id: item.id,
        title: item.title,
        poster: item.cover,
        rate: item.rate,
      });
    }
  }
  if (!anyOk) {
    throw (results[0] as PromiseRejectedResult).reason;
  }
  return items.slice(0, pageSize);
}

async function fetchTop250(pageStart: number): Promise<DoubanItem[]> {
  const res = await fetchDouban(
    `https://movie.douban.com/top250?start=${pageStart}&filter=`,
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
  );
  const html = await res.text();

  // 通过正则同时捕获影片 id、标题、封面以及评分
  const moviePattern =
    /<div class="item">[\s\S]*?<a[^>]+href="https?:\/\/movie\.douban\.com\/subject\/(\d+)\/"[\s\S]*?<img[^>]+alt="([^"]+)"[^>]*src="([^"]+)"[\s\S]*?<span class="rating_num"[^>]*>([^<]*)<\/span>[\s\S]*?<\/div>/g;
  const movies: DoubanItem[] = [];
  let match;

  while ((match = moviePattern.exec(html)) !== null) {
    movies.push({
      id: match[1],
      title: match[2],
      poster: match[3].replace(/^http:/, 'https:'),
      rate: match[4] || '',
    });
  }
  if (movies.length === 0) {
    throw new Error('Top250 页面解析为空');
  }
  return movies;
}

async function fetchList(
  type: string,
  tag: string,
  pageSize: number,
  pageStart: number
): Promise<DoubanItem[]> {
  if (tag === 'top250') {
    return fetchTop250(pageStart);
  }
  if (type === 'tv' && NEW_API_TAGS[tag]) {
    return fetchNewSearchSubjects(NEW_API_TAGS[tag], pageSize, pageStart);
  }
  const data = await fetchDoubanJson(
    `https://movie.douban.com/j/search_subjects?type=${type}&tag=${encodeURIComponent(
      tag
    )}&sort=recommend&page_limit=${pageSize}&page_start=${pageStart}`
  );
  const subjects = data.subjects || [];
  return subjects.map((item: any) => ({
    id: item.id,
    title: item.title,
    poster: item.cover,
    rate: item.rate,
  }));
}

function clientResponse(body: string) {
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=600, stale-while-revalidate=86400',
    },
  });
}

// 边缘缓存：10 分钟内直接返回缓存（秒开）；过期后回源刷新；
// 回源失败时返回旧缓存兜底，栏目不再因为豆瓣抖动而「加载失败」。
const FRESH_MS = 600_000;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const type = searchParams.get('type');
  const tag = searchParams.get('tag');
  const pageSize = parseInt(searchParams.get('pageSize') || '16');
  const pageStart = parseInt(searchParams.get('pageStart') || '0');

  if (!type || !tag) {
    return NextResponse.json(
      { error: '缺少必要参数: type 或 tag' },
      { status: 400 }
    );
  }
  if (!['tv', 'movie'].includes(type)) {
    return NextResponse.json(
      { error: 'type 参数必须是 tv 或 movie' },
      { status: 400 }
    );
  }
  if (pageSize < 1 || pageSize > 100) {
    return NextResponse.json(
      { error: 'pageSize 必须在 1-100 之间' },
      { status: 400 }
    );
  }
  if (pageStart < 0) {
    return NextResponse.json(
      { error: 'pageStart 不能小于 0' },
      { status: 400 }
    );
  }

  // 规范化缓存键：去掉 v 等无关参数，首页与栏目页同参共享一份缓存
  const cacheUrl = new URL(request.url);
  cacheUrl.search = `?type=${type}&tag=${encodeURIComponent(
    tag
  )}&pageSize=${pageSize}&pageStart=${pageStart}`;
  const cacheKey = new Request(cacheUrl.toString());
  const cache =
    typeof caches !== 'undefined' ? (caches as any).default : null;

  let staleBody: string | null = null;
  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const cachedAt = Number(hit.headers.get('x-cached-at') || 0);
        const body = await hit.text();
        if (Date.now() - cachedAt < FRESH_MS) {
          return clientResponse(body);
        }
        staleBody = body;
      }
    } catch {
      // 缓存不可用时直接回源
    }
  }

  try {
    const list = await fetchList(type, tag, pageSize, pageStart);
    const result: DoubanResult = { code: 200, message: '获取成功', list };
    const body = JSON.stringify(result);
    if (cache) {
      try {
        await cache.put(
          cacheKey,
          new Response(body, {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'public, max-age=604800',
              'x-cached-at': String(Date.now()),
            },
          })
        );
      } catch {
        // 写缓存失败不影响本次返回
      }
    }
    return clientResponse(body);
  } catch (error) {
    if (staleBody) {
      return clientResponse(staleBody);
    }
    return NextResponse.json(
      { error: '获取豆瓣数据失败', details: (error as Error).message },
      { status: 500 }
    );
  }
}
