export async function reloadWhatsAppTabs(): Promise<number> {
  const tabs = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });
  const tabIds = tabs.flatMap((tab) => typeof tab.id === "number" ? [tab.id] : []);
  await Promise.all(tabIds.map((tabId) => chrome.tabs.reload(tabId)));
  return tabIds.length;
}

export function savedStatus(reloadedTabs: number): string {
  if (reloadedTabs === 1) return "Saved. Reloaded the open WhatsApp Web tab.";
  if (reloadedTabs > 1) return `Saved. Reloaded ${reloadedTabs} WhatsApp Web tabs.`;
  return "Saved. It will apply when you open WhatsApp Web.";
}
