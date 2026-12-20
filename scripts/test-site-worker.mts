// Tests for the website's tiny Cloudflare Worker (site/worker.js).
//
// Run it:  node scripts/test-site-worker.mts
//   → every line should say PASS.
//
// The real Worker asks Cloudflare for files through env.ASSETS.fetch. Here we fake that
// with a short list of "files that exist", so the test runs on your computer.

import worker from '../site/worker.js';

const FILES: Record<string, string> = {
  '/app/index.html': 'APP INDEX',
  '/app/_expo/static/js/web/entry-abc.js': 'JS BUNDLE',
  '/.well-known/assetlinks.json': '[]',
  '/index.html': 'FRONT PAGE',
};

// Behaves like Cloudflare's assets: "/app/" serves /app/index.html, "/" serves /index.html.
const env = {
  ASSETS: {
    async fetch(input: Request | URL | string) {
      const url = new URL(input instanceof Request ? input.url : String(input));
      let path = url.pathname;
      if (path.endsWith('/')) path += 'index.html';
      const body = FILES[path];
      return body === undefined ? new Response('not found', { status: 404 }) : new Response(body, { status: 200 });
    },
  },
};

const BASE = 'https://den.ericzhong.ca';
async function get(path: string) {
  return worker.fetch(new Request(BASE + path, { redirect: 'manual' }), env) as Promise<Response>;
}

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)})`}`);
}

// ─── Invite links: /join/CODE → 302 → /app/join/CODE ───
let res = await get('/join/K7Q2MX');
check('/join/CODE is a 302', res.status, 302);
check('/join/CODE goes to /app/join/CODE', res.headers.get('Location'), `${BASE}/app/join/K7Q2MX`);

res = await get('/join/K7Q2MX?x=1');
check('query string is kept', res.headers.get('Location'), `${BASE}/app/join/K7Q2MX?x=1`);

res = await get('/join/K7Q2MX/');
check('trailing slash keeps the code', res.headers.get('Location'), `${BASE}/app/join/K7Q2MX/`);

res = await get('/join');
check('bare /join is a 302', res.status, 302);
check('bare /join goes to /app', res.headers.get('Location'), `${BASE}/app`);

res = await get('/join/');
check('bare /join/ goes to /app', res.headers.get('Location'), `${BASE}/app`);

res = await get('/joinery');
check('/joinery is not an invite link', res.status, 404);

// ─── App pages: refresh on a deep page serves the app ───
res = await get('/app/settings');
check('/app/settings → 200', res.status, 200);
check('/app/settings → app index', await res.text(), 'APP INDEX');

res = await get('/app/roommate/abc');
check('/app/roommate/abc → 200', res.status, 200);
check('/app/roommate/abc → app index', await res.text(), 'APP INDEX');

res = await get('/app');
check('/app → 200', res.status, 200);
check('/app → app index', await res.text(), 'APP INDEX');

// ─── Real files still win; missing files stay missing ───
res = await get('/app/_expo/static/js/web/entry-abc.js');
check('real JS file → 200', res.status, 200);
check('real JS file → its own body', await res.text(), 'JS BUNDLE');

res = await get('/app/_expo/static/js/web/nope.js');
check('missing JS file → 404 (not HTML)', res.status, 404);

res = await get('/app/logo.png');
check('missing image → 404', res.status, 404);

// ─── assetlinks.json: no redirect ───
res = await get('/.well-known/assetlinks.json');
check('assetlinks.json → 200', res.status, 200);
check('assetlinks.json has no Location', res.headers.get('Location'), null);

res = await get('/');
check('front page → 200', res.status, 200);

console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
