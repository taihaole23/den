// Tests for app.config.js: the /app address prefix (baseUrl) must ONLY be switched on
// for the website build, never for phone builds.
//
// Run it:  node scripts/test-app-config.mts
//   → every line should say PASS.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const makeConfig = require('../app.config.js');
const appJson = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)})`}`);
}

function withEnv(vars: Record<string, string | undefined>, fn: () => unknown) {
  const saved: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) {
    saved[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  try {
    return fn();
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

const fresh = () => structuredClone(appJson.expo);

// ─── Phone builds (no variable) ───
const plain = withEnv({ DEN_WEB_BASE_URL: undefined, EAS_BUILD: undefined }, () => makeConfig({ config: fresh() })) as any;
check('no variable → no baseUrl', plain.experiments?.baseUrl, undefined);
check('no variable → config otherwise untouched', JSON.stringify(plain), JSON.stringify(appJson.expo));

// ─── Website build ───
const web = withEnv({ DEN_WEB_BASE_URL: '/app', EAS_BUILD: undefined }, () => makeConfig({ config: fresh() })) as any;
check('DEN_WEB_BASE_URL=/app → baseUrl /app', web.experiments?.baseUrl, '/app');
check('website build keeps the rest of the config', web.slug, appJson.expo.slug);

// ─── Belt and braces: never on an EAS (phone) build ───
let threw = false;
withEnv({ DEN_WEB_BASE_URL: '/app', EAS_BUILD: 'true' }, () => {
  try {
    makeConfig({ config: fresh() });
  } catch {
    threw = true;
  }
});
check('DEN_WEB_BASE_URL on an EAS build → refuses', threw, true);

// ─── The variable must never be written into eas.json ───
const easJson = readFileSync(new URL('../eas.json', import.meta.url), 'utf8');
check('eas.json does not mention DEN_WEB_BASE_URL', easJson.includes('DEN_WEB_BASE_URL'), false);

// ─── The release build (the APK people download) ───
const eas = JSON.parse(easJson);
const release = eas.build.production;
check('release build is an APK', release.android?.buildType, 'apk');
check('release build names the production environment itself', release.environment, 'production');
check('release build numbers itself', release.autoIncrement, true);
check('Expo remembers the build number', eas.cli?.appVersionSource, 'remote');
for (const name of ['development', 'preview']) {
  check(`${name} build stays off the real database`, eas.build[name].environment, name);
}
check("Android doesn't copy den.'s files to Google Drive", appJson.expo.android.allowBackup, false);

check(
  'den. never asks to draw over other apps',
  appJson.expo.android.blockedPermissions.includes('android.permission.SYSTEM_ALERT_WINDOW'),
  true,
);

console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
