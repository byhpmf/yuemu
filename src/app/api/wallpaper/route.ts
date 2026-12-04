export const runtime = 'edge';

// 必应随机壁纸：从必应最近 8 天的每日壁纸里随机挑一张，302 跳转过去。
// 拿不到必应时兜底回本地 Bliss 经典壁纸，磁贴永远不会开天窗。
export async function GET(request: Request) {
  const idx = Math.floor(Math.random() * 8);
  try {
    const res = await fetch(
      `https://www.bing.com/HPImageArchive.aspx?format=js&idx=${idx}&n=1&mkt=zh-CN`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    );
    if (res.ok) {
      const data: any = await res.json();
      const url = data?.images?.[0]?.url;
      if (url) {
        return new Response(null, {
          status: 302,
          headers: {
            Location: `https://www.bing.com${url}`,
            'Cache-Control': 'no-store',
          },
        });
      }
    }
  } catch {
    // 忽略，走兜底
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL('/images/bliss.jpg', request.url).toString(),
      'Cache-Control': 'no-store',
    },
  });
}
