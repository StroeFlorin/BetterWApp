import {
  ReadReceiptController,
  findMessageTime,
  renderReadReceipts,
  safePhotoUrl
} from "../src/read-receipts";
import {
  RECEIPT_PROTOCOL_VERSION,
  RECEIPT_REQUEST_SOURCE,
  RECEIPT_RESPONSE_SOURCE,
  type ReceiptQueryRequest,
  type ReceiptReader
} from "../src/receipt-protocol";

const MESSAGE_ID = "true_120363000000000000@g.us_AAAAAAAAAAAAAAAAAAAA";

function messageFixture(): { message: HTMLElement; time: HTMLElement; checkmark: HTMLElement } {
  const message = document.createElement("div");
  message.className = "message-out";
  message.dataset.id = MESSAGE_ID;
  const text = document.createElement("span");
  text.textContent = "Hello group";
  const time = document.createElement("span");
  time.dataset.betterwappTimeFixture = "";
  time.textContent = "19:36";
  const checkmark = document.createElement("span");
  checkmark.dataset.testid = "msg-dblcheck";
  checkmark.textContent = "✓✓";
  message.append(text, time, checkmark);
  return { message, time, checkmark };
}

function readers(count: number): ReceiptReader[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `reader-${index + 1}`,
    name: `Reader ${index + 1}`,
    readAt: 1_720_000_000 - index,
    ...(index === 0 ? { photoUrl: "https://pps.whatsapp.net/photo.jpg" } : {})
  }));
}

Object.defineProperty(globalThis, "chrome", {
  configurable: true,
  value: { runtime: { id: "betterwapp-test-extension" } }
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("read receipt rendering", () => {
  it("finds the visible time in WhatsApp's current message metadata markup", () => {
    const message = document.createElement("div");
    message.dataset.id = "3EB0CAF2F148A0E14F3E52";
    message.innerHTML = `
      <span data-testid="tail-out" data-icon="tail-out"></span>
      <span aria-hidden="true"><span>17:36</span></span>
      <div data-testid="msg-meta" role="button"><span><span>17:36</span></span><span aria-label="Read"></span></div>
    `;
    document.body.append(message);

    const time = findMessageTime(message);

    expect(time?.textContent).toBe("17:36");
    expect(time?.closest("[data-testid='msg-meta']")).not.toBeNull();
  });

  it("moves WhatsApp's metadata into a dedicated row and restores native styles on removal", () => {
    const message = document.createElement("div");
    message.dataset.id = "3EB0CAF2F148A0E14F3E52";
    message.innerHTML = `
      <div class="native-content" style="padding-right: 8px">
        <span aria-hidden="true"><span></span><span>17:36</span></span>
        <div class="native-footer"><div data-testid="msg-meta"><span data-betterwapp-time-fixture>17:36</span><span>✓✓</span></div></div>
      </div>
    `;
    document.body.append(message);

    renderReadReceipts(message, readers(2));

    const footer = message.querySelector<HTMLElement>("[data-betterwapp-readers-footer]");
    const meta = message.querySelector<HTMLElement>("[data-betterwapp-readers-meta]");
    const reservation = message.querySelector<HTMLElement>("[data-betterwapp-readers-reservation]");
    const content = message.querySelector<HTMLElement>(".native-content");
    expect(footer?.style.getPropertyValue("float")).toBe("none");
    expect(footer?.style.getPropertyValue("justify-content")).toBe("flex-end");
    expect(footer?.style.getPropertyValue("height")).toBe("22px");
    expect(footer?.style.transform).toBe("none");
    expect(meta?.style.getPropertyValue("min-height")).toBe("21px");
    expect(reservation?.style.getPropertyValue("display")).toBe("none");
    expect(content?.style.paddingRight).toBe("8px");

    renderReadReceipts(message, []);
    expect(footer?.hasAttribute("data-betterwapp-readers-footer")).toBe(false);
    expect(footer?.hasAttribute("style")).toBe(false);
    expect(meta?.hasAttribute("style")).toBe(false);
    expect(reservation?.hasAttribute("style")).toBe(false);
    expect(content?.getAttribute("style")).toBe("padding-right: 8px");
  });

  it.each(["Text", '<img alt="Photo" width="58" height="58">'])(
    "preserves the native insets of a quoted reply with %s",
    (preview) => {
      const message = document.createElement("div");
      message.innerHTML = `
        <div class="native-content" style="padding: 3px 8px">
          <div role="button" aria-label="Quoted message" style="margin-inline: -5px">${preview}</div>
          <span>Reply</span>
          <div class="native-footer"><div data-testid="msg-meta"><span>16:09</span><span>✓✓</span></div></div>
        </div>
      `;
      document.body.append(message);
      const content = message.querySelector<HTMLElement>(".native-content")!;
      const quote = content.querySelector<HTMLElement>("[role='button']")!;
      const originalQuote = quote.outerHTML;
      const footer = content.querySelector<HTMLElement>(".native-footer")!;

      for (const count of [1, 5]) {
        renderReadReceipts(message, readers(count));
        expect(content.style.paddingRight).toBe(content.style.paddingLeft);
        expect(quote.outerHTML).toBe(originalQuote);
        expect(footer.style.justifyContent).toBe("flex-end");
        expect(footer.style.transform).toBe("none");
      }
    }
  );

  it("keeps the sticker's standalone timestamp badge clear of the following message", () => {
    const message = document.createElement("div");
    message.innerHTML = `
      <button aria-label="Sticker"></button>
      <div class="sticker-badge" style="padding: 3px 8px; width: fit-content">
        <div data-testid="msg-meta"><span>23:55</span><span>✓✓</span></div>
      </div>
    `;
    document.body.append(message);
    const badge = message.querySelector<HTMLElement>(".sticker-badge")!;
    const nativeStyle = badge.getAttribute("style");
    const original = message.innerHTML;

    for (const count of [3, 5]) {
      const host = renderReadReceipts(message, readers(count));
      expect(badge.contains(host)).toBe(true);
      expect(badge.getAttribute("style")).toBe(nativeStyle);
    }

    renderReadReceipts(message, []);
    expect(message.innerHTML).toBe(original);
  });

  it("keeps the reader row below the photo across updates without widening the bubble", () => {
    const message = document.createElement("div");
    message.dataset.id = "3EB0CAF2F148A0E14F3E52";
    message.innerHTML = `
      <div class="native-content" style="padding: 3px">
        <button aria-label="Open picture"><img width="312" height="83"></button>
        <div class="native-footer" style="position: absolute; right: 7px; bottom: 4px">
          <div data-testid="msg-meta"><span data-betterwapp-time-fixture>17:36</span><span>✓✓</span></div>
        </div>
      </div>
    `;
    document.body.append(message);

    const content = message.querySelector<HTMLElement>(".native-content")!;
    const footer = message.querySelector<HTMLElement>(".native-footer")!;
    const original = message.innerHTML;
    for (const count of [2, 5]) {
      renderReadReceipts(message, readers(count));
      expect(footer.style.position).toBe("static");
      expect(footer.style.justifyContent).toBe("flex-end");
      expect(footer.style.transform).toBe("none");
      expect(content.style.paddingRight).toBe("3px");
      expect(footer.querySelectorAll("[data-betterwapp-readers]")).toHaveLength(1);
    }

    renderReadReceipts(message, []);
    expect(message.innerHTML).toBe(original);
  });

  it("places three avatars and an overflow count immediately before the time", () => {
    const { message, time, checkmark } = messageFixture();
    document.body.append(message);

    const host = renderReadReceipts(message, readers(5))!;

    expect(findMessageTime(message)).toBe(time);
    expect(host.nextSibling).toBe(time);
    expect(message.querySelector("[data-testid='msg-dblcheck']")).toBe(checkmark);
    expect(host.shadowRoot?.querySelectorAll(".avatar")).toHaveLength(3);
    expect(host.shadowRoot?.querySelector(".overflow")?.textContent).toBe("+2");
    expect(host.shadowRoot?.querySelectorAll(".reader")).toHaveLength(5);
    expect(host.shadowRoot?.querySelector("img")?.src).toBe("https://pps.whatsapp.net/photo.jpg");
    expect(host.shadowRoot?.querySelector<HTMLElement>(".avatar")?.title).toMatch(/^Reader 1\nRead /);
    expect(host.shadowRoot?.querySelector<HTMLElement>(".avatar")?.getAttribute("aria-label"))
      .toMatch(/^Reader 1\nRead /);
  });

  it("renders names and read times in the complete accessible popover", () => {
    const { message } = messageFixture();
    document.body.append(message);
    const host = renderReadReceipts(message, readers(2))!;
    const shadow = host.shadowRoot!;
    const button = shadow.querySelector<HTMLButtonElement>("button")!;
    const popover = shadow.querySelector<HTMLElement>("[popover]")!;

    expect(button.getAttribute("aria-label")).toBe("2 people have read this message");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-controls")).toBe(popover.id);
    expect(popover.getAttribute("role")).toBe("dialog");
    expect([...shadow.querySelectorAll(".reader-name")].map((node) => node.textContent))
      .toEqual(["Reader 1", "Reader 2"]);
    expect(shadow.querySelector(".reader-time")?.textContent).toMatch(/^Read /);
  });

  it("opens the popover without triggering WhatsApp's message click handler", () => {
    const { message } = messageFixture();
    const whatsappClick = vi.fn();
    message.addEventListener("click", whatsappClick);
    document.body.append(message);
    const host = renderReadReceipts(message, readers(2))!;
    const button = host.shadowRoot!.querySelector<HTMLButtonElement>("button")!;
    const popover = host.shadowRoot!.querySelector<HTMLElement>("[popover]")!;
    vi.spyOn(popover, "matches").mockImplementation((selector) => (
      selector === ":popover-open" && popover.dataset.open === "true"
    ));
    Object.defineProperty(popover, "showPopover", {
      configurable: true,
      value: () => { popover.dataset.open = "true"; }
    });

    button.click();
    popover.dispatchEvent(new Event("toggle"));

    expect(popover.dataset.open).toBe("true");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(whatsappClick).not.toHaveBeenCalled();
  });

  it("uses initials when a profile photo is unavailable and stays idempotent", () => {
    const { message } = messageFixture();
    document.body.append(message);
    renderReadReceipts(message, [{ id: "one", name: "Ada Lovelace", readAt: 1_720_000_000 }]);
    const updated = renderReadReceipts(message, [{ id: "two", name: "Grace Hopper", readAt: 1_720_000_001 }])!;

    expect(message.querySelectorAll("[data-betterwapp-readers]")).toHaveLength(1);
    expect(updated.shadowRoot?.querySelector(".avatar-fallback")?.textContent).toBe("GH");
    expect(updated.shadowRoot?.querySelector("img")).toBeNull();
  });

  it("removes the UI when there are no readers", () => {
    const { message } = messageFixture();
    document.body.append(message);
    renderReadReceipts(message, readers(1));
    renderReadReceipts(message, []);
    expect(message.querySelector("[data-betterwapp-readers]")).toBeNull();
  });

  it("accepts only safe profile photo URLs", () => {
    expect(safePhotoUrl("https://pps.whatsapp.net/photo.jpg")).toBe("https://pps.whatsapp.net/photo.jpg");
    expect(safePhotoUrl("javascript:alert(1)")).toBeUndefined();
    expect(safePhotoUrl("http://example.com/photo.jpg")).toBeUndefined();
  });
});

describe("read receipt controller", () => {
  it("queries visible messages, validates the response, and renders newest readers first", async () => {
    const { message } = messageFixture();
    document.body.append(message);
    const postMessage = vi.spyOn(window, "postMessage");
    const controller = new ReadReceiptController(document.body);
    await Promise.resolve();

    const request = postMessage.mock.calls[0]?.[0] as ReceiptQueryRequest;
    expect(request).toMatchObject({
      source: RECEIPT_REQUEST_SOURCE,
      version: RECEIPT_PROTOCOL_VERSION,
      type: "query",
      messageIds: [MESSAGE_ID]
    });
    controller.flush();
    expect(postMessage).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new MessageEvent("message", {
      source: window,
      data: {
        source: RECEIPT_RESPONSE_SOURCE,
        version: RECEIPT_PROTOCOL_VERSION,
        type: "result",
        requestId: request.requestId,
        results: [{
          messageId: MESSAGE_ID,
          status: "ok",
          readers: [
            { id: "older", name: "Older Reader", readAt: 100 },
            { id: "newer", name: "Newer Reader", readAt: 200 }
          ],
          readRemaining: 1
        }]
      }
    }));

    const names = message.querySelector<HTMLElement>("[data-betterwapp-readers]")?.shadowRoot
      ?.querySelectorAll(".reader-name");
    expect([...names ?? []].map((node) => node.textContent)).toEqual(["Newer Reader", "Older Reader"]);
    controller.stop();
  });

  it("ignores forged request IDs and stops polling once everyone has read", async () => {
    vi.useFakeTimers();
    const { message } = messageFixture();
    document.body.append(message);
    const postMessage = vi.spyOn(window, "postMessage");
    const controller = new ReadReceiptController(document.body);
    await Promise.resolve();
    const request = postMessage.mock.calls[0]?.[0] as ReceiptQueryRequest;

    window.dispatchEvent(new MessageEvent("message", {
      source: window,
      data: {
        source: RECEIPT_RESPONSE_SOURCE,
        version: RECEIPT_PROTOCOL_VERSION,
        type: "result",
        requestId: "forged-request",
        results: [{ messageId: MESSAGE_ID, status: "ok", readers: readers(1), readRemaining: 0 }]
      }
    }));
    expect(message.querySelector("[data-betterwapp-readers]")).toBeNull();

    window.dispatchEvent(new MessageEvent("message", {
      source: window,
      data: {
        source: RECEIPT_RESPONSE_SOURCE,
        version: RECEIPT_PROTOCOL_VERSION,
        type: "result",
        requestId: request.requestId,
        results: [{ messageId: MESSAGE_ID, status: "ok", readers: readers(1), readRemaining: 0 }]
      }
    }));
    expect(message.querySelector("[data-betterwapp-readers]")).not.toBeNull();

    postMessage.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(postMessage).not.toHaveBeenCalled();
    controller.stop();
  });
});
