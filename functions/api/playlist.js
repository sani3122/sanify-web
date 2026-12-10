export async function onRequestGet() {
  const PLAYLIST_URL = "https://f.acc-mail-sani.workers.dev/";

  try {
    const response = await fetch(PLAYLIST_URL, {
      cf: { cacheTtl: 0, cacheEverything: false },
      headers: {
        "User-Agent": "Cloudflare-Pages-IPTV-Proxy/1.0",
      },
    });

    if (!response.ok) {
      return new Response(`Upstream playlist error: ${response.status}`, {
        status: 502,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const body = await response.text();
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
        "Cache-Control": "no-store, max-age=0",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (err) {
    return new Response(`Failed to fetch playlist: ${err.message}`, {
      status: 502,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
