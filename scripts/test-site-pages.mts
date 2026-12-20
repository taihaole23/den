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
const CONTACT = 'support@den.ericzhong.ca';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)})`}`);
}

const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

// Pages the footer already links to but that aren't written yet (front-page plan, Task 3).
// Task 3 empties this list, so from then on a missing page is a FAIL.
const PLANNED = ['/privacy', '/delete-account'].filter((p) => !existsSync(`${ROOT}${p}.html`));
for (const p of PLANNED) console.log(`TODO: ${p} is linked but not written yet`);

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
  const broken = paths.filter((p) => !p.startsWith('/app') && !PLANNED.includes(p) && !existsSync(fileFor(p)));
  check(`${name}: no broken links (${paths.length} checked)`, broken.join(' '), '');

  // Only the shared support address, never a personal one.
  const mails = [...html.matchAll(/mailto:([^"?]+)/g)].map((m) => m[1]).filter((m) => m !== CONTACT);
  check(`${name}: only ${CONTACT} as an email`, mails.join(' '), '');

  return html;
}

// ─── Front page ───
const front = checkPage('index.html');
check('front: at least 2 "Open den." links to /app', count(front, /href="\/app"/g) >= 2, true);
check('front: says "Android app coming soon"', front.includes('Android app coming soon'), true);
check('front: no draft notes left', /draft/i.test(front), false);
check('front: board has 4 roommate rows in the HTML', count(front, /class="mate s-/g), 4);
check('front: rows are m0..m3', ['m0', 'm1', 'm2', 'm3'].every((id) => front.includes(`id="${id}"`)), true);
check('front: 3 pokes', count(front, /class="bubble/g), 3);
check('front: exactly 1 silent poke', count(front, /class="bubble quiet/g), 1);
check('front: 6 status chips', count(front, /<button class="chip /g), 6);
check('front: footer links to /privacy', front.includes('href="/privacy"'), true);
check('front: footer links to /delete-account', front.includes('href="/delete-account"'), true);

const css = readFileSync(`${ROOT}/site.css`, 'utf8');
check('site.css: no files from other websites', /url\((["']?)(https?:)?\/\//.test(css), false);

// ─── Play pages (Task 3; checked once they exist) ───
for (const page of ['privacy.html', 'delete-account.html']) {
  if (existsSync(`${ROOT}/${page}`)) checkPage(page);
}

console.log(failed === 0 ? '\nAll checks passed.' : `\n${failed} check(s) FAILED.`);
process.exit(failed === 0 ? 0 : 1);
