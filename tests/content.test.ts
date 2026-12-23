import type { MockInstance } from "vitest";
import { initialize } from "../src/content";
import * as messageActions from "../src/message-actions";
import * as readReceipts from "../src/read-receipts";
import * as tiktok from "../src/tiktok-previews";

let actions: MockInstance<typeof messageActions.initializeMessageActions>;
let receipts: MockInstance<typeof readReceipts.initializeReadReceipts>;
let previews: MockInstance<typeof tiktok.initializeTikTokPreviews>;

beforeEach(() => {
  document.body.replaceChildren();
  actions = vi.spyOn(messageActions, "initializeMessageActions");
  receipts = vi.spyOn(readReceipts, "initializeReadReceipts");
  previews = vi.spyOn(tiktok, "initializeTikTokPreviews");
});

afterEach(() => {
  actions.mock.results.forEach((result) => result.value?.disconnect());
  receipts.mock.results.forEach((result) => result.value?.stop());
  previews.mock.results.forEach((result) => result.value?.stop());
  document.body.replaceChildren();
});

it("starts the enabled chat enhancements", () => {
  initialize();
  expect(receipts).toHaveBeenCalledWith(document.body);
  expect(previews).toHaveBeenCalledWith(document.body);
  expect(actions).toHaveBeenCalledWith(document.body, {
    quickEditEnabled: true,
    quickReplyEnabled: true,
    quickThumbsUpEnabled: true
  });
});

it("does not start disabled enhancements", () => {
  initialize(document.body, {
    readReceiptsEnabled: false,
    quickEditEnabled: false,
    quickReplyEnabled: false,
    quickThumbsUpEnabled: false,
    tiktokPlayerEnabled: false
  });
  expect(receipts).not.toHaveBeenCalled();
  expect(previews).not.toHaveBeenCalled();
  expect(actions).not.toHaveBeenCalled();
});

it("preserves existing and newly rendered native link previews and their click handlers", async () => {
  const message = document.createElement("div");
  message.className = "message-in";
  message.dataset.id = "message-1";
  message.innerHTML = `
    <div data-testid="msg-container">
      <div data-pre-plain-text="[12:00] Contact: ">
        <div data-testid="link-preview" style="width: 280px">
          <a href="https://example.com/post"><img src="https://example.com/image.jpg" />Native preview</a>
        </div>
        <a href="https://example.com/post">https://example.com/post</a>
      </div>
      <span data-testid="msg-time">12:00</span>
    </div>
    <div><button data-testid="reaction-entry-point">React</button></div>
  `;
  const laterMessage = message.cloneNode(true) as HTMLElement;
  laterMessage.dataset.id = "message-2";
  document.body.append(message);
  const originalBubble = message.querySelector("[data-testid='msg-container']")!.outerHTML;
  const nativeClick = vi.fn((event: Event) => event.preventDefault());
  message.addEventListener("click", nativeClick);
  laterMessage.addEventListener("click", nativeClick);

  initialize();
  document.body.append(laterMessage);
  await vi.waitFor(() => {
    expect(laterMessage.querySelector("[data-betterwapp-message-actions]")).not.toBeNull();
  });

  for (const row of [message, laterMessage]) {
    expect(row.querySelector("[data-testid='msg-container']")!.outerHTML).toBe(originalBubble);
    expect(row.querySelector("[data-testid='link-preview']")!.shadowRoot).toBeNull();
    row.querySelector<HTMLAnchorElement>("[data-testid='link-preview'] a")!.click();
  }
  expect(nativeClick).toHaveBeenCalledTimes(2);
});
