export const EXTENSION_ENABLED_KEY = "extensionEnabled";
export const READ_RECEIPTS_ENABLED_KEY = "readReceiptsEnabled";
export const QUICK_EDIT_ENABLED_KEY = "quickEditEnabled";
export const QUICK_REPLY_ENABLED_KEY = "quickReplyEnabled";
export const QUICK_THUMBS_UP_ENABLED_KEY = "quickThumbsUpEnabled";
export const SIDEBAR_RESIZE_ENABLED_KEY = "sidebarResizeEnabled";
export const SIDEBAR_WIDTH_KEY = "sidebarWidth";
export const TIKTOK_PLAYER_ENABLED_KEY = "tiktokPlayerEnabled";

export async function getExtensionEnabled(): Promise<boolean> {
  try {
    const result = await chrome.storage.local.get(EXTENSION_ENABLED_KEY);
    return result[EXTENSION_ENABLED_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setExtensionEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [EXTENSION_ENABLED_KEY]: enabled });
}

export async function getReadReceiptsEnabled(): Promise<boolean> {
  try {
    const result = await chrome.storage.local.get(READ_RECEIPTS_ENABLED_KEY);
    return result[READ_RECEIPTS_ENABLED_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setReadReceiptsEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [READ_RECEIPTS_ENABLED_KEY]: enabled });
}

export async function getQuickReplyEnabled(): Promise<boolean> {
  try {
    const result = await chrome.storage.local.get(QUICK_REPLY_ENABLED_KEY);
    return result[QUICK_REPLY_ENABLED_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setQuickReplyEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [QUICK_REPLY_ENABLED_KEY]: enabled });
}

export async function getQuickThumbsUpEnabled(): Promise<boolean> {
  try {
    const result = await chrome.storage.local.get(QUICK_THUMBS_UP_ENABLED_KEY);
    return result[QUICK_THUMBS_UP_ENABLED_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setQuickThumbsUpEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [QUICK_THUMBS_UP_ENABLED_KEY]: enabled });
}

export async function getSidebarResizeEnabled(): Promise<boolean> {
  try {
    const result = await chrome.storage.local.get(SIDEBAR_RESIZE_ENABLED_KEY);
    return result[SIDEBAR_RESIZE_ENABLED_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setSidebarResizeEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [SIDEBAR_RESIZE_ENABLED_KEY]: enabled });
}

export async function getSidebarWidth(): Promise<number | null> {
  try {
    const result = await chrome.storage.local.get(SIDEBAR_WIDTH_KEY);
    const width = result[SIDEBAR_WIDTH_KEY];
    return typeof width === "number" && Number.isFinite(width) && width > 0 ? Math.round(width) : null;
  } catch {
    return null;
  }
}

export async function setSidebarWidth(width: number): Promise<void> {
  if (!Number.isFinite(width) || width <= 0) throw new RangeError("Sidebar width must be a positive number");
  await chrome.storage.local.set({ [SIDEBAR_WIDTH_KEY]: Math.round(width) });
}

export async function getQuickEditEnabled(): Promise<boolean> {
  try {
    const result = await chrome.storage.local.get(QUICK_EDIT_ENABLED_KEY);
    return result[QUICK_EDIT_ENABLED_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setQuickEditEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [QUICK_EDIT_ENABLED_KEY]: enabled });
}

export async function getTikTokPlayerEnabled(): Promise<boolean> {
  try {
    const result = await chrome.storage.local.get(TIKTOK_PLAYER_ENABLED_KEY);
    return result[TIKTOK_PLAYER_ENABLED_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setTikTokPlayerEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({ [TIKTOK_PLAYER_ENABLED_KEY]: enabled });
}
