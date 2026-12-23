import { TIKTOK_ORIGIN, VIDEO_ID, tikTokSource } from "./tiktok-links";

export async function fetchTikTokPost(source: string, credentials: "omit" | "same-origin") {
  let id = source;
  if (!VIDEO_ID.test(id)) {
    if (tikTokSource(source) !== source) throw new Error("Invalid TikTok link");
    const response = await fetch(`${TIKTOK_ORIGIN}/oembed?url=${encodeURIComponent(source)}`, {
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer"
    });
    if (!response.ok) throw new Error("TikTok short link unavailable");
    const embed = await response.json();
    id = embed.embed_product_id;
    if (typeof id !== "string" || !VIDEO_ID.test(id) || embed.embed_type !== "video") {
      throw new Error("Invalid TikTok video");
    }
  }

  // Parse only public post data. Never load scripts or markup from the response.
  const response = await fetch(`${TIKTOK_ORIGIN}/@/video/${id}`, {
    credentials, redirect: "error", referrerPolicy: "no-referrer"
  });
  if (!response.ok) throw new Error("TikTok video unavailable");
  const html = await response.text();
  const json = html.match(/<script\b[^>]*\bid="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!json) throw new Error("Missing TikTok video data");
  const scope = JSON.parse(json).__DEFAULT_SCOPE__;
  const detail = scope?.["webapp.video-detail"] ?? scope?.["webapp.reflow.video.detail"];
  const item = detail?.itemInfo?.itemStruct;
  if (
    detail?.statusCode !== 0 || item?.id !== id || item.privateItem || item.secret
    || item.imagePost
  ) throw new Error("No public video");
  return { id, item };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

async function fetchCover(value: unknown): Promise<string | null> {
  if (typeof value !== "string" || !value) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.port || url.username || url.password
    || !/\.(?:tiktok|tiktokcdn|tiktokcdn-us|tiktokcdn-eu)\.com$/.test(url.hostname)) return null;

  const response = await fetch(url.href, {
    credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(5_000)
  });
  if (!response.ok || !/^image\/(?:jpeg|png|webp|avif)$/i.test(response.headers.get("content-type") ?? "")) return null;
  const image = await response.blob();
  if (image.size > 3 * 1024 * 1024 || !image.size) return null;
  // WhatsApp's image policy permits data URLs. Keep signed CDN links out of the chat DOM.
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(image);
  });
}

export async function fetchTikTokMetadata(source: string) {
  const { id, item } = await fetchTikTokPost(source, "omit");
  const handle = text(item.author?.uniqueId);
  const cover = await fetchCover(item.video?.cover).catch(() => null)
    ?? await fetchCover(item.video?.originCover).catch(() => null);
  return {
    id,
    channel: text(item.author?.nickname) || (handle ? `@${handle}` : ""),
    title: text(item.title) || text(item.desc) || text(item.contents?.[0]?.desc),
    cover
  };
}

export type TikTokMetadata = Awaited<ReturnType<typeof fetchTikTokMetadata>>;
