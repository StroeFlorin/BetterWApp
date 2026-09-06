import { reloadWhatsAppTabs, savedStatus } from "./extension-ui";
import { getExtensionEnabled, setExtensionEnabled } from "./settings";

const extensionToggle = document.querySelector<HTMLInputElement>("#extension-enabled");
const settingsButton = document.querySelector<HTMLButtonElement>("#open-settings");
const status = document.querySelector<HTMLParagraphElement>("#status");

export { reloadWhatsAppTabs } from "./extension-ui";

export async function openSettingsPage(): Promise<void> {
  await chrome.runtime.openOptionsPage();
}

async function initialize(): Promise<void> {
  if (!extensionToggle || !settingsButton || !status) return;

  extensionToggle.checked = await getExtensionEnabled();
  extensionToggle.disabled = false;

  extensionToggle.addEventListener("change", () => {
    void (async () => {
      extensionToggle.disabled = true;
      status.textContent = "Saving…";
      try {
        await setExtensionEnabled(extensionToggle.checked);
      } catch {
        extensionToggle.checked = !extensionToggle.checked;
        status.textContent = "Could not save this setting.";
        extensionToggle.disabled = false;
        return;
      }

      try {
        status.textContent = savedStatus(await reloadWhatsAppTabs());
      } catch {
        status.textContent = "Saved. Reload WhatsApp Web to apply the change.";
      }
      extensionToggle.disabled = false;
    })();
  });

  settingsButton.addEventListener("click", () => {
    settingsButton.disabled = true;
    void openSettingsPage().catch(() => {
      settingsButton.disabled = false;
      status.textContent = "Could not open settings.";
    });
  });
}

void initialize();
