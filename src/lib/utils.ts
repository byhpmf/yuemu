import type { SearchResult } from './types';

// ---------- 多季聚合 ----------
// 解析标题里的季信息：第X季（中文/阿拉伯数字）、Season X、S0X 结尾、之XX篇
export interface SeasonParse {
  base: string;
  season: number | null;
  part: string | null;
}

const CN_NUM: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};

function parseCnSeason(str: string): number | null {
  if (/^\d+$/.test(str)) return parseInt(str, 10);
  if (str === '十') return 10;
  const ti = str.indexOf('十');
  if (ti >= 0) {
    const high = ti === 0 ? 1 : CN_NUM[str[ti - 1]];
    const low = ti === str.length - 1 ? 0 : CN_NUM[str[ti + 1]];
    if (high === undefined || low === undefined) return null;
    return high * 10 + low;
  }
  return CN_NUM[str] ?? null;
}

export function parseSeasonTitle(raw: string): SeasonParse {
  const t = (raw || '').replace(/\s+/g, '');
  let m = t.match(/^(.*?)第([一二三四五六七八九十\d]+)季(.*)$/);
  if (m) {
    const n = parseCnSeason(m[2]);
    if (n !== null) {
      return {
        base: (m[1] + m[3]).replace(/[之·\-—:：]$/, ''),
        season: n,
        part: null,
      };
    }
  }
  m = t.match(/^(.*?)season(\d{1,2})(.*)$/i);
  if (m) {
    return {
      base: (m[1] + m[3]).replace(/[之·\-—:：]$/, ''),
      season: parseInt(m[2], 10),
      part: null,
    };
  }
  // 篇：优先按「之」切分；没有「之」时按常见篇名长度（4 字名+篇=5）切分
  if (t.endsWith('篇')) {
    const zhiIdx = t.lastIndexOf('之');
    if (zhiIdx > 0 && t.length - zhiIdx <= 8) {
      return { base: t.slice(0, zhiIdx), season: null, part: t.slice(zhiIdx + 1) };
    }
    for (const partLen of [5, 4, 3, 6]) {
      if (t.length - partLen >= 2) {
        return {
          base: t.slice(0, t.length - partLen),
          season: null,
          part: t.slice(t.length - partLen),
        };
      }
    }
  }
  return { base: t, season: null, part: null };
}

export interface SeasonGroup {
  label: string;
  items: SearchResult[];
}

// 把同基础名的结果按季/篇分组。裸标题（无季标记）的归类：
// 已有明确第1季时裸标题多半是全集合集 → 「全集」；否则裸标题就是第一季 → 「第1季」；
// 只有篇、没有季号时裸标题是正片 → 「正片」。
export function buildSeasonGroups(
  pool: SearchResult[],
  openedTitle: string
): { groups: SeasonGroup[]; defaultLabel: string | null } {
  const opened = parseSeasonTitle(openedTitle);
  interface G {
    key: string;
    label: string;
    sortKey: number;
    items: SearchResult[];
  }
  const map = new Map<string, G>();
  const seen = new Set<string>();
  let partSeq = 0;
  for (const r of pool) {
    const dk = `${r.source}-${r.id}`;
    if (seen.has(dk)) continue;
    seen.add(dk);
    const pr = parseSeasonTitle(r.title);
    if (pr.base !== opened.base) continue;
    let key: string;
    let sortKey: number;
    if (pr.season !== null) {
      key = `s${pr.season}`;
      sortKey = pr.season;
    } else if (pr.part) {
      key = `p:${pr.part}`;
      sortKey = 500 + partSeq++;
    } else {
      key = 'bare';
      sortKey = 0;
    }
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        label:
          pr.season !== null ? `第${pr.season}季` : pr.part ? pr.part : '',
        sortKey,
        items: [],
      };
      map.set(key, g);
    }
    g.items.push(r);
  }
  const bare = map.get('bare');
  if (bare) {
    if (map.has('s1')) {
      bare.label = '全集';
      bare.sortKey = 999;
    } else if (Array.from(map.keys()).some((k) => k.startsWith('s'))) {
      bare.label = '第1季';
      bare.sortKey = 1;
    } else {
      bare.label = '正片';
      bare.sortKey = 0;
    }
  }
  const groups = Array.from(map.values())
    .sort((a, b) => a.sortKey - b.sortKey)
    .map((g) => ({ label: g.label, items: g.items }));
  let defaultLabel: string | null = null;
  if (opened.season !== null) {
    defaultLabel = `第${opened.season}季`;
  } else if (opened.part) {
    defaultLabel = opened.part;
  } else if (bare) {
    defaultLabel = bare.label;
  }
  if (!groups.some((g) => g.label === defaultLabel)) {
    defaultLabel = groups[0]?.label ?? null;
  }
  return { groups, defaultLabel };
}

export function cleanHtmlTags(text: string): string {
  if (!text) return '';
  return text
    .replace(/<[^>]+>/g, '\n') // 将 HTML 标签替换为换行
    .replace(/\n+/g, '\n') // 将多个连续换行合并为一个
    .replace(/[ \t]+/g, ' ') // 将多个连续空格和制表符合并为一个空格，但保留换行符
    .replace(/^\n+|\n+$/g, '') // 去掉首尾换行
    .replace(/&nbsp;/g, ' ') // 将 &nbsp; 替换为空格
    .trim(); // 去掉首尾空格
}

// 豆瓣图片 CDN 已启用防盗链：无 douban Referer 的请求会被拦截（403/418），
// 导致海报无法加载。将 img*.doubanio.com 统一改走公开镜像域名，图片内容不变。
export function processImageUrl(url: string | null | undefined): string {
  if (!url) return '';
  const mirrored = url.replace(
    /img\d+\.doubanio\.com/g,
    'img.doubanio.cmliussss.net'
  );
  // 豆瓣海报默认是 270px 小图，换成 1080px 大图版本，避免放大发糊；
  // 只对豆瓣系域名生效，避免误改其他图源的 URL
  if (/doubanio\.com|cmliussss\.net/.test(mirrored)) {
    return mirrored.replace('s_ratio_poster', 'l_ratio_poster');
  }
  return mirrored;
}

// 在浏览器端检测一集是否可播：能拉到合法 m3u8（或视频文件）返回 { ok: true }，
// 明确 HTTP 报错返回 { ok: false }，因网络/跨域无法确认时返回 null（不下结论）。
// 从 m3u8 主播放列表文本推断最高清晰度（解析 STREAM-INF 的 RESOLUTION，取最高档）
export function qualityFromPlaylist(text: string): string | undefined {
  if (!text.includes('#EXT-X-STREAM-INF')) return undefined;
  let maxH = 0;
  const re = /RESOLUTION=\d+x(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const h = parseInt(m[1], 10);
    if (h > maxH) maxH = h;
  }
  if (maxH <= 0) return undefined;
  if (maxH >= 2000) return '4K';
  if (maxH >= 1000) return '1080P';
  if (maxH >= 700) return '720P';
  return '标清';
}

// 清晰度排序权重：越高越靠前。
// 未知（20）排在「高清」之下、「标清」之上——没标注的源可能其实不错，
// 而明确标清的是确认低画质，压到最后。
export function qualityRank(quality?: string | null): number {
  switch (quality) {
    case '4K':
      return 50;
    case '1080P':
      return 40;
    case '720P':
      return 30;
    case '高清':
      return 25;
    case '标清':
      return 10;
    default:
      return 20;
  }
}

// 从源自带文字（备注/标题等）推断清晰度，判断不出返回 undefined（不乱标）
export function qualityFromText(
  ...texts: (string | undefined | null)[]
): string | undefined {
  const t = texts.filter(Boolean).join(' ');
  if (!t) return undefined;
  if (/4k|2160p|uhd/i.test(t)) return '4K';
  if (/1080p|fhd/i.test(t)) return '1080P';
  if (/720p/i.test(t)) return '720P';
  if (/高清/.test(t)) return '高清';
  if (/(?:^|[^A-Za-z])HD(?:[^A-Za-z]|$)/.test(t)) return '高清';
  if (/标清|480p|360p/.test(t)) return '标清';
  return undefined;
}

export async function checkEpisodePlayable(
  url: string,
  timeoutMs = 10000
): Promise<{ ok: boolean; ms: number; quality?: string } | null> {
  if (!url) return null;
  const started = performance.now();
  const controller = new AbortController();
  // 超时必须覆盖到 body 读取结束：慢速滴流的 CDN 不能让检测永远挂起
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      mode: 'cors',
    });
    const ms = Math.round(performance.now() - started);
    if (!resp.ok) {
      try {
        await resp.body?.cancel();
      } catch {
        // 忽略
      }
      return { ok: false, ms };
    }
    const ct = resp.headers.get('content-type') || '';
    if (ct.includes('video/') || /\.mp4(\?|$)/i.test(url)) {
      try {
        await resp.body?.cancel();
      } catch {
        // 忽略取消读取时的异常
      }
      return { ok: true, ms };
    }
    if (!resp.body) return { ok: false, ms };
    // 只读首段（最多 32KB）判断是否为 m3u8，避免把整段视频下载下来
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    while (text.length < 32768) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) text += decoder.decode(value, { stream: true });
      if (text.includes('#EXTM3U') && !text.includes('#EXT-X-STREAM-INF')) break;
    }
    try {
      await reader.cancel();
    } catch {
      // 忽略
    }
    return {
      ok: text.includes('#EXTM3U'),
      ms: Math.round(performance.now() - started),
      quality: qualityFromPlaylist(text),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
