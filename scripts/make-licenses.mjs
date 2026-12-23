// Builds the list behind Settings → "Open source": every library that ships inside den.,
// with its licence. (Most licences ask for exactly that: keep our notice with the app.)
//
// How to run (after adding, removing or updating a library):
//   1. npx expo export -p android -p web --source-maps --no-bytecode --output-dir <some temp folder>
//   2. node scripts/make-licenses.mjs <that folder>
// It rewrites src/lib/licensesList.ts. Don't edit that file by hand.
//
// How it knows what ships: a source map lists every file that went into the app, so we read the
// package names out of those. Plus everything package.json asks for, because some libraries are
// mostly Android code and barely show up in the JavaScript.
// Not covered: libraries that Android libraries pull in themselves (Gradle dependencies).

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'src/lib/licensesList.ts');
const exported = process.argv[2];
if (!exported || !existsSync(exported)) {
  console.error('Usage: node scripts/make-licenses.mjs <export folder made with --source-maps>');
  process.exit(1);
}

const TYPES_ONLY = /^@types\//; // help the editor, never ship

// ─── 1. Which package folders ship ───
const folders = new Set();
const maps = readdirSync(resolve(exported), { recursive: true }).filter((f) => String(f).endsWith('.map'));
if (maps.length === 0) {
  console.error('No .map files in that folder. Export again with --source-maps.');
  process.exit(1);
}
for (const file of maps) {
  const map = JSON.parse(readFileSync(join(resolve(exported), String(file)), 'utf8'));
  // Expo's maps come in sections, one small map per file; a plain map has the list at the top.
  const sources = map.sections ? map.sections.flatMap((s) => s.map.sources ?? []) : (map.sources ?? []);
  for (const source of sources) {
    const path = String(source).replace(/\\/g, '/');
    // The LAST node_modules wins: a/node_modules/b/index.js belongs to b.
    const at = path.lastIndexOf('node_modules/');
    if (at < 0) continue;
    const parts = path.slice(at + 'node_modules/'.length).split('/');
    const name = parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
    const start = path.indexOf('node_modules/');
    folders.add(path.slice(start, at) + 'node_modules/' + name);
  }
}
const wanted = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).dependencies;
// Libraries use other libraries, so there must be more than package.json's own list.
if (folders.size <= Object.keys(wanted).length) {
  console.error(`Only found ${folders.size} packages in the source maps. That can't be right: has their format changed?`);
  process.exit(1);
}
for (const name of Object.keys(wanted)) folders.add(`node_modules/${name}`);

// ─── 2. Their name, version and licence ───
const texts = []; // each different licence text once: many packages share the same one
const list = new Map();
const missing = [];
for (const folder of folders) {
  const dir = join(ROOT, folder);
  if (!existsSync(join(dir, 'package.json'))) continue;
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  if (!pkg.name || TYPES_ONLY.test(pkg.name)) continue;
  const key = `${pkg.name}@${pkg.version}`;
  if (list.has(key)) continue;

  const files = readdirSync(dir)
    .filter((f) => /^(licen[sc]e|copying|notice)/i.test(f) && statSync(join(dir, f)).isFile())
    .sort();
  let text = files.map((f) => readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').trim()).join('\n\n');
  const licence = typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? pkg.licenses?.[0]?.type ?? 'See text');
  if (!text) {
    // No file in the package: say whose it is and where to find it.
    const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
    const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
    text = [`${licence} licence.`, author && `By ${author.replace(/\s*<[^>]*>/, '')}.`, repo].filter(Boolean).join('\n');
    missing.push(`${key} (${licence})`);
  }
  let index = texts.indexOf(text);
  if (index < 0) index = texts.push(text) - 1;
  list.set(key, { name: pkg.name, version: pkg.version, licence, text: index });
}

const sorted = [...list.values()].sort((a, b) => a.name.replace('@', '').localeCompare(b.name.replace('@', ''), 'en') || a.version.localeCompare(b.version));
writeFileSync(
  OUT,
  `// Made by scripts/make-licenses.mjs. Don't edit by hand: run that again instead.
// Every library that ships inside den. \`text\` is a position in licenceTexts (shared ones are stored once).

export type Library = { name: string; version: string; licence: string; text: number };

export const libraries: Library[] = [
${sorted.map((l) => `  ${JSON.stringify(l)},`).join('\n')}
];

export const licenceTexts: string[] = [
${texts.map((t) => `  ${JSON.stringify(t)},`).join('\n')}
];
`
);

const kinds = {};
for (const l of sorted) kinds[l.licence] = (kinds[l.licence] ?? 0) + 1;
console.log(`${sorted.length} libraries, ${texts.length} different licence texts → src/lib/licensesList.ts`);
console.log(kinds);
console.log(`No licence file in the package (${missing.length}):\n  ${missing.join('\n  ')}`);
