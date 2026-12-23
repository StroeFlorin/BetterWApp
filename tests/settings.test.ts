import {
  getQuickEditEnabled,
  setQuickEditEnabled,
  getExtensionEnabled,
  getQuickReplyEnabled,
  getQuickThumbsUpEnabled,
  getReadReceiptsEnabled,
  getSidebarResizeEnabled,
  getSidebarWidth,
  getTikTokPlayerEnabled,
  setExtensionEnabled,
  setQuickReplyEnabled,
  setQuickThumbsUpEnabled,
  setReadReceiptsEnabled,
  setSidebarResizeEnabled,
  setSidebarWidth,
  setTikTokPlayerEnabled
} from "../src/settings";

const get = vi.fn();
const set = vi.fn();

Object.defineProperty(globalThis, "chrome", {
  configurable: true,
  value: { storage: { local: { get, set } } }
});

describe("extension setting", () => {
  it("defaults to enabled when no preference has been saved", async () => {
    get.mockResolvedValue({});
    await expect(getExtensionEnabled()).resolves.toBe(true);
  });

  it("reads a disabled preference", async () => {
    get.mockResolvedValue({ extensionEnabled: false });
    await expect(getExtensionEnabled()).resolves.toBe(false);
  });

  it("persists changes", async () => {
    set.mockResolvedValue(undefined);
    await setExtensionEnabled(false);
    expect(set).toHaveBeenCalledWith({ extensionEnabled: false });
  });
});

describe("group read receipt setting", () => {
  it("defaults to enabled when no preference has been saved", async () => {
    get.mockResolvedValue({});
    await expect(getReadReceiptsEnabled()).resolves.toBe(true);
  });

  it("reads a disabled preference", async () => {
    get.mockResolvedValue({ readReceiptsEnabled: false });
    await expect(getReadReceiptsEnabled()).resolves.toBe(false);
  });

  it("persists changes", async () => {
    set.mockResolvedValue(undefined);
    await setReadReceiptsEnabled(false);
    expect(set).toHaveBeenCalledWith({ readReceiptsEnabled: false });
  });
});

describe("quick reply setting", () => {
  it("defaults to enabled when no preference has been saved", async () => {
    get.mockResolvedValue({});
    await expect(getQuickReplyEnabled()).resolves.toBe(true);
  });

  it("reads a disabled preference", async () => {
    get.mockResolvedValue({ quickReplyEnabled: false });
    await expect(getQuickReplyEnabled()).resolves.toBe(false);
  });

  it("persists changes", async () => {
    set.mockResolvedValue(undefined);
    await setQuickReplyEnabled(false);
    expect(set).toHaveBeenCalledWith({ quickReplyEnabled: false });
  });
});

describe("quick thumbs-up setting", () => {
  it("defaults to enabled when no preference has been saved", async () => {
    get.mockResolvedValue({});
    await expect(getQuickThumbsUpEnabled()).resolves.toBe(true);
  });

  it("reads a disabled preference", async () => {
    get.mockResolvedValue({ quickThumbsUpEnabled: false });
    await expect(getQuickThumbsUpEnabled()).resolves.toBe(false);
  });

  it("persists changes", async () => {
    set.mockResolvedValue(undefined);
    await setQuickThumbsUpEnabled(false);
    expect(set).toHaveBeenCalledWith({ quickThumbsUpEnabled: false });
  });
});

describe("sidebar resize setting", () => {
  it("defaults to enabled when no preference has been saved", async () => {
    get.mockResolvedValue({});
    await expect(getSidebarResizeEnabled()).resolves.toBe(true);
  });

  it("reads a disabled preference", async () => {
    get.mockResolvedValue({ sidebarResizeEnabled: false });
    await expect(getSidebarResizeEnabled()).resolves.toBe(false);
  });

  it("persists changes", async () => {
    set.mockResolvedValue(undefined);
    await setSidebarResizeEnabled(false);
    expect(set).toHaveBeenCalledWith({ sidebarResizeEnabled: false });
  });
});

describe("TikTok player setting", () => {
  it("defaults to enabled and honors a saved disabled preference", async () => {
    get.mockResolvedValue({});
    await expect(getTikTokPlayerEnabled()).resolves.toBe(true);
    get.mockResolvedValue({ tiktokPlayerEnabled: false });
    await expect(getTikTokPlayerEnabled()).resolves.toBe(false);
  });

  it("persists the setting independently", async () => {
    await setTikTokPlayerEnabled(false);
    expect(set).toHaveBeenCalledWith({ tiktokPlayerEnabled: false });
  });
});

describe("sidebar width setting", () => {
  it("returns a rounded saved width", async () => {
    get.mockResolvedValue({ sidebarWidth: 412.6 });
    await expect(getSidebarWidth()).resolves.toBe(413);
  });

  it.each([undefined, null, "412", 0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects an invalid saved width: %s",
    async (sidebarWidth) => {
      get.mockResolvedValue({ sidebarWidth });
      await expect(getSidebarWidth()).resolves.toBeNull();
    }
  );

  it("returns null when storage cannot be read", async () => {
    get.mockRejectedValue(new Error("storage unavailable"));
    await expect(getSidebarWidth()).resolves.toBeNull();
  });

  it("persists a rounded width", async () => {
    set.mockResolvedValue(undefined);
    await setSidebarWidth(412.6);
    expect(set).toHaveBeenCalledWith({ sidebarWidth: 413 });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("does not persist an invalid width: %s", async (width) => {
    await expect(setSidebarWidth(width)).rejects.toThrow(RangeError);
    expect(set).not.toHaveBeenCalled();
  });
});

describe("quick edit setting", () => {
  it("defaults to enabled and reads a saved disabled preference", async () => {
    get.mockResolvedValue({});
    await expect(getQuickEditEnabled()).resolves.toBe(true);
    get.mockResolvedValue({ quickEditEnabled: false });
    await expect(getQuickEditEnabled()).resolves.toBe(false);
  });

  it("defaults to enabled when storage is unavailable", async () => {
    get.mockRejectedValue(new Error("Storage unavailable"));
    await expect(getQuickEditEnabled()).resolves.toBe(true);
  });

  it("persists changes and propagates save failures", async () => {
    set.mockResolvedValue(undefined);
    await setQuickEditEnabled(false);
    expect(set).toHaveBeenCalledWith({ quickEditEnabled: false });
    set.mockRejectedValue(new Error("Storage unavailable"));
    await expect(setQuickEditEnabled(true)).rejects.toThrow("Storage unavailable");
  });
});
