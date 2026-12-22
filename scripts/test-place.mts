// Tests for telling devices apart (computer, iPhone Safari, the home-screen app, Android...).
//
// Run it:  node scripts/test-place.mts
//   → every line should say PASS.
//
// The rules are written twice: src/lib/place.ts (the app) and site/public/place.js (the front
// page, which has no build step). Every visitor below is run through both, so they can't drift.

import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)})`}`);
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI = `${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`;
const NO_SAFARI = `${IPHONE} Mobile/15E148`; // what an app's built-in browser (or the home-screen app) says
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';

// [visitor, browser's description of itself, opened from the home screen?, expected]
const VISITORS: [string, string, boolean, string][] = [
  ['iPhone Safari', SAFARI, false, 'iphone-safari'],
  ['iPhone home-screen app', SAFARI, true, 'iphone-app'],
  ['iPhone home-screen app (no "Safari/")', NO_SAFARI, true, 'iphone-app'],
  ['iPhone Chrome', `${IPHONE} CriOS/140.0.7339.39 Mobile/15E148 Safari/604.1`, false, 'iphone-other'],
  ['iPhone Firefox', `${IPHONE} FxiOS/143.0 Mobile/15E148 Safari/605.1.15`, false, 'iphone-other'],
  ['iPhone Edge', `${IPHONE} Version/18.0 EdgiOS/140.0.3485.54 Mobile/15E148 Safari/604.1`, false, 'iphone-other'],
  ['iPhone Google app', `${IPHONE} GSA/383.0.797833943 Mobile/15E148 Safari/604.1`, false, 'iphone-other'],
  ['iPhone DuckDuckGo', `${IPHONE} Version/18.0 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15`, false, 'iphone-other'],
  ['iPhone Instagram', `${NO_SAFARI} Instagram 398.0.0.27.92 (iPhone14,5; iOS 18_7; en_US)`, false, 'iphone-other'],
  ['iPhone Instagram that also says Safari', `${SAFARI} Instagram 398.0.0.27.92`, false, 'iphone-other'],
  ['iPhone Facebook (FBAN)', `${NO_SAFARI} [FBAN/FBIOS;FBDV/iPhone14,5]`, false, 'iphone-other'],
  ['iPhone Facebook (FBAV)', `${SAFARI} [FBAV/520.0.0.38.101]`, false, 'iphone-other'],
  ['iPhone, no "Safari/" in the text', NO_SAFARI, false, 'iphone-other'],
  ['Android Chrome', ANDROID, false, 'android'],
  ['Android home-screen app', ANDROID, true, 'android'],
  ['Windows', WINDOWS, false, 'computer'],
  ['Windows, installed', WINDOWS, true, 'computer'],
  ['Mac Safari', MAC, false, 'computer'],
  ['iPad (says it is a Mac)', MAC, false, 'computer'],
  ['iPad (older)', 'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1', false, 'computer'],
];

const haveBoth = existsSync('src/lib/place.ts') && existsSync('site/public/place.js');
check('both copies exist', haveBoth, true);
if (haveBoth) {
  const { placeFrom, getPlace } = await import('../src/lib/place.ts');
  const script = readFileSync('site/public/place.js', 'utf8');

  // A pretend browser. "standalone" can be announced two ways: Apple's own flag, or the standard one.
  const browser = (userAgent: string, apple: boolean, standard: boolean) => ({
    navigator: { userAgent, standalone: apple },
    matchMedia: (query: string) => ({ matches: standard && query === '(display-mode: standalone)' }),
    document: { documentElement: { dataset: {} as Record<string, string> } },
  });
  const onFrontPage = (world: ReturnType<typeof browser>) => {
    vm.runInNewContext(script, world);
    return world.document.documentElement.dataset.place;
  };
  const inApp = (world: ReturnType<typeof browser>) => {
    for (const [name, value] of Object.entries(world)) {
      Object.defineProperty(globalThis, name, { value, configurable: true });
    }
    const place = getPlace();
    for (const name of Object.keys(world)) Reflect.deleteProperty(globalThis, name);
    return place;
  };

  for (const [who, userAgent, standalone, want] of VISITORS) {
    check(`place.ts: ${who}`, placeFrom({ userAgent, standalone }), want);
    check(`place.js: ${who}`, onFrontPage(browser(userAgent, standalone, false)), want);
  }
  for (const [how, apple, standard] of [['Apple flag', true, false], ['standard flag', false, true]] as const) {
    check(`getPlace: ${how} means the home-screen app`, inApp(browser(SAFARI, apple, standard)), 'iphone-app');
    check(`place.js: ${how} means the home-screen app`, onFrontPage(browser(SAFARI, apple, standard)), 'iphone-app');
  }
  check('getPlace: iPhone Safari', inApp(browser(SAFARI, false, false)), 'iphone-safari');
  check('getPlace: phone builds have no web page → android', getPlace(), 'android');
}

console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
