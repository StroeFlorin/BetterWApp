import { initialize } from "./content";
import { initializeSidebarResizer } from "./sidebar-resizer";
import {
  getExtensionEnabled,
  getQuickEditEnabled,
  getQuickReplyEnabled,
  getQuickThumbsUpEnabled,
  getReadReceiptsEnabled,
  getSidebarResizeEnabled,
  getSidebarWidth,
  getTikTokPlayerEnabled,
  setSidebarWidth
} from "./settings";

async function start(): Promise<void> {
  const [
    extensionEnabled,
    readReceiptsEnabled,
    quickEditEnabled,
    quickReplyEnabled,
    quickThumbsUpEnabled,
    sidebarResizeEnabled,
    sidebarWidth,
    tiktokPlayerEnabled
  ] = await Promise.all([
    getExtensionEnabled(),
    getReadReceiptsEnabled(),
    getQuickEditEnabled(),
    getQuickReplyEnabled(),
    getQuickThumbsUpEnabled(),
    getSidebarResizeEnabled(),
    getSidebarWidth(),
    getTikTokPlayerEnabled()
  ]);
  if (!extensionEnabled) return;

  const features = {
    readReceiptsEnabled,
    quickEditEnabled,
    quickReplyEnabled,
    quickThumbsUpEnabled,
    tiktokPlayerEnabled
  };
  const initializeEnabledFeatures = (root: HTMLElement): void => {
    if (Object.values(features).some(Boolean)) {
      initialize(root, features);
    }
    if (sidebarResizeEnabled) {
      initializeSidebarResizer(root, { initialWidth: sidebarWidth, saveWidth: setSidebarWidth });
    }
  };

  if (document.body) initializeEnabledFeatures(document.body);
  else document.addEventListener("DOMContentLoaded", () => initializeEnabledFeatures(document.body), { once: true });
}

void start();
