import {
  MAX_RECEIPT_MESSAGE_IDS,
  RECEIPT_PROTOCOL_VERSION,
  RECEIPT_REQUEST_SOURCE,
  RECEIPT_RESPONSE_SOURCE,
  isValidMessageId,
  type ReceiptMessageResult,
  type ReceiptQueryRequest,
  type ReceiptQueryResponse,
  type ReceiptReader
} from "./receipt-protocol";

const RECEIPT_HOST_ATTRIBUTE = "data-betterwapp-readers";
const RECEIPT_FOOTER_ATTRIBUTE = "data-betterwapp-readers-footer";
const RECEIPT_META_ATTRIBUTE = "data-betterwapp-readers-meta";
const RECEIPT_RESERVATION_ATTRIBUTE = "data-betterwapp-readers-reservation";
const RECEIPT_CONTENT_ATTRIBUTE = "data-betterwapp-readers-content";
const POLL_INTERVAL_MS = 30_000;
const REQUEST_TIMEOUT_MS = 15_000;
const TIME_SELECTORS = [
  "[data-testid='msg-time']",
  "[data-testid='message-time']",
  "[data-betterwapp-time-fixture]"
] as const;

let requestSequence = 0;
let popoverSequence = 0;

function extensionContextValid(): boolean {
  try {
    return typeof chrome === "undefined" || Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

function requestId(): string {
  try {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    // Fall back to a page-local sequence.
  }
  requestSequence += 1;
  return `betterwapp-receipts-${Date.now()}-${requestSequence}`;
}

export function findMessageTime(message: Element): HTMLElement | null {
  for (const selector of TIME_SELECTORS) {
    const explicit = message.querySelector<HTMLElement>(selector);
    if (explicit) return explicit;
  }

  const timePattern = /^\s*(?:[01]?\d|2[0-3]):[0-5]\d\s*$/;
  const messageMeta = message.querySelector<HTMLElement>("[data-testid='msg-meta']");
  const candidates = [...(messageMeta ?? message).querySelectorAll<HTMLElement>("span, time")]
    .filter((candidate) => timePattern.test(candidate.textContent ?? ""));
  if (candidates.length === 0) return null;
  return candidates.find((candidate) => {
    if (candidate.getAttribute("aria-hidden") === "true") return false;
    const rect = candidate.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }) ?? candidates.find((candidate) => candidate.getAttribute("aria-hidden") !== "true")
    ?? candidates[candidates.length - 1]
    ?? null;
}

export function safePhotoUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 4096) return undefined;
  try {
    const url = new URL(value, window.location.href);
    if (url.protocol === "https:") return url.href;
    if (url.protocol === "blob:" && url.origin === window.location.origin) return url.href;
  } catch {
    return undefined;
  }
  return undefined;
}

function validatedReader(value: unknown): ReceiptReader | null {
  if (!value || typeof value !== "object") return null;
  const reader = value as Partial<ReceiptReader>;
  if (
    typeof reader.id !== "string" || reader.id.length === 0 || reader.id.length > 128
    || typeof reader.name !== "string" || reader.name.length === 0 || reader.name.length > 160
    || !Number.isFinite(reader.readAt) || Number(reader.readAt) <= 0
  ) return null;
  const photoUrl = safePhotoUrl(reader.photoUrl);
  return {
    id: reader.id,
    name: reader.name,
    readAt: Number(reader.readAt),
    ...(photoUrl ? { photoUrl } : {})
  };
}

function validatedResult(value: unknown, allowedMessageIds: Set<string>): ReceiptMessageResult | null {
  if (!value || typeof value !== "object") return null;
  const result = value as Partial<ReceiptMessageResult>;
  if (!isValidMessageId(result.messageId) || !allowedMessageIds.has(result.messageId)) return null;
  if (result.status === "ignored" || result.status === "unsupported" || result.status === "error") {
    return { messageId: result.messageId, status: result.status };
  }
  if (result.status !== "ok") return null;
  const rawReaders = (result as { readers?: unknown }).readers;
  const rawRemaining = (result as { readRemaining?: unknown }).readRemaining;
  if (!Array.isArray(rawReaders) || rawReaders.length > 2048 || !Number.isFinite(rawRemaining)) return null;
  const readers = rawReaders.map(validatedReader).filter((reader): reader is ReceiptReader => reader !== null);
  if (readers.length !== rawReaders.length) return null;
  const deduplicated = new Map<string, ReceiptReader>();
  for (const reader of readers) {
    const previous = deduplicated.get(reader.id);
    if (!previous || reader.readAt > previous.readAt) deduplicated.set(reader.id, reader);
  }
  return {
    messageId: result.messageId,
    status: "ok",
    readers: [...deduplicated.values()].sort((left, right) => right.readAt - left.readAt),
    readRemaining: Math.max(0, Number(rawRemaining))
  };
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : parts[0]?.[1] ?? "";
  return `${first}${last}`.toLocaleUpperCase().slice(0, 2) || "?";
}

function readerAvatar(reader: ReceiptReader, className: string): HTMLElement {
  const avatar = document.createElement("span");
  avatar.className = className;
  const readDescription = `${reader.name}\nRead ${formatReadTime(reader.readAt)}`;
  avatar.title = readDescription;
  avatar.setAttribute("aria-label", readDescription);

  const fallback = document.createElement("span");
  fallback.className = "avatar-fallback";
  fallback.textContent = initials(reader.name);
  avatar.append(fallback);

  if (reader.photoUrl) {
    const image = document.createElement("img");
    image.src = reader.photoUrl;
    image.alt = "";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => image.remove(), { once: true });
    avatar.append(image);
  }
  return avatar;
}

function formatReadTime(readAt: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(new Date(readAt * 1000));
  } catch {
    return new Date(readAt * 1000).toLocaleString();
  }
}

const RECEIPT_STYLES = `
  :host {
    display: inline-flex;
    align-items: center;
    margin-inline-end: 4px;
    vertical-align: middle;
    color-scheme: light dark;
    font: 12px/1.3 system-ui, sans-serif;
  }
  * { box-sizing: border-box; }
  button {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    margin: 0;
    padding: 1px 2px;
    border: 0;
    border-radius: 999px;
    color: inherit;
    background: transparent;
    cursor: pointer;
  }
  button:hover { background: rgba(134, 150, 160, 0.16); }
  button:focus-visible { outline: 2px solid #00a884; outline-offset: 1px; }
  .stack { display: inline-flex; align-items: center; padding-inline-start: 5px; }
  .avatar, .list-avatar {
    position: relative;
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    border-radius: 50%;
    color: #fff;
    background: #667781;
  }
  .avatar {
    width: 19px;
    height: 19px;
    margin-inline-start: -5px;
    border: 1.5px solid var(--outgoing-background, rgba(255, 255, 255, 0.88));
    font-size: 7px;
    font-weight: 700;
  }
  .list-avatar { width: 32px; height: 32px; font-size: 11px; font-weight: 700; }
  .avatar img, .list-avatar img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .avatar-fallback { position: relative; z-index: 0; }
  .overflow {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 19px;
    height: 19px;
    margin-inline-start: -4px;
    padding: 0 3px;
    border: 1.5px solid var(--outgoing-background, rgba(255, 255, 255, 0.88));
    border-radius: 999px;
    color: #fff;
    background: #667781;
    font-size: 8px;
    font-weight: 700;
  }
  .popover {
    position: fixed;
    inset: auto;
    width: min(280px, calc(100vw - 16px));
    max-height: min(360px, calc(100vh - 16px));
    margin: 0;
    padding: 8px;
    overflow: auto;
    border: 1px solid var(--border-strong, #d8dfe3);
    border-radius: 12px;
    color: var(--primary, #111b21);
    background: var(--panel-background, #fff);
    box-shadow: 0 8px 28px rgba(11, 20, 26, 0.24);
  }
  .popover::backdrop { background: transparent; }
  .heading { margin: 2px 6px 7px; font-size: 12px; font-weight: 700; }
  .reader { display: flex; align-items: center; gap: 9px; padding: 7px 6px; border-radius: 8px; }
  .reader + .reader { border-top: 1px solid var(--border-list, #f0f2f5); }
  .reader-copy { min-width: 0; }
  .reader-name { overflow: hidden; font-size: 13px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
  .reader-time { margin-top: 1px; color: var(--secondary, #667781); font-size: 11px; }
  @media (prefers-color-scheme: dark) {
    .avatar, .overflow { border-color: rgba(17, 27, 33, 0.9); }
    .popover { border-color: #374248; color: #e9edef; background: #202c33; }
    .reader + .reader { border-top-color: #2a3942; }
    .reader-time { color: #aebac1; }
  }
`;

function positionPopover(popover: HTMLElement, button: HTMLElement): void {
  const buttonRect = button.getBoundingClientRect();
  const panelRect = popover.getBoundingClientRect();
  const left = Math.min(
    Math.max(8, buttonRect.right - panelRect.width),
    Math.max(8, window.innerWidth - panelRect.width - 8)
  );
  const below = buttonRect.bottom + 6;
  const above = buttonRect.top - panelRect.height - 6;
  const top = below + panelRect.height <= window.innerHeight - 8 ? below : Math.max(8, above);
  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
}

export function removeReadReceipts(message: Element): void {
  message.querySelector<HTMLElement>(`[${RECEIPT_HOST_ATTRIBUTE}]`)?.remove();
  restoreInlineStyle(message.querySelector<HTMLElement>(`[${RECEIPT_FOOTER_ATTRIBUTE}]`), RECEIPT_FOOTER_ATTRIBUTE);
  restoreInlineStyle(message.querySelector<HTMLElement>(`[${RECEIPT_META_ATTRIBUTE}]`), RECEIPT_META_ATTRIBUTE);
  restoreInlineStyle(message.querySelector<HTMLElement>(`[${RECEIPT_RESERVATION_ATTRIBUTE}]`), RECEIPT_RESERVATION_ATTRIBUTE);
  restoreInlineStyle(message.querySelector<HTMLElement>(`[${RECEIPT_CONTENT_ATTRIBUTE}]`), RECEIPT_CONTENT_ATTRIBUTE);
}

function preserveInlineStyle(element: HTMLElement, attribute: string): void {
  if (!element.hasAttribute(attribute)) element.setAttribute(attribute, element.getAttribute("style") ?? "");
}

function restoreInlineStyle(element: HTMLElement | null, attribute: string): void {
  if (!element) return;
  const originalStyle = element.getAttribute(attribute) ?? "";
  if (originalStyle) element.setAttribute("style", originalStyle);
  else element.removeAttribute("style");
  element.removeAttribute(attribute);
}

function applyFooterLayout(message: Element, host: HTMLElement): void {
  const meta = host.closest<HTMLElement>("[data-testid='msg-meta']");
  if (!meta) return;
  const footer = meta.parentElement;
  if (!footer) return;
  const nativeFooterStyle = getComputedStyle(footer);
  const nativeRight = Number.parseFloat(nativeFooterStyle.right);
  const horizontalOffset = nativeFooterStyle.position === "absolute" && Number.isFinite(nativeRight)
    ? Math.max(0, nativeRight)
    : 18;
  preserveInlineStyle(footer, RECEIPT_FOOTER_ATTRIBUTE);
  footer.style.setProperty("float", "none", "important");
  footer.style.setProperty("clear", "both", "important");
  footer.style.setProperty("display", "flex", "important");
  footer.style.setProperty("align-items", "center", "important");
  footer.style.setProperty("justify-content", "flex-end", "important");
  footer.style.setProperty("width", "100%", "important");
  footer.style.setProperty("height", "22px", "important");
  footer.style.setProperty("margin", "3px 0 -3px", "important");
  footer.style.setProperty("transform", `translateX(${horizontalOffset}px)`, "important");

  const content = footer.parentElement;
  if (content && !content.hasAttribute(RECEIPT_CONTENT_ATTRIBUTE)) {
    const nativePadding = Number.parseFloat(getComputedStyle(content).paddingRight) || 0;
    preserveInlineStyle(content, RECEIPT_CONTENT_ATTRIBUTE);
    content.style.setProperty("padding-right", `${nativePadding + 18}px`, "important");
  }

  preserveInlineStyle(meta, RECEIPT_META_ATTRIBUTE);
  meta.style.setProperty("min-height", "21px", "important");

  const timePattern = /^\s*(?:[01]?\d|2[0-3]):[0-5]\d\s*$/;
  const reservation = [...message.querySelectorAll<HTMLElement>("[aria-hidden='true']")]
    .find((element) => !element.closest("[data-testid='msg-meta']") && timePattern.test(element.textContent ?? ""));
  if (reservation) {
    preserveInlineStyle(reservation, RECEIPT_RESERVATION_ATTRIBUTE);
    reservation.style.setProperty("display", "none", "important");
  }
}

export function renderReadReceipts(message: Element, readers: ReceiptReader[]): HTMLElement | null {
  if (readers.length === 0) {
    removeReadReceipts(message);
    return null;
  }
  const time = findMessageTime(message);
  if (!time) return null;

  let host = message.querySelector<HTMLElement>(`[${RECEIPT_HOST_ATTRIBUTE}]`);
  if (!host) {
    host = document.createElement("span");
    host.setAttribute(RECEIPT_HOST_ATTRIBUTE, "");
  }
  if (host.nextSibling !== time) time.before(host);

  const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = RECEIPT_STYLES;

  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", `${readers.length} ${readers.length === 1 ? "person has" : "people have"} read this message`);
  button.setAttribute("aria-expanded", "false");

  const stack = document.createElement("span");
  stack.className = "stack";
  for (const reader of readers.slice(0, 3)) stack.append(readerAvatar(reader, "avatar"));
  if (readers.length > 3) {
    const overflow = document.createElement("span");
    overflow.className = "overflow";
    overflow.textContent = `+${readers.length - 3}`;
    overflow.setAttribute("aria-hidden", "true");
    stack.append(overflow);
  }
  button.append(stack);

  popoverSequence += 1;
  const popover = document.createElement("div");
  popover.id = `betterwapp-readers-${popoverSequence}`;
  popover.className = "popover";
  popover.setAttribute("popover", "auto");
  popover.setAttribute("role", "dialog");
  popover.setAttribute("aria-label", "People who read this message");
  button.setAttribute("aria-controls", popover.id);

  const heading = document.createElement("div");
  heading.className = "heading";
  heading.textContent = `Read by ${readers.length}`;
  popover.append(heading);
  for (const reader of readers) {
    const row = document.createElement("div");
    row.className = "reader";
    row.append(readerAvatar(reader, "list-avatar"));
    const copy = document.createElement("div");
    copy.className = "reader-copy";
    const name = document.createElement("div");
    name.className = "reader-name";
    name.textContent = reader.name;
    const readTime = document.createElement("div");
    readTime.className = "reader-time";
    readTime.textContent = `Read ${formatReadTime(reader.readAt)}`;
    copy.append(name, readTime);
    row.append(copy);
    popover.append(row);
  }

  const stopPropagation = (event: Event) => event.stopPropagation();
  for (const eventName of ["pointerdown", "mousedown", "click"]) {
    button.addEventListener(eventName, stopPropagation);
    popover.addEventListener(eventName, stopPropagation);
  }
  button.addEventListener("click", () => {
    try {
      if (popover.matches(":popover-open")) popover.hidePopover();
      else {
        popover.showPopover();
        positionPopover(popover, button);
      }
    } catch {
      // Chrome 120+ supports the Popover API; leave the compact stack usable
      // if a host browser disables it.
    }
  });
  popover.addEventListener("toggle", () => {
    button.setAttribute("aria-expanded", String(popover.matches(":popover-open")));
  });

  shadow.replaceChildren(style, button, popover);
  applyFooterLayout(message, host);
  return host;
}

export class ReadReceiptController {
  private readonly rows = new Map<string, Set<HTMLElement>>();
  private readonly visibleRows = new Set<HTMLElement>();
  private readonly completedMessageIds = new Set<string>();
  private readonly pendingMessageIds = new Set<string>();
  private readonly requests = new Map<string, { messageIds: Set<string>; timeout: number }>();
  private readonly latestReaders = new Map<string, ReceiptReader[]>();
  private readonly observer: MutationObserver;
  private readonly intersectionObserver: IntersectionObserver | null;
  private readonly pollTimer: number;
  private stopped = false;

  constructor(private readonly root: HTMLElement) {
    this.onBridgeMessage = this.onBridgeMessage.bind(this);
    this.onVisibilityChange = this.onVisibilityChange.bind(this);
    window.addEventListener("message", this.onBridgeMessage);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("focus", this.onVisibilityChange);

    this.intersectionObserver = typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
          const row = entry.target as HTMLElement;
          if (entry.isIntersecting) this.visibleRows.add(row);
          else this.visibleRows.delete(row);
        }
        this.flush();
      })
      : null;

    this.observer = new MutationObserver((mutations) => {
      if (!extensionContextValid()) {
        this.stop();
        return;
      }
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element)) continue;
          this.scan(node);
          const row = node.closest<HTMLElement>("[data-id]");
          if (row) this.registerRow(row);
        }
      }
      this.prune();
    });
    this.observer.observe(root, { childList: true, subtree: true });
    this.scan(root);
    this.pollTimer = window.setInterval(() => this.flush(), POLL_INTERVAL_MS);
    queueMicrotask(() => this.flush());
  }

  private scan(root: ParentNode): void {
    if (root instanceof HTMLElement && root.matches("[data-id]")) this.registerRow(root);
    root.querySelectorAll<HTMLElement>("[data-id]").forEach((row) => this.registerRow(row));
  }

  private registerRow(row: HTMLElement): void {
    const messageId = row.dataset.id;
    if (!isValidMessageId(messageId) || !findMessageTime(row)) return;
    const directionKnown = row.querySelector("[data-testid='tail-out'], [data-icon='tail-out'], [data-testid='tail-in'], [data-icon='tail-in']");
    if (directionKnown && !row.querySelector("[data-testid='tail-out'], [data-icon='tail-out']")) return;
    let rows = this.rows.get(messageId);
    if (!rows) {
      rows = new Set();
      this.rows.set(messageId, rows);
    }
    if (!rows.has(row)) {
      rows.add(row);
      if (this.intersectionObserver) this.intersectionObserver.observe(row);
      else this.visibleRows.add(row);
    }
    const readers = this.latestReaders.get(messageId);
    if (readers?.length) renderReadReceipts(row, readers);
  }

  private prune(): void {
    for (const [messageId, rows] of this.rows) {
      for (const row of rows) {
        if (row.isConnected) continue;
        rows.delete(row);
        this.visibleRows.delete(row);
        this.intersectionObserver?.unobserve(row);
      }
      if (rows.size === 0) this.rows.delete(messageId);
    }
  }

  private onVisibilityChange(): void {
    if (!document.hidden) this.flush();
  }

  flush(): void {
    if (this.stopped || document.hidden) return;
    if (!extensionContextValid()) {
      this.stop();
      return;
    }
    this.prune();
    const messageIds = [...new Set([...this.visibleRows]
      .filter((row) => row.isConnected)
      .map((row) => row.dataset.id)
      .filter((id): id is string => isValidMessageId(id))
      .filter((id) => !this.completedMessageIds.has(id) && !this.pendingMessageIds.has(id)))];

    for (let index = 0; index < messageIds.length; index += MAX_RECEIPT_MESSAGE_IDS) {
      const batch = messageIds.slice(index, index + MAX_RECEIPT_MESSAGE_IDS);
      if (batch.length === 0) continue;
      const id = requestId();
      const request: ReceiptQueryRequest = {
        source: RECEIPT_REQUEST_SOURCE,
        version: RECEIPT_PROTOCOL_VERSION,
        type: "query",
        requestId: id,
        messageIds: batch
      };
      batch.forEach((messageId) => this.pendingMessageIds.add(messageId));
      const timeout = window.setTimeout(() => {
        const pendingRequest = this.requests.get(id);
        if (!pendingRequest) return;
        pendingRequest.messageIds.forEach((messageId) => this.pendingMessageIds.delete(messageId));
        this.requests.delete(id);
      }, REQUEST_TIMEOUT_MS);
      this.requests.set(id, { messageIds: new Set(batch), timeout });
      window.postMessage(request, window.location.origin);
    }
  }

  private onBridgeMessage(event: MessageEvent): void {
    if (event.source !== window || !event.data || typeof event.data !== "object") return;
    const response = event.data as Partial<ReceiptQueryResponse>;
    if (
      response.source !== RECEIPT_RESPONSE_SOURCE
      || response.version !== RECEIPT_PROTOCOL_VERSION
      || response.type !== "result"
      || typeof response.requestId !== "string"
    ) return;
    const pendingRequest = this.requests.get(response.requestId);
    if (!pendingRequest || !Array.isArray(response.results)) return;
    this.requests.delete(response.requestId);
    window.clearTimeout(pendingRequest.timeout);
    const allowedMessageIds = pendingRequest.messageIds;
    allowedMessageIds.forEach((messageId) => this.pendingMessageIds.delete(messageId));

    for (const rawResult of response.results) {
      const result = validatedResult(rawResult, allowedMessageIds);
      if (!result) continue;
      const rows = this.rows.get(result.messageId) ?? new Set<HTMLElement>();
      if (result.status === "ignored") {
        this.completedMessageIds.add(result.messageId);
        this.latestReaders.delete(result.messageId);
        rows.forEach(removeReadReceipts);
        continue;
      }
      if (result.status !== "ok") {
        this.latestReaders.delete(result.messageId);
        rows.forEach(removeReadReceipts);
        continue;
      }
      if (result.readers.length > 0) this.latestReaders.set(result.messageId, result.readers);
      else this.latestReaders.delete(result.messageId);
      if (result.readers.length > 0 && result.readRemaining === 0) {
        this.completedMessageIds.add(result.messageId);
      }
      rows.forEach((row) => {
        if (result.readers.length > 0) renderReadReceipts(row, result.readers);
        else removeReadReceipts(row);
      });
    }
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.observer.disconnect();
    this.intersectionObserver?.disconnect();
    window.clearInterval(this.pollTimer);
    window.removeEventListener("message", this.onBridgeMessage);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("focus", this.onVisibilityChange);
    this.rows.forEach((rows) => rows.forEach(removeReadReceipts));
    this.rows.clear();
    this.visibleRows.clear();
    this.requests.forEach((request) => window.clearTimeout(request.timeout));
    this.requests.clear();
    this.pendingMessageIds.clear();
    this.latestReaders.clear();
    this.completedMessageIds.clear();
  }
}

export function initializeReadReceipts(root: HTMLElement): ReadReceiptController {
  return new ReadReceiptController(root);
}
