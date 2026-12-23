const mocks = vi.hoisted(() => ({
  getExtensionEnabled: vi.fn(),
  getQuickEditEnabled: vi.fn(),
  getQuickReplyEnabled: vi.fn(),
  getQuickThumbsUpEnabled: vi.fn(),
  getReadReceiptsEnabled: vi.fn(),
  getSidebarResizeEnabled: vi.fn(),
  getSidebarWidth: vi.fn(),
  getTikTokPlayerEnabled: vi.fn(),
  initialize: vi.fn(),
  initializeSidebarResizer: vi.fn(),
  setSidebarWidth: vi.fn()
}));

vi.mock("../src/content", () => ({ initialize: mocks.initialize }));
vi.mock("../src/sidebar-resizer", () => ({ initializeSidebarResizer: mocks.initializeSidebarResizer }));
vi.mock("../src/settings", () => ({
  getExtensionEnabled: mocks.getExtensionEnabled,
  getQuickEditEnabled: mocks.getQuickEditEnabled,
  getQuickReplyEnabled: mocks.getQuickReplyEnabled,
  getQuickThumbsUpEnabled: mocks.getQuickThumbsUpEnabled,
  getReadReceiptsEnabled: mocks.getReadReceiptsEnabled,
  getSidebarResizeEnabled: mocks.getSidebarResizeEnabled,
  getSidebarWidth: mocks.getSidebarWidth,
  getTikTokPlayerEnabled: mocks.getTikTokPlayerEnabled,
  setSidebarWidth: mocks.setSidebarWidth
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.getExtensionEnabled.mockResolvedValue(true);
  mocks.getReadReceiptsEnabled.mockResolvedValue(false);
  mocks.getQuickEditEnabled.mockResolvedValue(false);
  mocks.getQuickReplyEnabled.mockResolvedValue(false);
  mocks.getQuickThumbsUpEnabled.mockResolvedValue(false);
  mocks.getSidebarResizeEnabled.mockResolvedValue(true);
  mocks.getSidebarWidth.mockResolvedValue(360);
  mocks.getTikTokPlayerEnabled.mockResolvedValue(false);
  mocks.setSidebarWidth.mockResolvedValue(undefined);
  mocks.initializeSidebarResizer.mockReturnValue({ disconnect: vi.fn() });
});

it("starts quick reply when every other enhancement is disabled", async () => {
  mocks.getQuickReplyEnabled.mockResolvedValue(true);
  mocks.getSidebarResizeEnabled.mockResolvedValue(false);
  await import("../src/content-entry");

  await vi.waitFor(() => expect(mocks.initialize).toHaveBeenCalledOnce());
  expect(mocks.initialize).toHaveBeenCalledWith(document.body, {
    readReceiptsEnabled: false,
    quickEditEnabled: false,
    quickReplyEnabled: true,
    quickThumbsUpEnabled: false,
    tiktokPlayerEnabled: false
  });
  expect(mocks.initializeSidebarResizer).not.toHaveBeenCalled();
});

it("starts quick thumbs-up when every other enhancement is disabled", async () => {
  mocks.getQuickThumbsUpEnabled.mockResolvedValue(true);
  mocks.getSidebarResizeEnabled.mockResolvedValue(false);
  await import("../src/content-entry");

  await vi.waitFor(() => expect(mocks.initialize).toHaveBeenCalledOnce());
  expect(mocks.initialize).toHaveBeenCalledWith(document.body, {
    readReceiptsEnabled: false,
    quickEditEnabled: false,
    quickReplyEnabled: false,
    quickThumbsUpEnabled: true,
    tiktokPlayerEnabled: false
  });
  expect(mocks.initializeSidebarResizer).not.toHaveBeenCalled();
});

it("starts sidebar resizing when every other enhancement is disabled", async () => {
  await import("../src/content-entry");

  await vi.waitFor(() => expect(mocks.initializeSidebarResizer).toHaveBeenCalledOnce());
  expect(mocks.initialize).not.toHaveBeenCalled();
  expect(mocks.initializeSidebarResizer).toHaveBeenCalledWith(document.body, {
    initialWidth: 360,
    saveWidth: mocks.setSidebarWidth
  });
});

it("does not start any feature when the master switch is disabled", async () => {
  mocks.getExtensionEnabled.mockResolvedValue(false);
  mocks.getTikTokPlayerEnabled.mockResolvedValue(true);
  mocks.getQuickEditEnabled.mockResolvedValue(true);
  await import("../src/content-entry");

  await vi.waitFor(() => expect(mocks.getExtensionEnabled).toHaveBeenCalledOnce());
  expect(mocks.initialize).not.toHaveBeenCalled();
  expect(mocks.initializeSidebarResizer).not.toHaveBeenCalled();
});

it("starts quick edit independently", async () => {
  mocks.getQuickEditEnabled.mockResolvedValue(true);
  mocks.getSidebarResizeEnabled.mockResolvedValue(false);
  await import("../src/content-entry");
  await vi.waitFor(() => expect(mocks.initialize).toHaveBeenCalledWith(document.body, {
    readReceiptsEnabled: false,
    quickReplyEnabled: false,
    quickThumbsUpEnabled: false,
    quickEditEnabled: true,
    tiktokPlayerEnabled: false
  }));
});

it("starts the TikTok player independently", async () => {
  mocks.getTikTokPlayerEnabled.mockResolvedValue(true);
  mocks.getSidebarResizeEnabled.mockResolvedValue(false);
  await import("../src/content-entry");
  await vi.waitFor(() => expect(mocks.initialize).toHaveBeenCalledWith(document.body, {
    readReceiptsEnabled: false,
    quickReplyEnabled: false,
    quickThumbsUpEnabled: false,
    quickEditEnabled: false,
    tiktokPlayerEnabled: true
  }));
  expect(mocks.initializeSidebarResizer).not.toHaveBeenCalled();
});
