export {};

const query = vi.fn();
const reload = vi.fn();
const openOptionsPage = vi.fn();

Object.defineProperty(globalThis, "chrome", {
  configurable: true,
  value: { tabs: { query, reload }, runtime: { openOptionsPage } }
});

const { openSettingsPage, reloadWhatsAppTabs } = await import("../src/popup");

describe("settings popup", () => {
  it("reloads every open WhatsApp Web tab", async () => {
    query.mockResolvedValue([{ id: 12 }, { id: 34 }, {}]);
    reload.mockResolvedValue(undefined);

    await expect(reloadWhatsAppTabs()).resolves.toBe(2);
    expect(query).toHaveBeenCalledWith({ url: "https://web.whatsapp.com/*" });
    expect(reload).toHaveBeenCalledWith(12);
    expect(reload).toHaveBeenCalledWith(34);
  });

  it("opens the dedicated settings page", async () => {
    openOptionsPage.mockResolvedValue(undefined);

    await openSettingsPage();

    expect(openOptionsPage).toHaveBeenCalledOnce();
  });
});
