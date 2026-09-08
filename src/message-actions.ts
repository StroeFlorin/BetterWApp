import {
  REACTION_PROTOCOL_VERSION,
  REACTION_REQUEST_SOURCE,
  REACTION_RESPONSE_SOURCE,
  isReactionQueryResponse,
  type ReactionQueryRequest
} from "./reaction-protocol";

const REACTION_SELECTOR = "[data-testid='reaction-entry-point']";
const MESSAGE_ACTIONS_HOST_ATTRIBUTE = "data-betterwapp-message-actions";
const POSITIONED_PARENT_ATTRIBUTE = "data-betterwapp-message-actions-position";
const NATIVE_CONTROL_TIMEOUT_MS = 900;
const REACTION_QUERY_TIMEOUT_MS = 900;
const REACTION_RENDER_GRACE_MS = 3_000;
let reactionRequestSequence = 0;
const pendingThumbsUpMessages = new WeakMap<HTMLElement, number>();

export type MessageActionFeatures = {
  quickEditEnabled: boolean;
  quickReplyEnabled: boolean;
  quickThumbsUpEnabled: boolean;
};

function isVisible(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function nativeOptionsControl(message: HTMLElement): HTMLElement | null {
  const selectors = [
    "[data-testid='icon-down-context']",
    "[aria-label='Open message options']",
    "[aria-label^='Context menu for message']"
  ];
  for (const selector of selectors) {
    const visible = [...message.querySelectorAll<HTMLElement>(selector)].find(isVisible);
    if (visible) return visible;
  }
  return null;
}

function exactMenuItem(label: string): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>("[role='menuitem']")]
    .find((item) => isVisible(item) && (item.innerText || item.textContent || "").replace(/\s+/g, " ").trim() === label)
    ?? null;
}

function thumbsUpPickerButton(): HTMLButtonElement | null {
  return [...document.querySelectorAll<HTMLButtonElement>("button")]
    .find((button) => (
      isVisible(button)
      && !button.closest("[data-id]")
      && Boolean(button.querySelector("img[alt='👍']"))
    )) ?? null;
}

function waitForNativeControl<T extends HTMLElement>(
  findControl: () => T | null,
  timeoutMs = NATIVE_CONTROL_TIMEOUT_MS
): Promise<T | null> {
  const existing = findControl();
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let finished = false;
    const finish = (control: T | null): void => {
      if (finished) return;
      finished = true;
      observer.disconnect();
      window.clearTimeout(timeout);
      resolve(control);
    };
    const observer = new MutationObserver(() => {
      const control = findControl();
      if (control) finish(control);
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    const timeout = window.setTimeout(() => finish(null), timeoutMs);
  });
}

function focusComposer(): void {
  document.querySelector<HTMLElement>([
    "footer [contenteditable='true'][role='textbox']",
    "[role='contentinfo'] [contenteditable='true'][role='textbox']",
    "[contenteditable='true'][role='textbox'][aria-label^='Type a message']"
  ].join(","))?.focus();
}

export async function activateNativeReply(message: HTMLElement): Promise<boolean> {
  const options = nativeOptionsControl(message);
  if (!options) return false;

  options.click();
  const reply = await waitForNativeControl(() => exactMenuItem("Reply"));
  if (!reply) return false;

  reply.click();
  focusComposer();
  return true;
}

function showEditUnavailable(): void {
  document.querySelector("[data-betterwapp-edit-error]")?.remove();
  const host = document.createElement("div");
  host.setAttribute("data-betterwapp-edit-error", "");
  host.style.cssText = "position:fixed;bottom:80px;left:50%;transform:translateX(-50%);z-index:2147483647;width:max-content;max-width:calc(100vw - 32px);pointer-events:none;";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    div {
      box-sizing: border-box;
      padding: 12px 18px;
      border-radius: 8px;
      background: #322f2f;
      color: #fff;
      box-shadow: 0 2px 12px rgba(0, 0, 0, 0.25);
      font: 14px/1.5 system-ui, sans-serif;
      overflow-wrap: anywhere;
    }
  `;
  const alert = document.createElement("div");
  alert.setAttribute("role", "alert");
  shadow.append(style, alert);
  document.body.append(host);
  alert.textContent = "Edit is unavailable for this message.";
  window.setTimeout(() => host.remove(), 5_000);
}

export async function activateNativeEdit(message: HTMLElement): Promise<boolean> {
  const options = nativeOptionsControl(message);
  if (!options) {
    showEditUnavailable();
    return false;
  }

  options.click();
  const edit = await waitForNativeControl(() => exactMenuItem("Edit"));
  if (!edit) {
    showEditUnavailable();
    return false;
  }

  document.querySelector("[data-betterwapp-edit-error]")?.remove();
  edit.click();
  return true;
}

export async function activateNativeThumbsUp(reaction: HTMLElement): Promise<boolean> {
  if (!reaction.isConnected || !isVisible(reaction)) return false;

  reaction.click();
  const thumbsUp = await waitForNativeControl(thumbsUpPickerButton);
  if (!thumbsUp) return false;

  thumbsUp.click();
  return true;
}

function isOutgoingMessage(message: HTMLElement, reaction: HTMLElement): boolean {
  const bubble = message.querySelector<HTMLElement>("[data-testid='msg-container']");
  if (bubble) {
    const bubbleRect = bubble.getBoundingClientRect();
    const reactionRect = reaction.getBoundingClientRect();
    if (bubbleRect.width > 0 && reactionRect.width > 0) {
      return reactionRect.left + reactionRect.width / 2 < bubbleRect.left + bubbleRect.width / 2;
    }
  }
  return Boolean(message.querySelector("[data-testid='tail-out']")) || message.classList.contains("message-out");
}

function isolateButtonEvents(button: HTMLButtonElement): void {
  for (const eventName of ["pointerdown", "mousedown", "click"] as const) {
    button.addEventListener(eventName, (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
  }
}

function runWhileEnabled(button: HTMLButtonElement, action: () => Promise<boolean>): void {
  if (button.disabled) return;
  button.disabled = true;
  void action().finally(() => {
    if (button.isConnected) button.disabled = false;
  });
}

function setThumbsUpHidden(host: HTMLElement, hidden: boolean): void {
  const button = host.shadowRoot?.querySelector<HTMLButtonElement>("[data-action='thumbs-up']");
  if (!button) return;
  button.hidden = hidden;
  updateActionsWidth(host);
}

function updateActionsWidth(host: HTMLElement): void {
  const visibleButtons = host.shadowRoot?.querySelectorAll<HTMLButtonElement>("button:not([hidden])").length ?? 0;
  host.style.width = `${Math.max(0, visibleButtons * 26 + (visibleButtons - 1) * 6)}px`;
}

function hasRenderedThumbsUp(message: HTMLElement): boolean {
  return Boolean(message.querySelector("[data-testid='reaction-bubble'] img[alt='👍']"));
}

function hasOwnRenderedThumbsUp(message: HTMLElement): boolean {
  return [...message.querySelectorAll<HTMLElement>("[data-testid='reaction-bubble-item']")].some((item) => {
    const emojiWrapper = item.firstElementChild;
    return Boolean(
      item.querySelector("img[alt='👍']")
      && emojiWrapper instanceof HTMLElement
      && emojiWrapper.classList.length > 0
    );
  });
}

function reactionRequestId(): string {
  reactionRequestSequence += 1;
  return `betterwapp-reaction-${Date.now()}-${reactionRequestSequence}`;
}

function queryOwnThumbsUp(messageId: string): Promise<boolean | null> {
  const requestId = reactionRequestId();
  const request: ReactionQueryRequest = {
    source: REACTION_REQUEST_SOURCE,
    version: REACTION_PROTOCOL_VERSION,
    type: "query-own-thumbs-up",
    requestId,
    messageId
  };
  return new Promise((resolve) => {
    let finished = false;
    const finish = (value: boolean | null): void => {
      if (finished) return;
      finished = true;
      window.removeEventListener("message", onMessage);
      window.clearTimeout(timeout);
      resolve(value);
    };
    const onMessage = (event: MessageEvent): void => {
      if (
        event.source !== window
        || event.origin !== window.location.origin
        || !isReactionQueryResponse(event.data)
        || event.data.source !== REACTION_RESPONSE_SOURCE
        || event.data.requestId !== requestId
        || event.data.messageId !== messageId
      ) return;
      finish(event.data.status === "ok" ? event.data.hasOwnThumbsUp ?? false : null);
    };
    window.addEventListener("message", onMessage);
    const timeout = window.setTimeout(() => finish(null), REACTION_QUERY_TIMEOUT_MS);
    window.postMessage(request, window.location.origin);
  });
}

async function refreshThumbsUpVisibility(message: HTMLElement, host: HTMLElement): Promise<void> {
  if (!host.isConnected || !host.shadowRoot?.querySelector("[data-action='thumbs-up']")) return;
  const pendingUntil = pendingThumbsUpMessages.get(message) ?? 0;
  if (pendingUntil > Date.now()) {
    setThumbsUpHidden(host, true);
    return;
  }
  pendingThumbsUpMessages.delete(message);
  if (!hasRenderedThumbsUp(message)) {
    setThumbsUpHidden(host, false);
    return;
  }
  if (hasOwnRenderedThumbsUp(message)) {
    setThumbsUpHidden(host, true);
    return;
  }
  const messageId = message.dataset.id;
  if (!messageId) return;
  const hasOwnThumbsUp = await queryOwnThumbsUp(messageId);
  if (host.isConnected && hasOwnThumbsUp !== null) setThumbsUpHidden(host, hasOwnThumbsUp);
}

function createThumbsUpButton(message: HTMLElement, reaction: HTMLElement): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.action = "thumbs-up";
  button.title = "React with thumbs up";
  button.setAttribute("aria-label", "Quick thumbs up");
  button.innerHTML = '<span class="emoji" aria-hidden="true">👍</span>';
  isolateButtonEvents(button);
  button.addEventListener("click", () => {
    if (button.disabled) return;
    button.disabled = true;
    void activateNativeThumbsUp(reaction).then((activated) => {
      if (activated) {
        pendingThumbsUpMessages.set(message, Date.now() + REACTION_RENDER_GRACE_MS);
        const root = button.getRootNode();
        if (root instanceof ShadowRoot && root.host instanceof HTMLElement) setThumbsUpHidden(root.host, true);
        window.setTimeout(() => {
          const currentHost = message.querySelector<HTMLElement>(`[${MESSAGE_ACTIONS_HOST_ATTRIBUTE}]`);
          if (currentHost) void refreshThumbsUpVisibility(message, currentHost);
        }, REACTION_RENDER_GRACE_MS);
      }
    }).finally(() => {
      if (button.isConnected) button.disabled = false;
    });
  });
  return button;
}

function createReplyButton(message: HTMLElement): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.action = "reply";
  button.title = "Reply";
  button.setAttribute("aria-label", "Quick reply");
  button.innerHTML = `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M9.7 5.3a1 1 0 0 1 0 1.4L6.4 10H13a7 7 0 0 1 7 7v1a1 1 0 1 1-2 0v-1a5 5 0 0 0-5-5H6.4l3.3 3.3a1 1 0 1 1-1.4 1.4l-5-5a1 1 0 0 1 0-1.4l5-5a1 1 0 0 1 1.4 0Z"/>
    </svg>
  `;
  isolateButtonEvents(button);
  button.addEventListener("click", () => runWhileEnabled(button, () => activateNativeReply(message)));
  return button;
}

function createEditButton(message: HTMLElement): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.action = "edit";
  button.title = "Edit";
  button.setAttribute("aria-label", "Quick edit");
  button.innerHTML = `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z"/>
    </svg>
  `;
  isolateButtonEvents(button);
  button.addEventListener("click", () => runWhileEnabled(button, () => activateNativeEdit(message)));
  return button;
}

function createMessageActions(
  message: HTMLElement,
  reaction: HTMLElement,
  features: MessageActionFeatures
): HTMLElement {
  const host = document.createElement("span");
  host.setAttribute(MESSAGE_ACTIONS_HOST_ATTRIBUTE, "");
  host.style.position = "absolute";
  host.style.top = "0";
  host.style.zIndex = "2";
  host.style.display = "block";
  host.style.height = "26px";

  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    :host { color-scheme: light dark; }
    * { box-sizing: border-box; }
    .actions {
      display: flex;
      gap: 6px;
      width: max-content;
    }
    :host([data-outgoing]) .actions { flex-direction: row-reverse; }
    button {
      display: flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 26px;
      width: 26px;
      height: 26px;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: 50%;
      color: var(--icon, #54656f);
      background: var(--panel-background, #fff);
      box-shadow: 0 1px 3px rgba(11, 20, 26, 0.2);
      cursor: pointer;
    }
    button:hover { background: var(--background-default-hover, #f0f2f5); }
    button[hidden] { display: none; }
    button:focus-visible { outline: 2px solid #00a884; outline-offset: 1px; }
    button:disabled { cursor: wait; opacity: 0.65; }
    svg { width: 18px; height: 18px; fill: currentColor; }
    .emoji { font-family: system-ui, sans-serif; font-size: 16px; line-height: 1; }
  `;
  const actions = document.createElement("span");
  actions.className = "actions";
  if (features.quickThumbsUpEnabled) actions.append(createThumbsUpButton(message, reaction));
  if (features.quickReplyEnabled) actions.append(createReplyButton(message));
  if (features.quickEditEnabled && isOutgoingMessage(message, reaction)) actions.append(createEditButton(message));
  shadow.append(style, actions);
  updateActionsWidth(host);
  return host;
}

export function mountMessageActions(
  reaction: HTMLElement,
  features: MessageActionFeatures = { quickReplyEnabled: true, quickThumbsUpEnabled: true, quickEditEnabled: true }
): HTMLElement | null {
  if (!features.quickReplyEnabled && !features.quickThumbsUpEnabled && !features.quickEditEnabled) return null;

  const message = reaction.closest<HTMLElement>("[data-id]");
  const parent = reaction.parentElement;
  if (!message || !parent) return null;
  if (!features.quickReplyEnabled && !features.quickThumbsUpEnabled && !isOutgoingMessage(message, reaction)) return null;

  const existing = message.querySelector<HTMLElement>(`[${MESSAGE_ACTIONS_HOST_ATTRIBUTE}]`);
  if (existing) {
    if (features.quickThumbsUpEnabled) void refreshThumbsUpVisibility(message, existing);
    return existing;
  }

  const host = createMessageActions(message, reaction, features);
  if (isOutgoingMessage(message, reaction)) {
    host.setAttribute("data-outgoing", "");
    host.style.right = "calc(100% + 6px)";
  } else {
    host.style.left = "calc(100% + 6px)";
  }

  const parentPosition = getComputedStyle(parent).position;
  if (!parentPosition || parentPosition === "static") {
    parent.setAttribute(POSITIONED_PARENT_ATTRIBUTE, parent.style.position);
    parent.style.position = "relative";
  }
  parent.append(host);
  if (features.quickThumbsUpEnabled) void refreshThumbsUpVisibility(message, host);
  return host;
}

function removeOrphanedMessageActions(parent: Element): void {
  const host = [...parent.children]
    .find((child): child is HTMLElement => (
      child instanceof HTMLElement && child.hasAttribute(MESSAGE_ACTIONS_HOST_ATTRIBUTE)
    ));
  if (!host || parent.querySelector(REACTION_SELECTOR)) return;

  host.remove();
  if (parent.hasAttribute(POSITIONED_PARENT_ATTRIBUTE) && parent instanceof HTMLElement) {
    parent.style.position = parent.getAttribute(POSITIONED_PARENT_ATTRIBUTE) ?? "";
    parent.removeAttribute(POSITIONED_PARENT_ATTRIBUTE);
  }
}

export function scanMessageActions(
  root: ParentNode,
  features: MessageActionFeatures = { quickReplyEnabled: true, quickThumbsUpEnabled: true, quickEditEnabled: true }
): void {
  if (root instanceof HTMLElement && root.matches(REACTION_SELECTOR)) mountMessageActions(root, features);
  root.querySelectorAll<HTMLElement>(REACTION_SELECTOR).forEach((reaction) => mountMessageActions(reaction, features));
}

export function initializeMessageActions(
  root: HTMLElement = document.body,
  features: MessageActionFeatures = { quickReplyEnabled: true, quickThumbsUpEnabled: true, quickEditEnabled: true }
): MutationObserver {
  scanMessageActions(root, features);
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node instanceof HTMLElement) {
          scanMessageActions(node, features);
          const message = node.closest<HTMLElement>("[data-id]");
          const host = message?.querySelector<HTMLElement>(`[${MESSAGE_ACTIONS_HOST_ATTRIBUTE}]`);
          if (features.quickThumbsUpEnabled && message && host) void refreshThumbsUpVisibility(message, host);
        }
      }
      if (mutation.removedNodes.length > 0 && mutation.target instanceof Element) {
        removeOrphanedMessageActions(mutation.target);
        const message = mutation.target.closest<HTMLElement>("[data-id]");
        const host = message?.querySelector<HTMLElement>(`[${MESSAGE_ACTIONS_HOST_ATTRIBUTE}]`);
        if (features.quickThumbsUpEnabled && message && host) void refreshThumbsUpVisibility(message, host);
      }
    }
  });
  observer.observe(root, { childList: true, subtree: true });
  return observer;
}
