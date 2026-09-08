import {
  activateNativeEdit,
  activateNativeReply,
  activateNativeThumbsUp,
  initializeMessageActions,
  mountMessageActions,
  scanMessageActions
} from "../src/message-actions";
import {
  REACTION_PROTOCOL_VERSION,
  REACTION_REQUEST_SOURCE,
  REACTION_RESPONSE_SOURCE,
  type ReactionQueryRequest
} from "../src/reaction-protocol";

type Rect = { left: number; top?: number; width: number; height: number };

const BOTH_ACTIONS = { quickEditEnabled: false, quickReplyEnabled: true, quickThumbsUpEnabled: true };
const REPLY_ONLY = { quickEditEnabled: false, quickReplyEnabled: true, quickThumbsUpEnabled: false };
const THUMBS_UP_ONLY = { quickEditEnabled: false, quickReplyEnabled: false, quickThumbsUpEnabled: true };

function setRect(element: Element, { left, top = 0, width, height }: Rect): void {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      x: left,
      y: top,
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      toJSON: () => ({})
    })
  });
}

function messageFixture(direction: "incoming" | "outgoing") {
  const row = document.createElement("div");
  row.dataset.id = `${direction}-message`;

  const bubble = document.createElement("div");
  bubble.dataset.testid = "msg-container";
  setRect(bubble, direction === "incoming"
    ? { left: 100, width: 220, height: 50 }
    : { left: 700, width: 220, height: 50 });

  const options = document.createElement("button");
  options.dataset.testid = "icon-down-context";
  options.setAttribute("aria-label", "Open message options");
  setRect(options, { left: direction === "incoming" ? 300 : 700, width: 24, height: 18 });

  const actionBar = document.createElement("div");
  const reactionParent = document.createElement("div");
  const reaction = document.createElement("div");
  reaction.dataset.testid = "reaction-entry-point";
  reaction.setAttribute("role", "button");
  reaction.setAttribute("aria-label", "React");
  setRect(reaction, direction === "incoming"
    ? { left: 330, width: 26, height: 26 }
    : { left: 660, width: 26, height: 26 });
  reactionParent.append(reaction);
  actionBar.append(reactionParent);
  row.append(bubble, options, actionBar);
  return { row, bubble, options, actionBar, reactionParent, reaction };
}

function makeVisibleMenuItem(label: string): HTMLElement {
  const item = document.createElement("div");
  item.setAttribute("role", "menuitem");
  item.textContent = label;
  setRect(item, { left: 400, width: 160, height: 32 });
  return item;
}

function makeVisibleReactionPickerButton(emoji = "👍"): HTMLButtonElement {
  const button = document.createElement("button");
  const image = document.createElement("img");
  image.alt = emoji;
  button.append(image);
  setRect(button, { left: 400, width: 32, height: 32 });
  return button;
}

function actionButtons(host: HTMLElement): HTMLButtonElement[] {
  return [...host.shadowRoot!.querySelectorAll<HTMLButtonElement>("button")];
}

function addThumbsUpBubble(row: HTMLElement, own = false): HTMLButtonElement {
  const bubble = document.createElement("button");
  bubble.dataset.testid = "reaction-bubble";
  const item = document.createElement("div");
  item.dataset.testid = "reaction-bubble-item";
  const wrapper = document.createElement("div");
  if (own) wrapper.className = "current-user-reaction";
  const image = document.createElement("img");
  image.alt = "👍";
  wrapper.append(image);
  item.append(wrapper);
  bubble.append(item);
  row.append(bubble);
  return bubble;
}

function answerReactionQuery(postMessage: ReturnType<typeof vi.spyOn>, hasOwnThumbsUp: boolean): void {
  const request = postMessage.mock.calls
    .map((call) => call[0] as Partial<ReactionQueryRequest>)
    .find((value) => value.source === REACTION_REQUEST_SOURCE)!;
  window.dispatchEvent(new MessageEvent("message", {
    source: window,
    origin: window.location.origin,
    data: {
      source: REACTION_RESPONSE_SOURCE,
      version: REACTION_PROTOCOL_VERSION,
      type: "own-thumbs-up-result",
      requestId: request.requestId,
      messageId: request.messageId,
      status: "ok",
      hasOwnThumbsUp
    }
  }));
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("message hover actions", () => {
  it("positions thumbs-up nearest the native reaction and reply outside it in both directions", () => {
    const incoming = messageFixture("incoming");
    const outgoing = messageFixture("outgoing");
    document.body.append(incoming.row, outgoing.row);

    const incomingHost = mountMessageActions(incoming.reaction, BOTH_ACTIONS)!;
    const outgoingHost = mountMessageActions(outgoing.reaction, BOTH_ACTIONS)!;

    expect(incomingHost.style.left).toBe("calc(100% + 6px)");
    expect(incomingHost.style.right).toBe("");
    expect(outgoingHost.style.right).toBe("calc(100% + 6px)");
    expect(outgoingHost.style.left).toBe("");
    expect(outgoingHost.hasAttribute("data-outgoing")).toBe(true);
    expect(actionButtons(incomingHost).map((button) => button.getAttribute("aria-label"))).toEqual([
      "Quick thumbs up",
      "Quick reply"
    ]);
    expect(actionButtons(outgoingHost).map((button) => button.getAttribute("aria-label"))).toEqual([
      "Quick thumbs up",
      "Quick reply"
    ]);
    expect(outgoingHost.shadowRoot?.querySelector("style")?.textContent).toContain("flex-direction: row-reverse");
  });

  it("renders either action independently and skips an entirely disabled cluster", () => {
    const replyFixture = messageFixture("incoming");
    const thumbsFixture = messageFixture("incoming");
    const disabledFixture = messageFixture("incoming");
    document.body.append(replyFixture.row, thumbsFixture.row, disabledFixture.row);

    expect(actionButtons(mountMessageActions(replyFixture.reaction, REPLY_ONLY)!).map((button) => (
      button.getAttribute("aria-label")
    ))).toEqual(["Quick reply"]);
    expect(actionButtons(mountMessageActions(thumbsFixture.reaction, THUMBS_UP_ONLY)!).map((button) => (
      button.getAttribute("aria-label")
    ))).toEqual(["Quick thumbs up"]);
    expect(mountMessageActions(disabledFixture.reaction, {
      quickEditEnabled: false,
      quickReplyEnabled: false,
      quickThumbsUpEnabled: false
    })).toBeNull();
  });

  it("is idempotent across rescans and replaces a removed native action bar", async () => {
    const fixture = messageFixture("incoming");
    document.body.append(fixture.row);
    const observer = initializeMessageActions(document.body, BOTH_ACTIONS);

    scanMessageActions(fixture.row, BOTH_ACTIONS);
    scanMessageActions(fixture.row, BOTH_ACTIONS);
    expect(fixture.row.querySelectorAll("[data-betterwapp-message-actions]")).toHaveLength(1);

    fixture.actionBar.remove();
    const replacement = document.createElement("div");
    const reactionParent = document.createElement("div");
    const reaction = document.createElement("div");
    reaction.dataset.testid = "reaction-entry-point";
    setRect(reaction, { left: 330, width: 26, height: 26 });
    reactionParent.append(reaction);
    replacement.append(reactionParent);
    fixture.row.append(replacement);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(fixture.row.querySelectorAll("[data-betterwapp-message-actions]")).toHaveLength(1);
    expect(reactionParent.querySelector("[data-betterwapp-message-actions]")).not.toBeNull();
    observer.disconnect();
  });

  it("removes the cluster and restores its parent when WhatsApp removes the reaction control", async () => {
    const fixture = messageFixture("incoming");
    document.body.append(fixture.row);
    const observer = initializeMessageActions(document.body, BOTH_ACTIONS);
    const host = fixture.row.querySelector<HTMLElement>("[data-betterwapp-message-actions]")!;

    expect(host).not.toBeNull();
    expect(fixture.reactionParent.style.position).toBe("relative");
    fixture.reaction.remove();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(fixture.row.querySelector("[data-betterwapp-message-actions]")).toBeNull();
    expect(fixture.reactionParent.style.position).toBe("");
    observer.disconnect();
  });

  it("isolates pointer events and disables thumbs-up while its native action is pending", async () => {
    const fixture = messageFixture("incoming");
    const rowPointerDown = vi.fn();
    const rowMouseDown = vi.fn();
    const rowClickTargets: EventTarget[] = [];
    fixture.row.addEventListener("pointerdown", rowPointerDown);
    fixture.row.addEventListener("mousedown", rowMouseDown);
    fixture.row.addEventListener("click", (event) => rowClickTargets.push(event.target!));
    const nativeReactClick = vi.fn();
    fixture.reaction.addEventListener("click", nativeReactClick);
    document.body.append(fixture.row);

    const host = mountMessageActions(fixture.reaction, THUMBS_UP_ONLY)!;
    const button = actionButtons(host)[0]!;
    button.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, composed: true }));
    button.click();
    button.click();

    expect(rowPointerDown).not.toHaveBeenCalled();
    expect(rowMouseDown).not.toHaveBeenCalled();
    expect(rowClickTargets).toEqual([fixture.reaction]);
    expect(nativeReactClick).toHaveBeenCalledOnce();
    expect(button.disabled).toBe(true);

    const thumbsUp = makeVisibleReactionPickerButton();
    thumbsUp.addEventListener("click", () => thumbsUp.remove());
    document.body.append(thumbsUp);
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(thumbsUp.isConnected).toBe(false);
    expect(button.hidden).toBe(true);
  });

  it("hides thumbs-up only when the current user already supplied the visible reaction", async () => {
    const ownFixture = messageFixture("incoming");
    const otherFixture = messageFixture("incoming");
    addThumbsUpBubble(ownFixture.row);
    addThumbsUpBubble(otherFixture.row);
    document.body.append(ownFixture.row, otherFixture.row);
    const postMessage = vi.spyOn(window, "postMessage");

    const ownHost = mountMessageActions(ownFixture.reaction, BOTH_ACTIONS)!;
    answerReactionQuery(postMessage, true);
    await vi.waitFor(() => expect(actionButtons(ownHost)[0]?.hidden).toBe(true));
    expect(ownHost.style.width).toBe("26px");

    postMessage.mockClear();
    const otherHost = mountMessageActions(otherFixture.reaction, BOTH_ACTIONS)!;
    answerReactionQuery(postMessage, false);
    await vi.waitFor(() => expect(actionButtons(otherHost)[0]?.hidden).toBe(false));
    expect(otherHost.style.width).toBe("58px");
  });

  it("uses WhatsApp's rendered current-user marker without waiting for the bridge", () => {
    const fixture = messageFixture("incoming");
    addThumbsUpBubble(fixture.row, true);
    document.body.append(fixture.row);
    const postMessage = vi.spyOn(window, "postMessage");

    const host = mountMessageActions(fixture.reaction, BOTH_ACTIONS)!;

    expect(actionButtons(host)[0]?.hidden).toBe(true);
    expect(host.style.width).toBe("26px");
    expect(postMessage).not.toHaveBeenCalledWith(expect.objectContaining({
      source: REACTION_REQUEST_SOURCE
    }), expect.anything());
  });

  it("keeps thumbs-up hidden while WhatsApp replaces the action bar before rendering the reaction", async () => {
    vi.useFakeTimers();
    const fixture = messageFixture("incoming");
    fixture.reaction.addEventListener("click", () => {
      const pickerThumbsUp = makeVisibleReactionPickerButton();
      pickerThumbsUp.addEventListener("click", () => pickerThumbsUp.remove());
      document.body.append(pickerThumbsUp);
    });
    document.body.append(fixture.row);
    const observer = initializeMessageActions(document.body, BOTH_ACTIONS);
    const initialHost = fixture.row.querySelector<HTMLElement>("[data-betterwapp-message-actions]")!;

    actionButtons(initialHost)[0]!.click();
    await vi.waitFor(() => expect(actionButtons(initialHost)[0]?.hidden).toBe(true));
    fixture.actionBar.append(document.createElement("span"));
    await vi.advanceTimersByTimeAsync(0);

    expect(actionButtons(initialHost)[0]?.hidden).toBe(true);
    addThumbsUpBubble(fixture.row, true);
    await vi.advanceTimersByTimeAsync(0);
    expect(actionButtons(initialHost)[0]?.hidden).toBe(true);
    observer.disconnect();
  });

  it("shows thumbs-up again after the current user's reaction bubble is removed", async () => {
    const fixture = messageFixture("incoming");
    const bubble = addThumbsUpBubble(fixture.row, true);
    document.body.append(fixture.row);
    const observer = initializeMessageActions(document.body, BOTH_ACTIONS);
    const host = fixture.row.querySelector<HTMLElement>("[data-betterwapp-message-actions]")!;
    expect(actionButtons(host)[0]?.hidden).toBe(true);

    bubble.remove();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(actionButtons(host)[0]?.hidden).toBe(false);
    expect(host.style.width).toBe("58px");
    observer.disconnect();
  });

  it("shows thumbs-up without querying the bridge when no thumbs-up reaction is rendered", () => {
    const fixture = messageFixture("incoming");
    document.body.append(fixture.row);
    const postMessage = vi.spyOn(window, "postMessage");

    const host = mountMessageActions(fixture.reaction, BOTH_ACTIONS)!;

    expect(actionButtons(host)[0]?.hidden).toBe(false);
    expect(postMessage).not.toHaveBeenCalledWith(expect.objectContaining({
      source: REACTION_REQUEST_SOURCE
    }), expect.anything());
  });
});

describe("native thumbs-up action", () => {
  it("selects the picker thumbs-up and ignores reaction-bubble images inside messages", async () => {
    const fixture = messageFixture("incoming");
    const existingReaction = makeVisibleReactionPickerButton();
    existingReaction.dataset.testid = "reaction-bubble";
    const existingReactionClick = vi.fn();
    existingReaction.addEventListener("click", existingReactionClick);
    fixture.row.append(existingReaction);

    const pickerThumbsUp = makeVisibleReactionPickerButton();
    const pickerThumbsUpClick = vi.fn();
    pickerThumbsUp.addEventListener("click", pickerThumbsUpClick);
    fixture.reaction.addEventListener("click", () => document.body.append(pickerThumbsUp));
    document.body.append(fixture.row);

    await expect(activateNativeThumbsUp(fixture.reaction)).resolves.toBe(true);
    expect(pickerThumbsUpClick).toHaveBeenCalledOnce();
    expect(existingReactionClick).not.toHaveBeenCalled();
  });

  it("delegates every repeat click to WhatsApp's native picker", async () => {
    const fixture = messageFixture("outgoing");
    const nativeReactClick = vi.fn();
    const pickerClicks = vi.fn();
    fixture.reaction.addEventListener("click", () => {
      nativeReactClick();
      const pickerThumbsUp = makeVisibleReactionPickerButton();
      pickerThumbsUp.addEventListener("click", () => {
        pickerClicks();
        pickerThumbsUp.remove();
      });
      document.body.append(pickerThumbsUp);
    });
    document.body.append(fixture.row);

    await expect(activateNativeThumbsUp(fixture.reaction)).resolves.toBe(true);
    await expect(activateNativeThumbsUp(fixture.reaction)).resolves.toBe(true);

    expect(nativeReactClick).toHaveBeenCalledTimes(2);
    expect(pickerClicks).toHaveBeenCalledTimes(2);
  });

  it("fails safely when the native reaction control is missing or hidden", async () => {
    const fixture = messageFixture("incoming");
    document.body.append(fixture.row);
    fixture.reaction.remove();
    await expect(activateNativeThumbsUp(fixture.reaction)).resolves.toBe(false);

    fixture.reactionParent.append(fixture.reaction);
    setRect(fixture.reaction, { left: 330, width: 0, height: 0 });
    await expect(activateNativeThumbsUp(fixture.reaction)).resolves.toBe(false);
  });

  it("leaves a changed native picker open when no thumbs-up option appears", async () => {
    vi.useFakeTimers();
    const fixture = messageFixture("incoming");
    const heart = makeVisibleReactionPickerButton("❤️");
    fixture.reaction.addEventListener("click", () => document.body.append(heart));
    document.body.append(fixture.row);

    const result = activateNativeThumbsUp(fixture.reaction);
    await vi.advanceTimersByTimeAsync(901);

    await expect(result).resolves.toBe(false);
    expect(heart.isConnected).toBe(true);
  });
});

describe("native quick reply action", () => {
  it("uses the exact native Reply item, focuses the composer, and never submits", async () => {
    const fixture = messageFixture("outgoing");
    const footer = document.createElement("footer");
    const form = document.createElement("form");
    const composer = document.createElement("div");
    composer.setAttribute("contenteditable", "true");
    composer.tabIndex = 0;
    composer.setAttribute("role", "textbox");
    composer.setAttribute("aria-label", "Type a message");
    form.append(composer);
    footer.append(form);
    const submit = vi.fn((event: Event) => event.preventDefault());
    form.addEventListener("submit", submit);

    const replyPrivately = makeVisibleMenuItem("Reply privately");
    const reply = makeVisibleMenuItem("Reply");
    const replyPrivatelyClick = vi.fn();
    const replyClick = vi.fn();
    replyPrivately.addEventListener("click", replyPrivatelyClick);
    reply.addEventListener("click", replyClick);
    fixture.options.addEventListener("click", () => document.body.append(replyPrivately, reply));
    document.body.append(fixture.row, footer);

    const host = mountMessageActions(fixture.reaction, REPLY_ONLY)!;
    actionButtons(host)[0]!.click();
    await vi.waitFor(() => expect(replyClick).toHaveBeenCalledOnce());

    expect(replyPrivatelyClick).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(composer);
    expect(submit).not.toHaveBeenCalled();
  });

  it("fails safely when the native options control is missing", async () => {
    const fixture = messageFixture("incoming");
    fixture.options.remove();
    document.body.append(fixture.row);

    await expect(activateNativeReply(fixture.row)).resolves.toBe(false);
  });

  it("leaves a changed native menu open when no exact Reply item appears", async () => {
    vi.useFakeTimers();
    const fixture = messageFixture("incoming");
    const replyPrivately = makeVisibleMenuItem("Reply privately");
    fixture.options.addEventListener("click", () => document.body.append(replyPrivately));
    document.body.append(fixture.row);

    const result = activateNativeReply(fixture.row);
    await vi.advanceTimersByTimeAsync(901);

    await expect(result).resolves.toBe(false);
    expect(replyPrivately.isConnected).toBe(true);
  });
});

describe("quick edit", () => {
  const EDIT_ONLY = { quickReplyEnabled: false, quickThumbsUpEnabled: false, quickEditEnabled: true };

  it("adds edit after reply only on outgoing messages and sizes three actions", () => {
    const incoming = messageFixture("incoming");
    const outgoing = messageFixture("outgoing");
    document.body.append(incoming.row, outgoing.row);
    const incomingHost = mountMessageActions(incoming.reaction)!;
    const outgoingHost = mountMessageActions(outgoing.reaction)!;
    expect(actionButtons(incomingHost).map(button => button.dataset.action)).toEqual(["thumbs-up", "reply"]);
    expect(actionButtons(outgoingHost).map(button => button.dataset.action)).toEqual(["thumbs-up", "reply", "edit"]);
    expect(outgoingHost.style.width).toBe("90px");
    addThumbsUpBubble(outgoing.row, true);
    mountMessageActions(outgoing.reaction);
    expect(outgoingHost.style.width).toBe("58px");
    expect(actionButtons(outgoingHost)[0].hidden).toBe(true);
  });

  it("supports edit alone without mounting an empty incoming toolbar", () => {
    const incoming = messageFixture("incoming");
    const outgoing = messageFixture("outgoing");
    document.body.append(incoming.row, outgoing.row);
    expect(mountMessageActions(incoming.reaction, EDIT_ONLY)).toBeNull();
    const host = mountMessageActions(outgoing.reaction, EDIT_ONLY)!;
    expect(actionButtons(host).map(button => button.getAttribute("aria-label"))).toEqual(["Quick edit"]);
    expect(host.style.width).toBe("26px");
  });

  it("selects only exact visible Edit after delayed rendering and blocks repeat clicks", async () => {
    const fixture = messageFixture("outgoing");
    document.body.append(fixture.row);
    const optionsClick = vi.fn();
    fixture.options.addEventListener("click", optionsClick);
    const host = mountMessageActions(fixture.reaction, EDIT_ONLY)!;
    const button = actionButtons(host)[0];
    const pointer = vi.fn();
    fixture.row.addEventListener("pointerdown", pointer);
    button.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    button.click();
    button.click();
    expect(pointer).not.toHaveBeenCalled();
    expect(optionsClick).toHaveBeenCalledOnce();
    expect(button.disabled).toBe(true);
    const other = makeVisibleMenuItem("Edit something else");
    const hidden = makeVisibleMenuItem("Edit");
    setRect(hidden, { left: 0, width: 0, height: 0 });
    const edit = makeVisibleMenuItem("  Edit  ");
    const otherClick = vi.fn();
    const editClick = vi.fn();
    other.addEventListener("click", otherClick);
    hidden.addEventListener("click", otherClick);
    edit.addEventListener("click", editClick);
    document.body.append(other, hidden, edit);
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(editClick).toHaveBeenCalledOnce();
    expect(otherClick).not.toHaveBeenCalled();
    expect(document.querySelector("[data-betterwapp-edit-error]")).toBeNull();
  });

  it("fails safely without native options", async () => {
    const fixture = messageFixture("outgoing");
    document.body.append(fixture.row);
    fixture.options.remove();
    await expect(activateNativeEdit(fixture.row)).resolves.toBe(false);
    expect(document.querySelector("[data-betterwapp-edit-error]")?.shadowRoot?.querySelector("[role='alert']")?.textContent)
      .toBe("Edit is unavailable for this message.");
  });

  it("leaves the menu open and re-enables the button when Edit is unavailable", async () => {
    vi.useFakeTimers();
    const fixture = messageFixture("outgoing");
    const reply = makeVisibleMenuItem("Reply");
    const replyClick = vi.fn();
    reply.addEventListener("click", replyClick);
    fixture.options.addEventListener("click", () => document.body.append(reply));
    document.body.append(fixture.row);
    const button = actionButtons(mountMessageActions(fixture.reaction, EDIT_ONLY)!)[0];
    button.click();
    await vi.advanceTimersByTimeAsync(901);
    expect(reply.isConnected).toBe(true);
    expect(replyClick).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);
    expect(document.querySelector("[data-betterwapp-edit-error]")?.shadowRoot?.querySelector("[role='alert']")?.textContent)
      .toBe("Edit is unavailable for this message.");
    button.click();
    await vi.advanceTimersByTimeAsync(901);
    expect(document.querySelectorAll("[data-betterwapp-edit-error]")).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(document.querySelector("[data-betterwapp-edit-error]")).toBeNull();
  });
});
