import { reloadWhatsAppTabs, savedStatus } from "./extension-ui";
import {
  getQuickEditEnabled,
  getQuickReplyEnabled,
  getQuickThumbsUpEnabled,
  getReadReceiptsEnabled,
  getSidebarResizeEnabled,
  getTikTokPlayerEnabled,
  setQuickEditEnabled,
  setQuickReplyEnabled,
  setQuickThumbsUpEnabled,
  setReadReceiptsEnabled,
  setSidebarResizeEnabled,
  setTikTokPlayerEnabled
} from "./settings";

const readReceiptsToggle = document.querySelector<HTMLInputElement>("#read-receipts");
const quickEditToggle = document.querySelector<HTMLInputElement>("#quick-edit");
const quickReplyToggle = document.querySelector<HTMLInputElement>("#quick-reply");
const quickThumbsUpToggle = document.querySelector<HTMLInputElement>("#quick-thumbs-up");
const sidebarResizeToggle = document.querySelector<HTMLInputElement>("#sidebar-resize");
const tiktokPlayerToggle = document.querySelector<HTMLInputElement>("#tiktok-player");
const status = document.querySelector<HTMLParagraphElement>("#status");

async function initialize(): Promise<void> {
  if (
    !readReceiptsToggle
    || !quickEditToggle
    || !quickReplyToggle
    || !quickThumbsUpToggle
    || !sidebarResizeToggle
    || !tiktokPlayerToggle
    || !status
  ) return;

  [
    readReceiptsToggle.checked,
    quickEditToggle.checked,
    quickReplyToggle.checked,
    quickThumbsUpToggle.checked,
    sidebarResizeToggle.checked,
    tiktokPlayerToggle.checked
  ] = await Promise.all([
    getReadReceiptsEnabled(),
    getQuickEditEnabled(),
    getQuickReplyEnabled(),
    getQuickThumbsUpEnabled(),
    getSidebarResizeEnabled(),
    getTikTokPlayerEnabled()
  ]);
  readReceiptsToggle.disabled = false;
  quickEditToggle.disabled = false;
  quickReplyToggle.disabled = false;
  quickThumbsUpToggle.disabled = false;
  sidebarResizeToggle.disabled = false;
  tiktokPlayerToggle.disabled = false;

  const save = async (toggle: HTMLInputElement, persist: (enabled: boolean) => Promise<void>) => {
    toggle.disabled = true;
    status.textContent = "Saving…";
    try {
      await persist(toggle.checked);
    } catch {
      toggle.checked = !toggle.checked;
      status.textContent = "Could not save this setting.";
      toggle.disabled = false;
      return;
    }

    try {
      status.textContent = savedStatus(await reloadWhatsAppTabs());
    } catch {
      status.textContent = "Saved. Reload WhatsApp Web to apply the change.";
    }
    toggle.disabled = false;
  };

  readReceiptsToggle.addEventListener("change", () => void save(readReceiptsToggle, setReadReceiptsEnabled));
  quickEditToggle.addEventListener("change", () => void save(quickEditToggle, setQuickEditEnabled));
  quickReplyToggle.addEventListener("change", () => void save(quickReplyToggle, setQuickReplyEnabled));
  quickThumbsUpToggle.addEventListener("change", () => void save(quickThumbsUpToggle, setQuickThumbsUpEnabled));
  sidebarResizeToggle.addEventListener("change", () => void save(sidebarResizeToggle, setSidebarResizeEnabled));
  tiktokPlayerToggle.addEventListener("change", () => void save(tiktokPlayerToggle, setTikTokPlayerEnabled));
}

void initialize();
