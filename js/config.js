export const CONFIG = {
  // Primary M3U playlist URL
  PLAYLIST_URL: "https://f.acc-mail-sani.workers.dev/",

  // Cloudflare Pages Function proxy fallback (used if direct fetch fails due to CORS)
  PROXY_URL: "/api/playlist",

  // Set to "auto" (try direct, fallback to proxy), "direct", or "proxy"
  FETCH_MODE: "auto",

  // Automatic playlist refresh interval in milliseconds (60000 = 1 minute)
  REFRESH_INTERVAL_MS: 60000,

  // Default category name when group-title is missing
  DEFAULT_CATEGORY: "Uncategorized",
};
