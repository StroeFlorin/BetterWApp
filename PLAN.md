# BetterWApp Implementation Plan

## Purpose

BetterWApp adds these features to WhatsApp Web.

- Resizable chat sidebar with a saved local width.
- Group read receipts with reader avatars and read times.
- Quick reply using WhatsApp's native quoted-message action.
- Quick thumbs-up using WhatsApp's native reaction picker.
- Quick editing of sent messages.
- Inline playback for public TikTok videos, with channel names, captions and covers.

WhatsApp retains control of link navigation and other link previews.

## Implementation

- Use TypeScript, Manifest V3, and esbuild.
- Run chat features on WhatsApp Web and the TikTok player script only in BetterWApp's embedded player.
- Load preview details without cookies when visible and request video playback only on a user click.
- Keep the master enable switch in the extension popup and individual feature toggles in Settings.
- Store feature and sidebar width preferences locally.
- Use the in-page bridge for group read receipts and the current user's reaction state.
- Keep reader data in memory, querying only visible outgoing group messages.
- Build shared runtime files into `dist` for Chrome and the Safari extension targets.

## Project Structure

- `manifest.json` declares storage, WhatsApp and TikTok access, the preview worker and content scripts.
- `src/content-entry.ts`: load preferences and start enabled features.
- `src/content.ts` initializes message actions, group read receipts and TikTok previews.
- `src/tiktok-*.ts` handles link validation, public post details, thumbnail replacement and playback.
- `src/sidebar-resizer.ts`: sidebar divider, keyboard controls, and width persistence.
- `src/message-actions.ts`: native quick reply and thumbs-up shortcuts.
- `src/read-receipts.ts`: reader avatars, read-time list, and visible-message updates.
- `src/receipt-bridge.ts`: access WhatsApp's local message and contact models.
- `src/receipt-protocol.ts`, `src/reaction-protocol.ts`: validated bridge messages.
- `src/settings.ts`: local preferences.
- `src/popup.*`, `src/settings*`, `src/extension-ui.ts`: extension controls and tab reloads.
- `src/styles.css`: sidebar divider styling.
- `tests/`: feature behavior, settings, startup, and native preview preservation.

## Acceptance Criteria

- Each chat enhancement can be enabled independently.
- The master switch disables all enhancements after the tab reloads.
- Other link previews and the original TikTok links retain their markup and click behavior.
- Quick reply never types or sends a response; quick thumbs-up uses the native picker.
- Sidebar width persists across reloads and supports keyboard adjustment.
- Group receipts refresh only for visible messages and pause while the tab is hidden.
- The build contains only chat enhancement resources, with matching Safari resource references.
- `npm test`, `npm run check`, and `npm run build` succeed.
