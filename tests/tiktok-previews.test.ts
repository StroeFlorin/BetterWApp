import { METADATA_REQUEST, PLAYER_PREFIX, TIKTOK_ORIGIN } from "../src/tiktok-links";
import { initializeTikTokPreviews } from "../src/tiktok-previews";

const short = "https://vm.tiktok.com/ZExample1/";
const id = "7123456789012345678";
const full = `https://www.tiktok.com/@example/video/${id}`;
const hostSelector = "[data-betterwapp-tiktok]";
let previews: ReturnType<typeof initializeTikTokPreviews>;

function message(url = short): HTMLElement {
  const row = document.createElement("div");
  row.dataset.id = "example";
  row.className = "message-in";
  row.innerHTML = `
    <div data-testid="msg-container">
      <div class="card"><img src="data:image/png;base64,abc"><span>TikTok · Title</span><small>vm.tiktok.com</small></div>
      <div><a href="${url}">${url}</a></div>
      <span data-testid="msg-time">12:00</span>
    </div>
  `;
  return row;
}

function notify(frame: HTMLIFrameElement, state: string, origin = TIKTOK_ORIGIN): void {
  window.dispatchEvent(new MessageEvent("message", {
    origin, source: frame.contentWindow, data: { type: "betterwapp-tiktok", state }
  }));
}

afterEach(() => {
  previews?.stop();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  vi.useRealTimers();
  Reflect.deleteProperty(document, "fullscreenEnabled");
  Reflect.deleteProperty(document, "fullscreenElement");
  Reflect.deleteProperty(document, "exitFullscreen");
});

it("loads metadata only when visible, places it above the cover and reuses the resolved video ID", async () => {
  const title = "A long caption <a href='test'>with text</a> that is safe to show in a tooltip";
  const sendMessage = vi.fn().mockResolvedValue({ id, channel: "Example Channel", title, cover: null });
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  let visible!: (isIntersecting: boolean) => void;
  const disconnect = vi.fn();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      visible = (isIntersecting) => callback([{ isIntersecting }]);
    }
    observe() {}
    disconnect = disconnect;
  });
  const row = message(short + "?tracking=yes");
  document.body.append(row);
  previews = initializeTikTokPreviews();
  const host = row.querySelector<HTMLElement>(hostSelector)!;
  visible(false);
  expect(sendMessage).not.toHaveBeenCalled();
  visible(true);
  await Promise.resolve();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(sendMessage).toHaveBeenCalledWith({ type: METADATA_REQUEST, source: short });
  const heading = host.querySelector(".betterwapp-tiktok-heading")!;
  expect(heading.nextElementSibling?.querySelector("img")).not.toBeNull();
  expect(heading.querySelector("strong")?.textContent).toBe("Example Channel");
  expect(heading.querySelector("span")?.title).toBe(title);
  expect(heading.querySelector("a")).toBeNull();
  expect(host.querySelector("iframe")).toBeNull();
  host.querySelector("button")!.click();
  expect(host.querySelector("iframe")?.src).toBe(PLAYER_PREFIX + id);
});

it("keeps the original poster and channel when metadata fails", async () => {
  const sendMessage = vi.fn().mockRejectedValue(new Error("Offline"));
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  const row = message();
  row.querySelector(".card span")!.textContent = "Watch the full video now! TikTok · Example Channel";
  document.body.append(row);
  previews = initializeTikTokPreviews();
  await Promise.resolve();
  const host = row.querySelector<HTMLElement>(hostSelector)!;
  expect(host.querySelector("strong")?.textContent).toBe("Example Channel");
  expect(host.querySelector("img")?.src).toBe(row.querySelector<HTMLImageElement>(".card img")?.src);
  host.querySelector("button")!.click();
  expect(host.querySelector("iframe")?.src).toBe(PLAYER_PREFIX + short);
});

it("ignores a late response for a recycled row", async () => {
  let resolve!: (value: object) => void;
  const sendMessage = vi.fn()
    .mockReturnValueOnce(new Promise((done) => { resolve = done; }))
    .mockResolvedValueOnce({ id, channel: "New channel", title: "New title" });
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  const row = message();
  document.body.append(row);
  previews = initializeTikTokPreviews();
  row.querySelector("a")!.href = full;
  await vi.waitFor(() => expect(row.querySelector("strong")?.textContent).toBe("New channel"));
  resolve({ id: "9999999999999999999", channel: "Old channel", title: "Old title" });
  await Promise.resolve();
  expect(row.querySelector("strong")?.textContent).toBe("New channel");
  expect(row.querySelector(".betterwapp-tiktok-heading span")?.textContent).toBe("New title");
});

it("keeps the original link and loads a sandboxed player only on a play click", () => {
  const row = message(short + "?tracking=123");
  document.body.append(row);
  const original = row.innerHTML;
  const clicked = vi.fn();
  row.addEventListener("click", clicked);
  previews = initializeTikTokPreviews();
  const host = row.querySelector<HTMLElement>(hostSelector)!;
  const button = host.querySelector("button")!;
  expect(host.querySelector("img")?.src).toBe(row.querySelector<HTMLImageElement>(".card img")?.src);
  expect(row.querySelector("iframe")).toBeNull();
  expect(row.querySelector(".card")?.hasAttribute("data-betterwapp-tiktok-original")).toBe(true);
  button.click();
  button.click();
  expect(clicked).not.toHaveBeenCalled();
  expect(host.querySelectorAll("iframe")).toHaveLength(1);
  const frame = host.querySelector("iframe")!;
  expect(frame.src).toBe(PLAYER_PREFIX + short);
  expect(frame.getAttribute("sandbox")).toBe("allow-same-origin");
  expect(frame.hasAttribute("credentialless")).toBe(true);
  expect(frame.referrerPolicy).toBe("no-referrer");
  expect(row.querySelector("a")?.href).toBe(short + "?tracking=123");
  notify(frame, "ready", "https://example.com");
  expect(button.hidden).toBe(false);
  notify(frame, "ready");
  expect(button.hidden).toBe(true);
  previews.stop();
  expect(row.innerHTML).toBe(original);
});

it("handles dynamically rendered, edited and recycled outgoing messages without restarting the same video", async () => {
  previews = initializeTikTokPreviews();
  const row = message(full);
  row.className = "message-out";
  row.querySelector(".card")!.setAttribute("data-testid", "link-preview");
  document.body.append(row);
  await vi.waitFor(() => expect(row.querySelector(hostSelector)).not.toBeNull());
  row.querySelector("button")!.click();
  const frame = row.querySelector("iframe")!;
  expect(frame.src).toBe(PLAYER_PREFIX + id);
  row.querySelector("[data-testid='msg-container']")!.append(document.createElement("span"));
  await Promise.resolve();
  expect(row.querySelector("iframe")).toBe(frame);
  expect(row.querySelectorAll(hostSelector)).toHaveLength(1);
  row.querySelector("a")!.href = short;
  await vi.waitFor(() => expect(frame.isConnected).toBe(false));
  row.querySelector("button")!.click();
  expect(row.querySelector("iframe")?.src).toBe(PLAYER_PREFIX + short);
  row.querySelector("a")!.href = "https://example.com/";
  await vi.waitFor(() => expect(row.querySelector(hostSelector)).toBeNull());
  expect(row.querySelector(".card")?.hasAttribute("data-betterwapp-tiktok-original")).toBe(false);
});

it("recognizes linked thumbnails and late preview cards without altering plain links or quotes", async () => {
  const row = message();
  row.querySelector(".card")!.remove();
  row.insertAdjacentHTML("afterbegin", `<blockquote><a href="${full}"><img></a></blockquote>`);
  document.body.append(row);
  previews = initializeTikTokPreviews();
  expect(row.querySelector(hostSelector)).toBeNull();
  row.querySelector("[data-testid='msg-container']")!.insertAdjacentHTML("afterbegin",
    `<div data-testid="link-preview"><a href="${short}"><img></a></div>`);
  await vi.waitFor(() => expect(row.querySelectorAll(hostSelector)).toHaveLength(1));
  expect(row.querySelector("blockquote")!.querySelector(hostSelector)).toBeNull();
  row.remove();
  await Promise.resolve();
  expect(row.querySelector(hostSelector)).toBeNull();
});

it("supports retry on error or timeout and ignores events from another frame", () => {
  vi.useFakeTimers();
  const row = message();
  document.body.append(row, message(full));
  previews = initializeTikTokPreviews();
  const button = row.querySelector("button")!;
  button.click();
  document.body.lastElementChild!.querySelector("button")!.click();
  const [frame, other] = document.querySelectorAll("iframe");
  notify(other, "ready");
  expect(button.hidden).toBe(false);
  notify(frame, "error");
  expect(row.querySelector("iframe")).toBeNull();
  expect(button.textContent).toContain("Retry");
  button.click();
  expect(row.querySelector("iframe")).not.toBeNull();
  vi.advanceTimersByTime(20_000);
  expect(row.querySelector("iframe")).toBeNull();
  expect(button.disabled).toBe(false);
  expect(other.isConnected).toBe(true);
});

it("enters and exits fullscreen on the WhatsApp host without replacing the video", () => {
  Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
  const row = message();
  document.body.append(row);
  previews = initializeTikTokPreviews();
  const host = row.querySelector<HTMLElement>(hostSelector)!;
  host.querySelector("button")!.click();
  const frame = host.querySelector("iframe")!;
  const toggle = host.querySelector<HTMLButtonElement>("[aria-label='Enter full screen']")!;
  expect(toggle.hidden).toBe(true);
  notify(frame, "ready");
  expect(toggle.hidden).toBe(false);
  const change = async (value: HTMLElement | null) => {
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value });
    host.dispatchEvent(new Event("fullscreenchange"));
  };
  host.requestFullscreen = vi.fn(() => change(host));
  document.exitFullscreen = vi.fn(() => change(null));
  toggle.click();
  expect(document.fullscreenElement).toBe(host);
  expect(toggle.title).toBe("Exit full screen");
  toggle.click();
  expect(document.fullscreenElement).toBeNull();
  expect(toggle.title).toBe("Enter full screen");
  expect(host.querySelector("iframe")).toBe(frame);
});
