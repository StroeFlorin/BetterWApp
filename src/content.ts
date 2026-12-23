import { initializeMessageActions } from "./message-actions";
import { initializeReadReceipts } from "./read-receipts";
import { initializeTikTokPreviews } from "./tiktok-previews";

export type ExtensionFeatures = {
  readReceiptsEnabled: boolean;
  quickEditEnabled: boolean;
  quickReplyEnabled: boolean;
  quickThumbsUpEnabled: boolean;
  tiktokPlayerEnabled: boolean;
};

export function initialize(
  root: HTMLElement = document.body,
  features: ExtensionFeatures = {
    readReceiptsEnabled: true,
    quickEditEnabled: true,
    quickReplyEnabled: true,
    quickThumbsUpEnabled: true,
    tiktokPlayerEnabled: true
  }
): void {
  if (features.readReceiptsEnabled) initializeReadReceipts(root);
  if (features.tiktokPlayerEnabled) initializeTikTokPreviews(root);
  if (features.quickReplyEnabled || features.quickThumbsUpEnabled || features.quickEditEnabled) {
    initializeMessageActions(root, {
      quickEditEnabled: features.quickEditEnabled,
      quickReplyEnabled: features.quickReplyEnabled,
      quickThumbsUpEnabled: features.quickThumbsUpEnabled
    });
  }
}
