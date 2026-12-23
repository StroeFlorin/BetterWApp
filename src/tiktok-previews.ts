import { METADATA_REQUEST, PLAYER_PREFIX, TIKTOK_ORIGIN, tikTokSource } from "./tiktok-links";
import type { TikTokMetadata } from "./tiktok-post";

const MESSAGE = ".message-in, .message-out, [data-testid='msg-container'], [data-id]";
const EXCLUDED = "blockquote, [data-testid*='quoted' i], [aria-label^='Quoted message' i], [contenteditable='true']";
const PREVIEW = "[data-testid='link-preview'], [data-testid='link-preview-container']";
const PLAYER = "data-betterwapp-tiktok";
const ORIGINAL = "data-betterwapp-tiktok-original";

type Preview = { card: HTMLElement; source: string };

function findPreview(message: HTMLElement): Preview | null {
  const links = [...message.querySelectorAll<HTMLAnchorElement>("a[href]")].filter(
    (link) => link.closest(MESSAGE) === message && !link.closest(EXCLUDED)
  );
  for (const link of links) {
    const source = tikTokSource(link.href);
    if (!source) continue;

    // Some versions wrap the thumbnail in a link. Others render a clickable
    // card with a hostname and a separate, selectable URL below it.
    const linkedCard = link.closest<HTMLElement>(PREVIEW);
    if (linkedCard) return { card: linkedCard, source };
    if (link.querySelector("img")) return { card: link, source };

    for (const card of message.querySelectorAll<HTMLElement>(`${PREVIEW}, [role='button'], [role='link'], [tabindex='0']`)) {
      if (card.closest(EXCLUDED) || card.matches("a") || card.querySelector("a[href]")) continue;
      const label = card.textContent?.toLowerCase() ?? "";
      if ((card.matches(PREVIEW) && links.length === 1) || label.includes("tiktok.com")) {
        return { card, source };
      }
    }
    // WhatsApp also renders unlabelled cards just before the selectable text.
    for (let node: HTMLElement | null = link; node && node !== message; node = node.parentElement) {
      const card = node.previousElementSibling;
      if (card instanceof HTMLElement && !card.closest(EXCLUDED) && !card.querySelector("a[href]")
        && card.textContent?.trim().toLowerCase().endsWith("tiktok.com") && card.querySelector("img, canvas, [data-icon]")) {
        return { card, source };
      }
    }
  }
  return null;
}

function fullscreenButton(host: HTMLElement): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "betterwapp-tiktok-fullscreen";
  button.hidden = true;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  svg.append(path);
  button.append(svg);
  const update = () => {
    const active = document.fullscreenElement === host;
    button.title = active ? "Exit full screen" : "Enter full screen";
    button.setAttribute("aria-label", button.title);
    path.setAttribute("d", active
      ? "M9 3v6H3m12-6v6h6M3 15h6v6m12-6h-6v6"
      : "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5");
  };
  update();
  host.addEventListener("fullscreenchange", update);
  button.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement === host) await document.exitFullscreen();
      else await host.requestFullscreen();
    } catch {
      button.title = "Full screen unavailable";
    }
  });
  return button;
}

function loadWhenVisible(host: HTMLElement, source: string, render: (info: TikTokMetadata) => void): () => void {
  let observer: IntersectionObserver | undefined;
  const load = async () => {
    try {
      const info: TikTokMetadata | null = await chrome.runtime.sendMessage({ type: METADATA_REQUEST, source });
      if (info && host.isConnected) render(info);
    } catch {
      // The WhatsApp thumbnail and Play button also work without metadata.
    }
  };
  if (typeof IntersectionObserver === "undefined") {
    void load();
  } else {
    observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer?.disconnect();
      void load();
    });
    observer.observe(host);
  }
  return () => observer?.disconnect();
}

function mountPreview({ card, source }: Preview): () => void {
  const host = document.createElement("div");
  host.setAttribute(PLAYER, "");
  const width = card.getBoundingClientRect().width;
  if (width > 0) host.style.width = `${width}px`;

  const heading = document.createElement("div");
  heading.className = "betterwapp-tiktok-heading";
  const channel = document.createElement("strong");
  const title = document.createElement("span");
  channel.dir = title.dir = "auto";
  const nativeTitle = card.textContent?.replace(/(?:vm\.|vt\.|www\.|m\.)?tiktok\.com\s*$/i, "");
  const name = nativeTitle?.match(/TikTok\s*[·•]\s*(.+)/i)?.[1]?.trim();
  if (name) channel.textContent = channel.title = name;
  heading.append(channel, title);

  const media = document.createElement("div");
  media.className = "betterwapp-tiktok-media";
  const play = document.createElement("button");
  play.type = "button";
  play.className = "betterwapp-tiktok-play";
  play.setAttribute("aria-label", "Play TikTok video in chat");
  const poster = card.querySelector("img");
  const src = poster?.currentSrc || poster?.src;
  if (src) {
    const image = document.createElement("img");
    image.src = src;
    image.alt = "";
    image.addEventListener("error", () => image.remove(), { once: true });
    play.append(image);
  }
  const label = document.createElement("span");
  label.setAttribute("role", "status");
  label.textContent = "Play in chat";
  play.append(label);
  const fullscreen = fullscreenButton(host);
  media.append(play, fullscreen);
  host.append(heading, media);
  card.before(host);
  card.setAttribute(ORIGINAL, "");

  let playbackSource = source;
  const stopLoading = loadWhenVisible(host, source, (info) => {
    playbackSource = info.id;
    if (info.channel) channel.textContent = channel.title = info.channel;
    if (info.title) title.textContent = title.title = info.title;
    if (!info.cover) return;
    const cover = new Image();
    cover.alt = "";
    cover.onload = () => {
      if (!host.isConnected || !cover.naturalWidth) return;
      media.style.setProperty("--cover-ratio", `${cover.naturalWidth} / ${cover.naturalHeight}`);
      play.querySelector("img")?.remove();
      play.prepend(cover);
    };
    cover.src = info.cover;
  });

  let frame: HTMLIFrameElement | null = null;
  let timeout: number;
  function reset(): void {
    if (document.fullscreenElement === host) void document.exitFullscreen();
    fullscreen.hidden = true;
    window.clearTimeout(timeout);
    window.removeEventListener("message", onMessage);
    frame?.remove();
    frame = null;
  }
  function failed(): void {
    reset();
    play.hidden = false;
    play.disabled = false;
    label.textContent = "Video unavailable · Retry";
  }
  function onMessage(event: MessageEvent): void {
    if (
      event.origin !== TIKTOK_ORIGIN || !frame || event.source !== frame.contentWindow
      || event.data?.type !== "betterwapp-tiktok"
    ) return;
    if (event.data.state === "error") failed();
    if (event.data.state === "ready") {
      window.clearTimeout(timeout);
      play.hidden = true;
      fullscreen.hidden = !document.fullscreenEnabled;
      frame.tabIndex = 0;
    }
  }

  for (const type of ["pointerdown", "mousedown", "click"]) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }
  play.addEventListener("click", (event) => {
    event.preventDefault();
    if (frame) return;
    play.disabled = true;
    label.textContent = "Loading video…";
    frame = document.createElement("iframe");
    frame.title = "TikTok video";
    frame.tabIndex = -1;
    frame.referrerPolicy = "no-referrer";
    frame.setAttribute("credentialless", "");
    // The isolated extension script supplies the video. No site scripts,
    // popups, forms or top-level navigation are allowed in the frame.
    frame.setAttribute("sandbox", "allow-same-origin");
    frame.src = PLAYER_PREFIX + playbackSource;
    window.addEventListener("message", onMessage);
    timeout = window.setTimeout(failed, 20_000);
    media.append(frame);
  });
  return () => {
    stopLoading();
    reset();
    card.removeAttribute(ORIGINAL);
    host.remove();
  };
}

export function initializeTikTokPreviews(root: HTMLElement = document.body): { stop(): void } {
  const mounted = new Map<HTMLElement, Preview & { remove(): void }>();

  function update(message: HTMLElement): void {
    const previous = mounted.get(message);
    const preview = root.contains(message) ? findPreview(message) : null;
    if (previous) {
      if (preview?.card === previous.card && preview.source === previous.source
        && previous.card.previousElementSibling?.hasAttribute(PLAYER)) return;
      previous.remove();
      mounted.delete(message);
    }
    if (preview) mounted.set(message, { ...preview, remove: mountPreview(preview) });
  }

  function collect(element: Element, messages: Set<HTMLElement>): void {
    const message = element.closest<HTMLElement>(MESSAGE);
    if (message) messages.add(message);
    element.querySelectorAll("a[href*='tiktok.com' i]").forEach((link) => {
      const row = link.closest<HTMLElement>(MESSAGE);
      if (row) messages.add(row);
    });
  }

  const initial = new Set<HTMLElement>();
  collect(root, initial);
  initial.forEach(update);
  const observer = new MutationObserver((mutations) => {
    const messages = new Set<HTMLElement>();
    for (const mutation of mutations) {
      if (!(mutation.target instanceof Element) || mutation.target.closest(`[${PLAYER}]`)) continue;
      const message = mutation.target.closest<HTMLElement>(MESSAGE);
      if (message) messages.add(message);
      for (const node of mutation.addedNodes) {
        if (node instanceof Element) collect(node, messages);
      }
    }
    for (const row of mounted.keys()) {
      if (!root.contains(row)) messages.add(row);
    }
    messages.forEach(update);
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "data-id"] });
  return {
    stop() {
      observer.disconnect();
      mounted.forEach(({ remove }) => remove());
      mounted.clear();
    }
  };
}
