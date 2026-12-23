import { METADATA_REQUEST } from "./tiktok-links";
import { fetchTikTokMetadata, type TikTokMetadata } from "./tiktok-post";

// Deduplicate requests when WhatsApp recycles message rows. Keep only a
// small in-memory cache, which goes away when the service worker stops.
const previews = new Map<string, Promise<TikTokMetadata>>();

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    message?.type !== METADATA_REQUEST || typeof message.source !== "string"
    || !sender.url?.startsWith("https://web.whatsapp.com/") || sender.frameId !== 0
  ) return;

  const source = message.source;
  let pending = previews.get(source);
  if (!pending) {
    pending = fetchTikTokMetadata(source);
    if (previews.size >= 16) previews.delete(previews.keys().next().value!);
    previews.set(source, pending);
  }
  pending.then(respond, () => {
    previews.delete(source);
    respond(null);
  });
  return true;
});
