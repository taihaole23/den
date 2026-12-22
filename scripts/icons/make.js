// den. icon + splash generator
// ===========================
// WHAT IT MAKES (into assets/):
//   icon.png                     1024  full-bleed white square, black "d" + green dot
//   android-icon-background.png   512  plain white (adaptive icon back layer)
//   android-icon-foreground.png  1024  "d." on transparent, shrunk to 2/3 for Android's safe zone
//   android-icon-monochrome.png   432  all-white "d." (Android 13+ themed icons)
//   notification-icon.png          96  all-white "d." on transparent (status bar)
//   favicon.png                    48  small rounded black tile (web)
//   splash-icon.png              1024  black "den." + green dot on transparent
// And into site/public/ (the website; the same picture as icon.png, iPhones round the corners):
//   apple-touch-icon.png          180  the icon on an iPhone's home screen
//   icon-192.png, icon-512.png         the sizes den.webmanifest lists
//   launch/WxH.png                     what an iPhone shows while den. starts, one per screen size
// Plus a check sheet, scripts/icons/preview.png (git-ignored, never copied into assets/).
//
// TOOLS IT NEEDS (not in package.json on purpose; install them just for the run):
//   opentype.js       reads the Figtree font file and gives the letter outlines
//   @resvg/resvg-js   turns the drawn SVG into PNG files
// The font comes from node_modules/@expo-google-fonts/figtree (already a den. dependency).
//
// HOW TO RUN (from the repo root, in a terminal):
//   npm install --no-save opentype.js @resvg/resvg-js
//   node scripts/icons/make.js                  rebuilds assets/ and preview.png
//   node scripts/icons/make.js --preview-only   redraws preview.png only, assets/ untouched
//   node scripts/icons/make.js --launch-links   only prints the launch picture tags; paste them into
//                                               public/index.html AND site/public/index.html
//   node scripts/icons/make.js --splash-svg     only prints the splash drawing for public/index.html
// preview.png row 2 compares MARK_SCALE 1 / 0.93 / 0.86 at real home-screen size (144px circles).
// "--no-save" leaves package.json and package-lock.json alone; the next plain `npm install`
// removes the two tools again.
//
// After changing any icon, the phone only shows it after a new native build.

const fs = require('fs');
const path = require('path');
const opentype = require('opentype.js');
const { Resvg } = require('@resvg/resvg-js');

const ROOT = path.join(__dirname, '..', '..');
const FONT = path.join(ROOT, 'node_modules/@expo-google-fonts/figtree/800ExtraBold/Figtree_800ExtraBold.ttf');
const OUT = path.join(ROOT, 'assets');
const SITE_OUT = path.join(ROOT, 'site', 'public');
const PREVIEW = path.join(__dirname, 'preview.png');

const font = opentype.parse(fs.readFileSync(FONT));

const INK = '#111114';
const GREEN = '#3DBE6A';
const WHITE = '#FFFFFF';

// Launcher icon colours. Swap these two to flip the icon (2026-12-20: changed from white-on-black).
const ICON_BG = WHITE;
const ICON_LETTER = INK;

// How big the "d." is on the icon, as a share of the icon's width (measured from the mockup).
// To make the whole mark smaller everywhere, lower MARK_SCALE (e.g. 0.86 = 14% smaller).
// 1 = mockup size. Tried 0.86 (design chat), compared 1 / 0.93 / 0.86 at real size, kept 1 (2026-12-09).
const MARK_SCALE = 1;
const MARK_W = 0.46 * MARK_SCALE;
const ADAPTIVE = 72 / 108; // launcher shows only the middle 72dp of the 108dp layer

// "d." proportions from the mockup, as fractions of the d's height.
const MARK = { dot: 0.195, gap: 0.075 };
// Notification icon only: wider gap so the dot stays separate at status-bar size.
// Tested at a real 24x24px: 0.075 left one faint pixel between dot and d (nearly merged);
// 0.12 is the smallest gap that leaves two clean empty pixels.
const NOTIF_MARK = { dot: 0.195, gap: 0.12 };

// Lay out text glyph by glyph (kerning + letter spacing in em). Baseline at y=0.
function layout(text, size, spacingEm = 0) {
  const scale = size / font.unitsPerEm;
  const glyphs = font.stringToGlyphs(text);
  let x = 0;
  const parts = [];
  glyphs.forEach((g, i) => {
    parts.push(g.getPath(x, 0, size).toPathData(2));
    x += g.advanceWidth * scale + spacingEm * size;
    if (i < glyphs.length - 1) x += font.getKerningValue(g, glyphs[i + 1]) * scale;
  });
  const bb = font.getPath(text, 0, 0, size).getBoundingBox(); // ink bounds
  return { d: parts.join(' '), penEnd: x, bb };
}

// The "d." mark, `w` wide overall, centred on (cx, cy). Dot sits on the baseline.
function dMark(w, cx, cy, letterFill, dotFill, prop = MARK) {
  const probe = layout('d', 1000);
  const dH = -probe.bb.y1; // baseline to top of the d
  const dot = prop.dot * dH;
  const gap = prop.gap * dH;
  const s = w / (probe.bb.x2 - probe.bb.x1 + gap + dot);
  const left = cx - w / 2 - probe.bb.x1 * s;
  const base = cy + ((probe.bb.y2 - probe.bb.y1) * s) / 2 - probe.bb.y2 * s;
  const r = (dot * s) / 2;
  return (
    `<path transform="translate(${left} ${base}) scale(${s})" d="${probe.d}" fill="${letterFill}"/>` +
    `<circle cx="${left + (probe.bb.x2 + gap) * s + r}" cy="${base - r}" r="${r}" fill="${dotFill}"/>`
  );
}

// "den." wordmark with the same proportions as src/components/onboarding/Wordmark.tsx
// (dot = 1/3 em, letter spacing -0.03 em, 2/30 em gap, dot on the baseline).
function wordmark(w, cx, cy) {
  const size = 1000;
  const t = layout('den', size, -0.03);
  const dot = size / 3;
  const dotLeft = t.penEnd + size * (2 / 30);
  const s = w / (dotLeft + dot - t.bb.x1);
  const left = cx - w / 2 - t.bb.x1 * s;
  const base = cy + ((t.bb.y2 - t.bb.y1) * s) / 2 - t.bb.y2 * s;
  const r = (dot * s) / 2;
  return (
    `<path transform="translate(${left} ${base}) scale(${s})" d="${t.d}" fill="${INK}"/>` +
    `<circle cx="${left + dotLeft * s + r}" cy="${base - r}" r="${r}" fill="${GREEN}"/>`
  );
}

function svg(size, body, bg) {
  const rect = bg ? `<rect width="${size}" height="${size}" ${bg}/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${rect}${body}</svg>`;
}

function render(markup, width) {
  return new Resvg(markup, { fitTo: { mode: 'width', value: width } }).render().asPng();
}

// The website's splash is this drawing pasted into public/index.html, so it needs no font file.
if (process.argv.includes('--splash-svg')) {
  console.log(`<svg width="120" height="48" viewBox="0 0 120 48" aria-hidden="true">${wordmark(110, 60, 24)}</svg>`);
  process.exit(0);
}

// iPhone screens: [width, height, pixels per point, height of the clock area]. iOS only uses a picture
// that fits the phone exactly, so a new iPhone size needs a new line here (then --launch-links).
const IPHONES = [
  [375, 667, 2, 20], // SE
  [375, 812, 3, 47], // X, XS, 11 Pro, 12 mini, 13 mini
  [414, 896, 2, 48], // XR, 11
  [414, 896, 3, 44], // XS Max, 11 Pro Max
  [390, 844, 3, 47], // 12, 13, 14, 16e
  [428, 926, 3, 47], // 12 Pro Max, 13 Pro Max, 14 Plus
  [393, 852, 3, 59], // 14 Pro, 15, 15 Pro, 16
  [430, 932, 3, 59], // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  [402, 874, 3, 62], // 16 Pro, 17, 17 Pro, 18 Pro
  [420, 912, 3, 68], // Air
  [440, 956, 3, 62], // 16 Pro Max, 17 Pro Max, 18 Pro Max
];
const launchName = ([w, h, ratio]) => `launch/${w * ratio}x${h * ratio}.png`;
if (process.argv.includes('--launch-links')) {
  for (const phone of IPHONES) {
    const [w, h, ratio] = phone;
    const media = `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)`;
    console.log(`<link rel="apple-touch-startup-image" media="${media}" href="/${launchName(phone)}">`);
  }
  process.exit(0);
}

// `node scripts/icons/make.js --preview-only` redraws preview.png and leaves assets/ alone.
const PREVIEW_ONLY = process.argv.includes('--preview-only');

function write(name, size, markup, dir = OUT) {
  if (PREVIEW_ONLY) return;
  const file = path.join(dir, name);
  fs.writeFileSync(file, render(markup, size));
  console.log('wrote', path.relative(ROOT, file), size + 'px');
}

const notifSvg = svg(96, dMark(96 * (20 / 24), 48, 48, WHITE, WHITE, NOTIF_MARK));

const iconSvg = svg(1024, dMark(1024 * MARK_W, 512, 512, ICON_LETTER, GREEN), `fill="${ICON_BG}"`);
write('icon.png', 1024, iconSvg);
write('apple-touch-icon.png', 180, iconSvg, SITE_OUT);
write('icon-192.png', 192, iconSvg, SITE_OUT);
write('icon-512.png', 512, iconSvg, SITE_OUT);
fs.mkdirSync(path.join(SITE_OUT, 'launch'), { recursive: true });
for (const phone of IPHONES) {
  const [w, h, ratio, clock] = phone;
  // The page starts below the clock, so its middle (where the splash logo sits) is a little lower
  // than the screen's. Same 110pt logo, same spot: the picture turns into the page without a jump.
  const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#F2F3F5"/>${wordmark(110, w / 2, (h + clock) / 2)}</svg>`;
  write(launchName(phone), w * ratio, picture, SITE_OUT);
}
write('android-icon-background.png', 512, svg(512, '', `fill="${ICON_BG}"`));
write('android-icon-foreground.png', 1024, svg(1024, dMark(1024 * MARK_W * ADAPTIVE, 512, 512, ICON_LETTER, GREEN)));
write('android-icon-monochrome.png', 432, svg(432, dMark(432 * MARK_W * ADAPTIVE, 216, 216, WHITE, WHITE)));
write('notification-icon.png', 96, notifSvg); // ~2dp padding inside 24dp
write('favicon.png', 48, svg(48, dMark(48 * 0.56, 24, 24, WHITE, GREEN), `rx="11" fill="${INK}"`));
write('splash-icon.png', 1024, svg(1024, wordmark(1024 * 0.6, 512, 512))); // stays inside Android 12's crop circle

// Check sheet: rounded / circle / themed icons, notification at 96 and at real 24px
// (shown on a dark grey tile, the way a status bar would), and the splash wordmark.
const notif24 = render(notifSvg, 24).toString('base64');
const notif96 = render(notifSvg, 96).toString('base64');
// Text drawn as shapes (resvg has no fonts loaded), centred on cx with its baseline at y.
function label(text, cx, y, size, fill) {
  const t = layout(text, size);
  return `<path transform="translate(${cx - t.penEnd / 2} ${y})" d="${t.d}" fill="${fill}"/>`;
}

// Row 2: size comparison at real phone pixels. A home-screen icon is 48dp = 144px at 3x;
// the circle mask shows the adaptive layer's middle 72dp, so the mark is 0.46 x scale of the circle.
// 240px slots ~ a 4-column grid on a 1080px-wide phone. Plain coloured circles stand in for other apps.
const ICON = 144;
const SLOT = 240;
const ROW_Y = 300; // top of row 2
const rowCy = ROW_Y + 130;
const slots = [
  { fill: '#4C7FD6' },
  { scale: 1, note: ' · now' },
  { scale: 0.93 },
  { scale: 0.86 },
  { fill: '#E58A4E' },
];
const compareRow = slots
  .map((slot, i) => {
    const cx = SLOT / 2 + i * SLOT;
    if (!slot.scale) return `<circle cx="${cx}" cy="${rowCy}" r="${ICON / 2}" fill="${slot.fill}"/>`;
    const caption = slot.scale.toFixed(2) + (slot.note || '');
    return (
      `<circle cx="${cx}" cy="${rowCy}" r="${ICON / 2}" fill="${ICON_BG}"/>` +
      dMark(ICON * 0.46 * slot.scale, cx, rowCy, ICON_LETTER, GREEN) +
      label(caption, cx, rowCy + ICON / 2 + 44, 30, '#FFFFFF')
    );
  })
  .join('');

const prev = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${ROW_Y + 300}" viewBox="0 0 1200 ${ROW_Y + 300}">
<defs><linearGradient id="wall" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#2B3447"/><stop offset="1" stop-color="#151821"/></linearGradient></defs>
<rect width="1200" height="${ROW_Y}" fill="#F2F3F5"/>
<rect y="${ROW_Y}" width="1200" height="300" fill="url(#wall)"/>${compareRow}
<rect x="40" y="40" width="200" height="200" rx="46" fill="${ICON_BG}" stroke="#D6D8DC"/>${dMark(200 * MARK_W, 140, 140, ICON_LETTER, GREEN)}
<circle cx="380" cy="140" r="100" fill="${ICON_BG}" stroke="#D6D8DC"/>${dMark(200 * MARK_W, 380, 140, ICON_LETTER, GREEN)}
<circle cx="620" cy="140" r="100" fill="#3B4A3F"/>${dMark(200 * MARK_W, 620, 140, '#CFE8D6', '#CFE8D6')}
<rect x="750" y="80" width="120" height="120" rx="20" fill="#2A2C33"/>
<image x="762" y="92" width="96" height="96" href="data:image/png;base64,${notif96}"/>
<rect x="890" y="122" width="36" height="36" rx="8" fill="#2A2C33"/>
<image x="896" y="128" width="24" height="24" href="data:image/png;base64,${notif24}" style="image-rendering:pixelated"/>
<rect x="950" y="40" width="210" height="200" rx="24" fill="#F2F3F5" stroke="#D6D8DC"/>${wordmark(210 * 0.55, 1055, 140)}
</svg>`;
fs.writeFileSync(PREVIEW, render(prev, 1200));
console.log('wrote', path.relative(ROOT, PREVIEW), '(check sheet, not an app asset)');
