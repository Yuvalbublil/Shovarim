// Renders public/favicon.svg into the PNG icons the PWA manifest and iOS need.
// Usage: npm run icons   (uses the Playwright/Chromium available in the dev environment)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// CommonJS require so a globally installed Playwright is found too.
const { chromium } = createRequire(import.meta.url)('playwright');

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
// Full-bleed variant (no rounded corners): iOS and maskable icons are cropped by the OS.
const square = svg.replace('rx="112"', 'rx="0"');
// Maskable icons must keep their content inside the central 80% "safe zone".
const maskable = square.replace('<g transform="rotate(-10 256 256)">', '<g transform="translate(51.2 51.2) scale(0.8) rotate(-10 256 256)">');

const targets = [
  { file: 'pwa-192.png', size: 192, svg },
  { file: 'pwa-512.png', size: 512, svg },
  { file: 'pwa-maskable-512.png', size: 512, svg: maskable },
  { file: 'apple-touch-icon.png', size: 180, svg: square },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${t.size}px;height:${t.size}px}</style>${t.svg}`);
  await page.screenshot({ path: new URL(`../public/${t.file}`, import.meta.url).pathname, omitBackground: true });
  console.log('wrote public/' + t.file);
}
await browser.close();
