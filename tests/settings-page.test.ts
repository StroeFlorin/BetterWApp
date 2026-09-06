/// <reference types="vite/client" />
import settingsHtml from "../src/settings.html?raw";
const get = vi.fn();
const set = vi.fn();
const query = vi.fn();
const reload = vi.fn();

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  document.body.innerHTML = new DOMParser().parseFromString(settingsHtml, "text/html").body.innerHTML;
  vi.stubGlobal("chrome", {
    storage: { local: { get, set } },
    tabs: { query, reload }
  });
  get.mockResolvedValue({});
  set.mockResolvedValue(undefined);
  query.mockResolvedValue([{ id: 7 }]);
  reload.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it("shows and initializes only the four chat settings", async () => {
  get.mockResolvedValue({ quickReplyEnabled: false });
  await import("../src/settings-page");
  await vi.waitFor(() => expect(document.querySelectorAll("input:disabled")).toHaveLength(0));
  const inputs = [...document.querySelectorAll<HTMLInputElement>("input")];
  expect(inputs.map((input) => [input.id, input.checked])).toEqual([
    ["sidebar-resize", true],
    ["read-receipts", true],
    ["quick-reply", false],
    ["quick-thumbs-up", true]
  ]);
  expect(document.querySelectorAll("section")).toHaveLength(1);
});

it.each([
  ["sidebar-resize", "sidebarResizeEnabled"],
  ["read-receipts", "readReceiptsEnabled"],
  ["quick-reply", "quickReplyEnabled"],
  ["quick-thumbs-up", "quickThumbsUpEnabled"]
])("saves %s and reloads WhatsApp", async (id, key) => {
  await import("../src/settings-page");
  const input = document.querySelector<HTMLInputElement>(`#${id}`)!;
  await vi.waitFor(() => expect(input.disabled).toBe(false));
  input.click();
  await vi.waitFor(() => expect(reload).toHaveBeenCalledWith(7));
  expect(set).toHaveBeenCalledWith({ [key]: false });
  expect(input.disabled).toBe(false);
  expect(document.querySelector("#status")?.textContent).toContain("Saved.");
});
