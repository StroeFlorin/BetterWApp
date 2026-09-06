import { initialize } from "./content";
import { initializeSidebarResizer } from "./sidebar-resizer";
import {
  getExtensionEnabled,
  getQuickReplyEnabled,
  getQuickThumbsUpEnabled,
  getReadReceiptsEnabled,
  getSidebarResizeEnabled,
  getSidebarWidth,
  setSidebarWidth
} from "./settings";

async function start(): Promise<void> {
  const [
    extensionEnabled,
    readReceiptsEnabled,
    quickReplyEnabled,
    quickThumbsUpEnabled,
    sidebarResizeEnabled,
    sidebarWidth
  ] = await Promise.all([
    getExtensionEnabled(),
    getReadReceiptsEnabled(),
    getQuickReplyEnabled(),
    getQuickThumbsUpEnabled(),
    getSidebarResizeEnabled(),
    getSidebarWidth()
  ]);
  if (!extensionEnabled) return;

  const features = {
    readReceiptsEnabled,
    quickReplyEnabled,
    quickThumbsUpEnabled
  };
  const initializeEnabledFeatures = (root: HTMLElement): void => {
    if (
      readReceiptsEnabled
      || quickReplyEnabled
      || quickThumbsUpEnabled
    ) {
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
