export const TIKTOK_ORIGIN = "https://www.tiktok.com";
export const PLAYER_PREFIX = TIKTOK_ORIGIN + "/player/v1/#betterwapp=";
export const METADATA_REQUEST = "betterwapp-tiktok-metadata";
export const VIDEO_ID = /^\d{15,20}$/;

// Keep only the video ID or an HTTPS short link. Never pass the chat text,
// sender, original query parameters or fragment to the player.
export function tikTokSource(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return null;
  const { hostname, pathname } = url;
  if (hostname === "vm.tiktok.com" || hostname === "vt.tiktok.com") {
    return /^\/[\w-]{4,64}\/?$/.test(pathname) ? `https://${hostname}${pathname}` : null;
  }
  if (!["www.tiktok.com", "m.tiktok.com", "tiktok.com"].includes(hostname)) return null;
  if (/^\/t\/[\w-]{4,64}\/?$/.test(pathname)) return TIKTOK_ORIGIN + pathname;

  const id = pathname.match(/^\/(?:(?:@[^/]+\/|share\/)?video|v)\/(\d+)(?:\.html)?\/?$/)?.[1];
  return id && VIDEO_ID.test(id) ? id : null;
}
