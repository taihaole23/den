// Builds den.'s website into site/public/app (the web app, living under /app).
//
// Run it:  npm run build:site
//
// DEN_WEB_BASE_URL is set here, for this one child process only, so app.config.js
// turns on baseUrl /app for the website and never for phone builds.

import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';

const OUT = 'site/public/app';
rmSync(OUT, { recursive: true, force: true });

// One fixed command string (nothing user-typed in it); a shell lets `npx` work on Windows too.
const result = spawnSync(`npx expo export -p web --output-dir ${OUT}`, {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, DEN_WEB_BASE_URL: '/app' },
});
if (result.status !== 0) process.exit(result.status ?? 1);

const html = readFileSync(`${OUT}/index.html`, 'utf8');
if (!html.includes('/app/_expo/')) {
  console.error(`\nbuild-site: ${OUT}/index.html does not load its files from /app/_expo/. baseUrl did not apply.`);
  process.exit(1);
}
console.log(`\nbuild-site: OK. Web app is in ${OUT}, loading its files from /app/_expo/.`);
