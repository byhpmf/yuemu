import { NextResponse } from 'next/server';

export const runtime = 'edge';

// 演员照片：按片名+年份在 TMDB 匹配作品，再取演职员表照片。
// 需要环境变量 TMDB_API_KEY；未配置或匹配失败时返回空表，页面回退到字母头像。
const normalizeName = (n: string) =>
  n.replace(/[\s·•・.、,，]/g, '').toLowerCase();

async function tmdb(path: string, key: string) {
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(
    `https://api.themoviedb.org/3${path}${sep}api_key=${key}&language=zh-CN`,
    { headers: { Accept: 'application/json' } }
  );
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  return res.json();
}

export async function GET(request: Request) {
  const empty = () =>
    NextResponse.json(
      { photos: {} },
      { headers: { 'Cache-Control': 'public, max-age=120' } }
    );

  const key = process.env.TMDB_API_KEY;
  if (!key) return empty();

  const { searchParams } = new URL(request.url);
  const title = (searchParams.get('title') || '').trim();
  const year = (searchParams.get('year') || '').trim();
  if (!title) return empty();

  try {
    const search = await tmdb(
      `/search/multi?query=${encodeURIComponent(title)}&include_adult=false`,
      key
    );
    const candidates = (search.results || []).filter(
      (r: any) => r.media_type === 'movie' || r.media_type === 'tv'
    );
    if (!candidates.length) return empty();

    const q = normalizeName(title);
    const scored = candidates.map((r: any) => {
      const names = [r.title, r.name, r.original_title, r.original_name]
        .filter(Boolean)
        .map((n: string) => normalizeName(n));
      const dateStr: string = r.release_date || r.first_air_date || '';
      const exact = names.includes(q);
      // 短片名禁用子串匹配，避免一两个字的标题误命中无关影片
      const partial =
        q.length >= 3 &&
        names.some((n: string) => n.includes(q) || q.includes(n));
      const yearMatch = !!year && dateStr.startsWith(year);
      let score = 0;
      if (exact) score += 10;
      else if (partial) score += 4;
      if (yearMatch) score += 6;
      score += Math.min(3, (r.popularity || 0) / 50);
      // 命中下限：全名对上，或部分对上且年份也对上（无年份时部分对上也可）
      const acceptable = exact || (partial && (yearMatch || !year));
      return { r, score, acceptable };
    });
    const acceptable = scored
      .filter((c: any) => c.acceptable)
      .sort((a: any, b: any) => b.score - a.score);
    if (!acceptable.length) return empty();
    const best = acceptable[0].r;

    const [credits, images] = await Promise.all([
      tmdb(`/${best.media_type}/${best.id}/credits`, key),
      tmdb(
        `/${best.media_type}/${best.id}/images?include_image_language=zh,en,null`,
        key
      ).catch(() => ({ backdrops: [] })),
    ]);
    const photos: Record<string, string> = {};
    for (const person of credits.cast || []) {
      if (!person.profile_path) continue;
      const url = `https://image.tmdb.org/t/p/w185${person.profile_path}`;
      for (const n of [person.name, person.original_name]) {
        if (n) photos[normalizeName(n)] = url;
      }
    }
    const backdrops = (images.backdrops || [])
      .slice()
      .sort(
        (a: any, b: any) =>
          (b.vote_average || 0) - (a.vote_average || 0) ||
          (b.width || 0) - (a.width || 0)
      )
      .slice(0, 6)
      .map(
        (b: any) => `https://image.tmdb.org/t/p/w1280${b.file_path}`
      );
    return NextResponse.json(
      { photos, backdrops },
      {
        headers: {
          'Cache-Control': 'public, max-age=86400, s-maxage=86400',
        },
      }
    );
  } catch {
    return empty();
  }
}
