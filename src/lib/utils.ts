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
export async function checkEpisodePlayable(
  url: string,
  timeoutMs = 10000
): Promise<{ ok: boolean; ms: number } | null> {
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
      if (text.includes('#EXTM3U')) break;
    }
    try {
      await reader.cancel();
    } catch {
      // 忽略
    }
    return {
      ok: text.includes('#EXTM3U'),
      ms: Math.round(performance.now() - started),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
