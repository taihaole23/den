// Link-preview image maker
// ========================
// Turns site/og/og-image.html into site/public/og.png (1200x630), the picture Discord,
// iMessage etc. show when someone pastes https://den.ericzhong.ca.
//
// TOOLS IT NEEDS (not in package.json on purpose; install just for the run):
//   playwright-core   drives a real browser to take the screenshot
// It uses Microsoft Edge (already on Windows), so no browser download.
//
// HOW TO RUN (from the repo root):
//   npm install --no-save playwright-core
//   node scripts/make-og-image.mjs
// The next plain `npm install` removes playwright-core again.

import { chromium } from 'playwright-core';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = pathToFileURL(path.join(root, 'site/og/og-image.html')).href;
const output = path.join(root, 'site/public/og.png');

const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(source, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready); // wait for Figtree, or the PNG gets a fallback font
  await page.screenshot({ path: output, type: 'png' });
  console.log('Wrote', path.relative(root, output));
} finally {
  await browser.close();
}
