import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";

await mkdir("dist", { recursive: true });

await build({
  entryPoints: {
    content: "src/content-entry.ts",
    "tiktok-player": "src/tiktok-player.ts",
    "tiktok-metadata": "src/tiktok-metadata.ts",
    "receipt-bridge": "src/receipt-bridge.ts",
    popup: "src/popup.ts",
    "settings-page": "src/settings-page.ts"
  },
  outdir: "dist",
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome120",
  minify: false,
  sourcemap: true
});

await Promise.all([
  ...[16, 32, 48, 128].map((size) =>
    copyFile(`assets/icons/icon-${size}.png`, `dist/icon-${size}.png`)
  ),
  copyFile("manifest.json", "dist/manifest.json"),
  copyFile("src/styles.css", "dist/styles.css"),
  copyFile("src/popup.html", "dist/popup.html"),
  copyFile("src/popup.css", "dist/popup.css"),
  copyFile("src/settings.html", "dist/settings.html"),
  copyFile("src/settings-page.css", "dist/settings-page.css")
]);
