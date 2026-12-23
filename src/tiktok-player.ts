import { PLAYER_PREFIX } from "./tiktok-links";
import { fetchTikTokPost } from "./tiktok-post";

const WHATSAPP_ORIGIN = "https://web.whatsapp.com";

export async function resolveTikTokVideo(source: string): Promise<string> {
  // Signed media URLs must be requested inside the session that plays them.
  const { item } = await fetchTikTokPost(source, "same-origin");
  if (typeof item.video?.playAddr !== "string") throw new Error("Missing TikTok stream");
  const url = new URL(item.video.playAddr);
  if (
    url.protocol !== "https:" || url.port || url.username || url.password
    || !/\.(?:tiktok|tiktokcdn|tiktokcdn-us|tiktokcdn-eu)\.com$/.test(url.hostname)
    || !url.pathname.startsWith("/video/")
  ) throw new Error("Invalid TikTok media URL");
  return url.href;
}

function report(state: "ready" | "error"): void {
  window.parent.postMessage({ type: "betterwapp-tiktok", state }, WHATSAPP_ORIGIN);
}

export function createPlaybackToggle(video: HTMLVideoElement): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  const update = () => {
    button.setAttribute("aria-label", video.paused || video.ended ? "Play video" : "Pause video");
  };
  update();
  video.addEventListener("play", update);
  video.addEventListener("pause", update);
  video.addEventListener("ended", update);
  button.addEventListener("click", () => {
    if (video.paused || video.ended) {
      void video.play().catch((error) => {
        // A second click can pause playback before play() resolves.
        if (error.name !== "AbortError") report("error");
      });
    } else {
      video.pause();
    }
  });
  return button;
}

async function play(source: string): Promise<void> {
  // WhatsApp's fullscreen permissions policy only permits the top-level
  // page to enter fullscreen. The host supplies that control.
  const style = document.createElement("style");
  style.textContent = `
    video::-webkit-media-controls-fullscreen-button { display: none !important; }
    /* Keep the native control strip and the edges of the video unobstructed. */
    button {
      position: fixed;
      inset: 0;
      margin: auto;
      width: 80%;
      height: clamp(44px, 100% - 144px, 60%);
      border: 0;
      padding: 0;
      background: transparent;
      cursor: pointer;
    }
    button:focus-visible { outline: 2px solid white; }
  `;
  const body = document.createElement("body");
  body.style.cssText = "margin:0;background:#000";
  const video = document.createElement("video");
  video.style.cssText = "display:block;width:100%;height:100vh;object-fit:contain";
  video.controls = true;
  video.setAttribute("controlslist", "nofullscreen");
  video.playsInline = true;
  video.setAttribute("aria-label", "TikTok video");
  video.addEventListener("loadeddata", () => report("ready"), { once: true });
  video.addEventListener("error", () => report("error"), { once: true });
  body.append(video, createPlaybackToggle(video));
  document.documentElement.replaceChildren(style, body);

  video.src = await resolveTikTokVideo(source);
  // A click in WhatsApp doesn't always grant audio playback to a new frame.
  // Leave native controls usable even if the browser requires a second click.
  try {
    await video.play();
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== "NotAllowedError") throw error;
    video.muted = true;
    try {
      await video.play();
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "NotAllowedError") throw error;
      report("ready");
    }
  }
}

if (
  window !== window.top && window.parent === window.top
  && location.ancestorOrigins?.[0] === WHATSAPP_ORIGIN
  && location.href.startsWith(PLAYER_PREFIX)
) {
  // Only BetterWApp's sandboxed player inside WhatsApp uses this fragment.
  // Replace the embed shell before it loads its UI. Close the document
  // stream so the browser paints the new video in the sandboxed frame.
  document.open();
  document.close();
  void play(location.href.slice(PLAYER_PREFIX.length)).catch(() => report("error"));
}
