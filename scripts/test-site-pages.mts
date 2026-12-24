// Tests for the website's static pages (site/public/*.html).
//
// Run it:  node scripts/test-site-pages.mts
//   → every line should say PASS.
//
// It reads the HTML as text (no browser) and checks the things that are easy to break
// by accident: link previews, links that go nowhere, files loaded from other websites,
// and the pieces the front page's script (front.js) looks for.

import { existsSync, readFileSync } from 'node:fs';

import QRCode from 'qrcode';

import { addToIphoneCopy } from '../src/lib/addToIphoneCopy.ts';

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
check('front: 3 links into the app (top bar and both button groups)', count(front, /href="\/app"/g), 3);
check('front: 2 "Download for Android" buttons', count(front, /Download for Android/g), 2);
// "latest" always gives the newest release, as long as the file is called den.apk.
const APK = 'https://github.com/taihaole23/den/releases/latest/download/den.apk';
check('front: both Android buttons download den.apk', front.split(`<a class="pill white big android" href="${APK}"`).length - 1, 2);
check('front: no "almost ready" left', /almost ready/i.test(front), false);
check('front: each Android button has its own note', ['apk1', 'apk2'].every((id) => front.includes(`aria-describedby="${id}"`) && front.includes(`id="${id}"`)), true);
check('front: no draft notes left', /draft/i.test(front), false);
check('front: board has 4 roommate rows in the HTML', count(front, /class="mate s-/g), 4);
check('front: rows are m0..m3', ['m0', 'm1', 'm2', 'm3'].every((id) => front.includes(`id="${id}"`)), true);
check('front: 3 pokes', count(front, /class="bubble/g), 3);
check('front: exactly 1 silent poke', count(front, /class="bubble quiet/g), 1);
check('front: 6 status chips', count(front, /<button class="chip /g), 6);
check('front: footer links to /privacy', front.includes('href="/privacy"'), true);
check('front: footer links to /terms', front.includes('href="/terms"'), true);
check('front: footer links to /delete-account', front.includes('href="/delete-account"'), true);

// ─── Front page: the three buttons and the "add to iPhone" popup ───
check('front: 2 "Add to iPhone" buttons', count(front, /<button class="pill white big iphone"[^>]*>[\s\S]*?Add to iPhone\s*<\/button>/g), 2);
check('front: 2 "Open in your browser" buttons, black without JavaScript', count(front, /<a class="pill black big browser" href="\/app">Open in your browser<\/a>/g), 2);
// Blocking (no defer/async/module) and before the styles, so the buttons never swap colour after drawing.
const placeTag = front.indexOf('<script src="/place.js"></script>');
check('front: place.js runs before anything draws', placeTag > 0 && placeTag < front.indexOf('</head>'), true);

// The popup's words live in src/lib/addToIphoneCopy.ts (the app's own popup uses them too).
const popup = front.match(/<dialog[^>]*id="iphoneSteps"[\s\S]*?<\/dialog>/)?.[0] ?? '';
const popupLines = [
  addToIphoneCopy.title,
  addToIphoneCopy.sub,
  ...addToIphoneCopy.steps.flatMap((s) => [s.title, s.line]),
  addToIphoneCopy.done,
];
for (const line of popupLines) check(`popup: says "${line}"`, popup.includes(`>${line}<`), true);
check('popup: 3 steps, 3 pictures', `${count(popup, /class="step[ "]/g)} ${count(popup, /class="scene[ "]/g)}`, '3 3');
check('popup: a line for other iPhone browsers', popup.includes('>Open den.ericzhong.ca in Safari first, then follow these.<'), true);

// The QR for computers and Android: read the drawing back into squares and compare with a fresh one.
const qrPopup = front.match(/<dialog[^>]*id="iphoneQr"[\s\S]*?<\/dialog>/)?.[0] ?? '';
check('QR popup: title', qrPopup.includes('>grab your iPhone.<'), true);
check('QR popup: line', qrPopup.includes('>Point the camera at this. The steps will be waiting on your phone.<'), true);
const fresh = QRCode.create(`${SITE}#iphone`, { errorCorrectionLevel: 'M' }).modules;
const drawn = new Set<string>();
for (const [, x, y, w] of qrPopup.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
  for (let i = 0; i < Number(w); i++) drawn.add(`${Number(x) + i},${y}`);
}
const wanted = new Set<string>();
for (let y = 0; y < fresh.size; y++) for (let x = 0; x < fresh.size; x++) if (fresh.get(y, x)) wanted.add(`${x},${y}`);
check(`QR popup: opens ${SITE}#iphone`, drawn.size === wanted.size && [...wanted].every((m) => drawn.has(m)), true);
check('QR popup: drawn at the right size', qrPopup.includes(`viewBox="0 0 ${fresh.size} ${fresh.size}"`), true);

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
  check(`${name}: leaves the clock strip's colour to iOS`, html.includes('name="apple-mobile-web-app-status-bar-style"'), false);
}
// Link previews for the web app's page: invite links (/join/CODE) and every /app/... link end up there.
// Same card as the front page, so the two can't drift apart.
const metaTag = (html: string, key: string) =>
  html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1] ?? '(missing)';
for (const key of ['description', 'og:type', 'og:site_name', 'og:title', 'og:description', 'og:image',
  'og:image:width', 'og:image:height', 'og:image:alt', 'twitter:card']) {
  check(`template: ${key} matches the front page`, metaTag(template, key), metaTag(front, key));
}
// og:url says "this is the page's real address". One fixed address here could make a shared invite open
// the front page and lose its code.
check('template: no og:url', template.includes('property="og:url"'), false);
check('apple-touch-icon.png exists', existsSync(`${ROOT}/apple-touch-icon.png`), true);
check('template: keeps what Expo fills in', ['%LANG_ISO_CODE%', '%WEB_TITLE%', 'id="root"'].every((t) => template.includes(t)), true);
check('template: has the splash', template.includes('id="splash"'), true);

const css = readFileSync(`${ROOT}/site.css`, 'utf8');
check('site.css: no files from other websites', /url\((["']?)(https?:)?\/\//.test(css), false);

// ─── Play pages (Google Play needs these at a stable address; the app links to /privacy and /terms) ───
const PLAY_PAGES = [
  { file: 'privacy.html', title: 'privacy.' },
  { file: 'delete-account.html', title: 'delete your account.' },
  { file: 'terms.html', title: 'terms.' },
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

// The Android app comes from GitHub, so the page has to say so.
check('privacy.html: has a "GitHub" row',
  existsSync(`${ROOT}/privacy.html`) && readFileSync(`${ROOT}/privacy.html`, 'utf8').includes('<dt>GitHub</dt>'), true);

// Calendars added by pasting a link: den.'s server opens and keeps the link, so the page has to say so.
const privacy = existsSync(`${ROOT}/privacy.html`) ? readFileSync(`${ROOT}/privacy.html`, 'utf8') : '';
check('privacy.html: has a "Calendar links" row', privacy.includes('<dt>Calendar links</dt>'), true);
check("privacy.html: says den.'s server opens the link", /den\.'s server opens it/.test(privacy), true);
check('privacy.html: no longer says calendars are only read on your phone',
  /only reads your calendar on your phone|only the calendars you share leave your phone/.test(privacy), false);

console.log(failed === 0 ? '\nAll checks passed.' : `\n${failed} check(s) FAILED.`);
process.exit(failed === 0 ? 0 : 1);
