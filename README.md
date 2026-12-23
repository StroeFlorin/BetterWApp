# BetterWApp

BetterWApp is a browser extension for Safari and Google Chrome that adds simple improvements to WhatsApp Web.

## Features

- Quick 👍 reactions, replies, and editing of sent messages on hover.
- Reader avatars on your group messages.
- Resizable chat sidebar.
- Inline TikTok previews with channel names, captions and high-resolution covers. Click **Play in chat** to watch a public video without signing in.
- Individual feature toggles and a master on/off switch.

The **Inline TikTok player** is on by default. When a preview becomes visible, BetterWApp requests the public post details and cover from TikTok without cookies. It sends only the video ID or short link, with tracking parameters removed. The video loads when you press Play. If a cover is unavailable, the WhatsApp thumbnail stays in place.

## Install

Download this project, then run in its folder (requires Node.js and npm):

```sh
npm install
npm run build
```

- **Chrome:** Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `dist`.
- **Safari (macOS):** Open `BetterWApp/BetterWApp.xcodeproj` in Xcode, run **BetterWApp (macOS)** on **My Mac**, then enable BetterWApp in Safari’s extension settings.

Open or reload [WhatsApp Web](https://web.whatsapp.com/).

## License

[MIT](LICENSE)
