// Tests for the website's static pages (site/public/*.html).
//
// Run it:  node scripts/test-site-pages.mts
//   → every line should say PASS.
//
// It reads the HTML as text (no browser) and checks the things that are easy to break
// by accident: link previews, links that go nowhere, files loaded from other websites,
// and the pieces the front page's script (front.js) looks for.

import { existsSync, readFileSync } from 'node:fs';

const ROOT = 'site/public';
const SITE = 'https://den.ericzhong.ca/';
const CONTACT = 'support@ericzhong.ca';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)})`}`);
}

const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

// "/privacy" → site/public/privacy.html, "/" → index.html, "/site.css" → site.css.
function fileFor(path: string): string {
  const clean = path.split(/[?#]/)[0];
  if (clean === '/') return `${ROOT}/index.html`;
  if (existsSync(ROOT + clean) && !clean.endsWith('/')) return ROOT + clean;
  return `${ROOT}${clean}.html`;
}

function checkPage(name: string) {
  const html = readFileSync(`${ROOT}/${name}`, 'utf8');

  // Link previews (Discord, iMessage...) and search results.
  check(`${name}: has a <title>`, /<title>[^<]+<\/title>/.test(html), true);
  check(`${name}: has a description`, html.includes('<meta name="description"'), true);
  check(`${name}: has og:title`, html.includes('property="og:title"'), true);
  const ogImage = html.match(/property="og:image" content="([^"]+)"/)?.[1] ?? '';
  check(`${name}: og:image is an absolute den. address`, ogImage.startsWith(SITE), true);

  // Nothing loaded from another website: every src= and every stylesheet / icon / preload is ours.
  const srcs = [...html.matchAll(/\ssrc="([^"]+)"/g)].map((m) => m[1]);
  const loaded = [...html.matchAll(/<link\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => /rel="(stylesheet|icon|preload|modulepreload|preconnect)"/.test(tag))
    .map((tag) => tag.match(/href="([^"]+)"/)?.[1] ?? '');
  const outside = [...srcs, ...loaded].filter((u) => /^(https?:)?\/\//.test(u));
  check(`${name}: loads nothing from other websites`, outside.join(' '), '');

  // Every "/..." link and file points at something that exists (or at the web app).
  const paths = [...html.matchAll(/\s(?:href|src)="(\/[^"]*)"/g)].map((m) => m[1]);
  const broken = paths.filter((p) => !p.startsWith('/app') && !existsSync(fileFor(p)));
  check(`${name}: no broken links (${paths.length} checked)`, broken.join(' '), '');

  // Only the shared support address, never a personal one.
  const mails = [...html.matchAll(/mailto:([^"?]+)/g)].map((m) => m[1]).filter((m) => m !== CONTACT);
  check(`${name}: only ${CONTACT} as an email`, mails.join(' '), '');

  return html;
}

// ─── Front page ───
const front = checkPage('index.html');
check('front: at least 2 "Open den." links to /app', count(front, /href="\/app"/g) >= 2, true);
check('front: 2 "Download for Android" buttons', count(front, /Download for Android/g), 2);
check('front: each Android button has its own note', ['soon1', 'soon2'].every((id) => front.includes(`aria-describedby="${id}"`) && front.includes(`id="${id}"`)), true);
check('front: no draft notes left', /draft/i.test(front), false);
check('front: board has 4 roommate rows in the HTML', count(front, /class="mate s-/g), 4);
check('front: rows are m0..m3', ['m0', 'm1', 'm2', 'm3'].every((id) => front.includes(`id="${id}"`)), true);
check('front: 3 pokes', count(front, /class="bubble/g), 3);
check('front: exactly 1 silent poke', count(front, /class="bubble quiet/g), 1);
check('front: 6 status chips', count(front, /<button class="chip /g), 6);
check('front: footer links to /privacy', front.includes('href="/privacy"'), true);
check('front: footer links to /delete-account', front.includes('href="/delete-account"'), true);

// ─── den. on the iPhone home screen ───
// iOS reads these when someone taps Add to Home Screen, on the front page or inside the app.
const MANIFEST = `${ROOT}/den.webmanifest`;
check('manifest: exists', existsSync(MANIFEST), true);
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
for (const [key, want] of Object.entries({
  name: 'den.',
  short_name: 'den.',
  id: '/app',
  start_url: '/app',
  scope: '/',
  display: 'standalone',
  background_color: '#F2F3F5',
  theme_color: '#F2F3F5',
})) {
  check(`manifest: ${key}`, manifest[key], want);
}
const icons: { src: string; sizes: string }[] = manifest.icons ?? [];
check('manifest: 192 and 512 icons', icons.map((i) => i.sizes).join(' '), '192x192 512x512');
check('manifest: both icon files exist', icons.length === 2 && icons.every((i) => existsSync(ROOT + i.src)), true);

const TEMPLATE = 'public/index.html'; // the web app's own page; Expo fills in the rest when it builds
const template = existsSync(TEMPLATE) ? readFileSync(TEMPLATE, 'utf8') : '';
for (const [name, html] of [[TEMPLATE, template], [`${ROOT}/index.html`, front]]) {
  check(`${name}: links the manifest`, html.includes('rel="manifest" href="/den.webmanifest"'), true);
  check(`${name}: links the iPhone icon`, html.includes('rel="apple-touch-icon" href="/apple-touch-icon.png"'), true);
  check(`${name}: iPhone icon is called den.`, html.includes('name="apple-mobile-web-app-title" content="den."'), true);
}
check('apple-touch-icon.png exists', existsSync(`${ROOT}/apple-touch-icon.png`), true);
check('template: keeps what Expo fills in', ['%LANG_ISO_CODE%', '%WEB_TITLE%', 'id="root"'].every((t) => template.includes(t)), true);
// iOS colours the strip behind the clock from this: fixed, full width, over 10px tall, solid.
const clockTint = template.match(/#clock-tint \{([^}]*)\}/)?.[1] ?? '';
check('template: clock strip colour is there to copy', template.includes('<div id="clock-tint"') &&
  ['position: fixed', 'top: 0', 'left: 0', 'right: 0', 'height: 12px', 'background: #F2F3F5'].every((rule) => clockTint.includes(rule)), true);
check('template: has the splash', template.includes('id="splash"'), true);

// While den. starts from the home screen, iOS shows a picture that exactly fits that iPhone, or its
// own colour if there isn't one (black in dark mode). iOS reads the list from whichever page was
// added, so both pages carry the same one.
const launchLinks = (html: string) => [...html.matchAll(/<link rel="apple-touch-startup-image" media="([^"]+)" href="([^"]+)"/g)]
  .map(([, media, href]) => ({ media, href }));
const launch = launchLinks(template);
check('launch pictures: there are some', launch.length > 0, true);
check('launch pictures: front page has the same list', JSON.stringify(launchLinks(front)), JSON.stringify(launch));
for (const { media, href } of launch) {
  const [w, h, ratio] = ['device-width: ', 'device-height: ', 'pixel-ratio: '].map((k) => Number(media.split(k)[1]?.match(/^\d+/)?.[0]));
  const png = existsSync(ROOT + href) ? readFileSync(ROOT + href) : null; // a PNG's size is at bytes 16-23
  check(`launch picture ${href}: is ${w}x${h} at ${ratio}x`, png && `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, `${w * ratio}x${h * ratio}`);
}
for (const [name, html] of [[TEMPLATE, template], [`${ROOT}/index.html`, front]]) {
  check(`${name}: always light, even in dark mode`, html.includes('name="color-scheme" content="light"'), true);
}

const css = readFileSync(`${ROOT}/site.css`, 'utf8');
check('site.css: no files from other websites', /url\((["']?)(https?:)?\/\//.test(css), false);

// ─── Play pages (Google Play needs both at a stable address) ───
const PLAY_PAGES = [
  { file: 'privacy.html', title: 'privacy.' },
  { file: 'delete-account.html', title: 'delete your account.' },
];
for (const { file, title } of PLAY_PAGES) {
  const exists = existsSync(`${ROOT}/${file}`);
  check(`${file}: exists`, exists, true);
  if (!exists) continue;
  const html = checkPage(file);
  check(`${file}: big title is "${title}"`, html.includes(`<h1>${title}</h1>`), true);
  check(`${file}: shows ${CONTACT}`, html.includes(`mailto:${CONTACT}`), true);
  check(`${file}: links back to the front page`, html.includes('href="/"'), true);
  check(`${file}: uses site.css`, html.includes('href="/site.css"'), true);
}
check('privacy.html: links to /delete-account',
  existsSync(`${ROOT}/privacy.html`) && readFileSync(`${ROOT}/privacy.html`, 'utf8').includes('href="/delete-account"'), true);
check('privacy.html: has a "last updated" date',
  existsSync(`${ROOT}/privacy.html`) && /last updated/i.test(readFileSync(`${ROOT}/privacy.html`, 'utf8')), true);

console.log(failed === 0 ? '\nAll checks passed.' : `\n${failed} check(s) FAILED.`);
process.exit(failed === 0 ? 0 : 1);
