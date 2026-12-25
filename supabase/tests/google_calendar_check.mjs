// =====================================================================
// den. — supabase/tests/google_calendar_check.mjs
//
// Tests the google-calendar function's own logic without the internet or the database:
//   A. locking Google's permission before it's saved (functions/google-calendar/seal.ts), for real
//   B. what we ask Google, and what its answers mean (google.ts), with a pretend Google
//   C. what the website may ask for, and what it gets back (request.ts), with a pretend database
// Who may reach the saved permissions is the database's job (0032): see rls_check 686–708.
//
// Run from the project folder (Node 24+ reads the .ts files by itself):
//   node supabase/tests/google_calendar_check.mjs
// Every line should say PASS.
// =====================================================================

import { Buffer } from 'node:buffer';
import { makeGoogle } from '../functions/google-calendar/google.ts';
import { answer, parseRequest } from '../functions/google-calendar/request.ts';
import { readKey, seal, unseal } from '../functions/google-calendar/seal.ts';

const results = [];
async function check(label, fn) {
  const n = results.length + 1;
  try {
    const why = await fn();
    results.push({ n, verdict: why === true ? 'PASS' : 'FAIL', label, details: why === true ? '' : String(why) });
  } catch (e) {
    results.push({ n, verdict: 'FAIL', label, details: `crashed: ${e?.message ?? e}` });
  }
}
// The same check for a list of cases, one line each.
const checkEach = (cases, label, fn) =>
  cases.reduce((before, one) => before.then(() => check(label(one), () => fn(one))), Promise.resolve());
// true when equal, otherwise both sides (which `check` prints).
const same = (got, want) =>
  JSON.stringify(got) === JSON.stringify(want) || `got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`;

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const KEY_TEXT = Buffer.alloc(32, 7).toString('base64');
const OTHER_KEY_TEXT = Buffer.alloc(32, 8).toString('base64');
const REFRESH = '1//refresh-secret';
const ACCESS = 'ya29.access-secret';

// ---------------------------------------------------------------------
// A. Locking the permission
// ---------------------------------------------------------------------
await check('locked, then unlocked: the same text', async () => {
  const key = await readKey(KEY_TEXT);
  return same(await unseal(key, ME, await seal(key, ME, REFRESH)), REFRESH);
});
await check('the locked text doesn\'t contain the permission', async () => {
  const sealed = await seal(await readKey(KEY_TEXT), ME, REFRESH);
  return (!sealed.includes(REFRESH) && !Buffer.from(sealed.split('.')[1], 'base64').includes(REFRESH)) || sealed;
});
await check('locking the same text twice looks different each time', async () => {
  const key = await readKey(KEY_TEXT);
  return (await seal(key, ME, REFRESH)) !== (await seal(key, ME, REFRESH)) || 'identical';
});
await check('another key can\'t unlock it', async () =>
  same(await unseal(await readKey(OTHER_KEY_TEXT), ME, await seal(await readKey(KEY_TEXT), ME, REFRESH)), null));
await check('moved to another person\'s row, it doesn\'t unlock', async () => {
  const key = await readKey(KEY_TEXT);
  return same(await unseal(key, OTHER, await seal(key, ME, REFRESH)), null);
});
await check('a changed character → doesn\'t unlock', async () => {
  const key = await readKey(KEY_TEXT);
  const [version, body] = (await seal(key, ME, REFRESH)).split('.');
  const bytes = Buffer.from(body, 'base64');
  bytes[20] ^= 1;
  return same(await unseal(key, ME, `${version}.${bytes.toString('base64')}`), null);
});
await check('nonsense → doesn\'t unlock, doesn\'t crash', async () => {
  const key = await readKey(KEY_TEXT);
  return same(await Promise.all(['', 'v1.', 'v1.AAAA', 'v1.%%%', 'v2.AAAA', REFRESH].map((s) => unseal(key, ME, s))), Array(6).fill(null));
});
await check('Google\'s longest permission (512) fits the database\'s 4000', async () => {
  const sealed = await seal(await readKey(KEY_TEXT), ME, 'x'.repeat(512));
  return sealed.length <= 4000 || sealed.length;
});
await check('a key that isn\'t exactly 32 bytes is refused', async () =>
  same(await Promise.all([undefined, '', 'hello', '%%%', Buffer.alloc(16).toString('base64'), Buffer.alloc(33).toString('base64')].map(readKey)), Array(6).fill(null)));
await check('a pasted key with a line break after it still works', async () =>
  (await readKey(`${KEY_TEXT}\r\n`)) !== null || 'refused');

// ---------------------------------------------------------------------
// B. Talking to Google
// ---------------------------------------------------------------------
const LIST = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
const EVENTS = 'https://www.googleapis.com/auth/calendar.events.readonly';
const SCOPE = `openid https://www.googleapis.com/auth/userinfo.email ${LIST} ${EVENTS}`;
const idToken = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
const CLAIMS = { iss: 'https://accounts.google.com', aud: 'client-id', email: 'zoë@x.com' };
const GOOD = { access_token: ACCESS, expires_in: 3599, refresh_token: REFRESH, scope: SCOPE, token_type: 'Bearer', id_token: idToken(CLAIMS) };
const SWAP = { code: 'the-code', verifier: 'v'.repeat(43), redirect: 'https://den.ericzhong.ca/app/calendar' };

// A pretend Google with one answer. `calls` = what it was asked, `logs` = what we'd log.
function google(status, body) {
  const calls = [];
  const logs = [];
  const fetch = async (url, init) => {
    calls.push({ url, method: init.method, body: Object.fromEntries(new URLSearchParams(init.body)), init });
    if (body instanceof Error) throw body;
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  };
  return { ...makeGoogle({ fetch, clientId: 'client-id', clientSecret: 'client-secret', log: (code) => logs.push(code) }), calls, logs };
}

await check('connect: asks Google with the code, its proof and our secret', async () => {
  const g = google(200, GOOD);
  await g.exchange(SWAP);
  const { url, method, body } = g.calls[0];
  return same({ url, method, body }, {
    url: 'https://oauth2.googleapis.com/token',
    method: 'POST',
    body: {
      grant_type: 'authorization_code', code: SWAP.code, code_verifier: SWAP.verifier, redirect_uri: SWAP.redirect,
      client_id: 'client-id', client_secret: 'client-secret',
    },
  });
});
await check('connect: hands back both permissions and whose account it is', async () =>
  same(await google(200, GOOD).exchange(SWAP), { ok: true, refreshToken: REFRESH, accessToken: ACCESS, expiresIn: 3599, email: 'zoë@x.com' }));
await check('connect: the account\'s email is always in lower case', async () =>
  same((await google(200, { ...GOOD, id_token: idToken({ ...CLAIMS, email: 'Me@X.com' }) }).exchange(SWAP)).email, 'me@x.com'));
await checkEach([LIST, EVENTS], (scope) => `connect: ${scope.split('.').at(-2)} unticked → notAllowed`, async (scope) =>
  same(await google(200, { ...GOOD, scope: SCOPE.replace(scope, '') }).exchange(SWAP), { ok: false, reason: 'notAllowed' }));
await check('connect: an old or used code → expired', async () =>
  same(await google(400, { error: 'invalid_grant' }).exchange(SWAP), { ok: false, reason: 'expired' }));
await checkEach([
  ['no lasting permission', { refresh_token: undefined }],
  ['no short pass', { access_token: undefined }],
  ['no email', { id_token: idToken({ ...CLAIMS, email: undefined }) }],
  ['an ID token for another app', { id_token: idToken({ ...CLAIMS, aud: 'someone-else' }) }],
  ['a broken ID token', { id_token: 'x' }],
  ['no expiry', { expires_in: undefined }],
], ([label]) => `connect: ${label} → retry`, async ([, change]) =>
  same(await google(200, { ...GOOD, ...change }).exchange(SWAP), { ok: false, reason: 'retry' }));
await check('pass: asks Google with the lasting permission', async () => {
  const g = google(200, GOOD);
  await g.refresh(REFRESH);
  return same(g.calls[0].body, { grant_type: 'refresh_token', refresh_token: REFRESH, client_id: 'client-id', client_secret: 'client-secret' });
});
await check('pass: hands back only the short pass', async () =>
  same(await google(200, GOOD).refresh(REFRESH), { ok: true, accessToken: ACCESS, expiresIn: 3599 }));
await checkEach(['invalid_grant', 'admin_policy_enforced'], (error) => `pass: Google says ${error} → notAllowed`, async (error) =>
  same(await google(400, { error }).refresh(REFRESH), { ok: false, reason: 'notAllowed' }));
await check('pass: a calendar permission was taken back → notAllowed', async () =>
  same(await google(200, { ...GOOD, scope: LIST }).refresh(REFRESH), { ok: false, reason: 'notAllowed' }));
await checkEach([
  ['Google is down', 503, '<html>'],
  ['our secret is wrong', 401, { error: 'invalid_client' }],
  ['no connection', 0, new Error('https://x?token=secret')],
], ([label]) => `pass: ${label} → retry, never notAllowed`, async ([, status, body]) =>
  same(await google(status, body).refresh(REFRESH), { ok: false, reason: 'retry' }));
await check('cancel: sends the permission in the body, not the address', async () => {
  const g = google(200, {});
  const done = await g.revoke(REFRESH);
  const { url, method, body } = g.calls[0];
  return same({ done, url, method, body }, { done: true, url: 'https://oauth2.googleapis.com/revoke', method: 'POST', body: { token: REFRESH } });
});
await check('cancel: already cancelled counts as done', async () => same(await google(400, { error: 'invalid_token' }).revoke(REFRESH), true));
await check('cancel: Google is down or unreachable → not done', async () =>
  same([await google(503, '').revoke(REFRESH), await google(0, new Error('x')).revoke(REFRESH)], [false, false]));
await check('every question gives up after a while, and follows no redirect', async () => {
  const g = google(200, GOOD);
  await g.exchange(SWAP);
  await g.refresh(REFRESH);
  await g.revoke(REFRESH);
  return (g.calls.length === 3 && g.calls.every(({ init }) => init.signal instanceof AbortSignal && init.redirect === 'error')) || 'missing';
});
await check('logs: a code we can act on', async () => {
  const g = google(401, { error: 'invalid_client', error_description: 'secret' });
  await g.refresh(REFRESH);
  return same(g.logs, ['refresh 401 invalid_client']);
});
await check('logs: never anything Google or fetch wrote freely', async () => {
  const logs = [];
  for (const g of [google(400, { error: `Bad ${REFRESH}` }), google(0, new Error(REFRESH)), google(200, { ...GOOD, id_token: 'x' })]) {
    await g.exchange(SWAP);
    await g.refresh(REFRESH);
    await g.revoke(REFRESH);
    logs.push(...g.logs);
  }
  return (logs.length > 0 && !/secret|zoë/.test(logs.join())) || logs.join();
});

// ---------------------------------------------------------------------
// C. What the website may ask
// ---------------------------------------------------------------------
const CONNECT = { action: 'connect', ...SWAP };
const ACCOUNT = { action: 'access', email: 'me@x.com' };
const LEAVE = { action: 'disconnect', email: 'me@x.com' };
const LEAVE_ALL = { action: 'disconnect', email: null };
await check('allowed: connect, access, disconnect one, disconnect all', () =>
  same([CONNECT, ACCOUNT, LEAVE, LEAVE_ALL].map(parseRequest), [CONNECT, ACCOUNT, LEAVE, LEAVE_ALL]));
await check('allowed: the address used while building', () =>
  parseRequest({ ...CONNECT, redirect: 'http://localhost:8081/calendar' }) !== null || 'refused');
await checkEach([
  ['nothing', null],
  ['a list', [CONNECT]],
  ['no action', {}],
  ['an unknown action', { action: 'read' }],
  ['a built-in name as the action', { action: 'constructor' }],
  ['someone else\'s id', { ...ACCOUNT, owner: OTHER }],
  ['access without an account', { action: 'access' }],
  ['access to all accounts at once', { action: 'access', email: null }],
  ['disconnect without saying which', { action: 'disconnect' }],
  ['an account that isn\'t text', { ...ACCOUNT, email: 5 }],
  ['a giant account', { ...ACCOUNT, email: 'x'.repeat(321) }],
  ['connect without a code', { ...CONNECT, code: undefined }],
  ['an empty code', { ...CONNECT, code: '' }],
  ['a giant code', { ...CONNECT, code: 'x'.repeat(2001) }],
  ['no proof', { ...CONNECT, verifier: undefined }],
  ['a proof that\'s too short', { ...CONNECT, verifier: 'v'.repeat(42) }],
  ['a proof with odd characters', { ...CONNECT, verifier: `${'v'.repeat(43)}&` }],
  ['another site\'s address', { ...CONNECT, redirect: 'https://evil.example/app/calendar' }],
], ([label]) => `refused: ${label}`, ([, body]) => same(parseRequest(body), null));

// A pretend server. `saved` is what's kept, by account; `did` is what happened, in order.
function server({ saved = {}, exchange, refresh, save = 'ok', revoked = () => true, unseals = true } = {}) {
  const kept = { ...saved };
  const did = [];
  return {
    did,
    kept,
    exchange: async () => exchange ?? { ok: true, refreshToken: REFRESH, accessToken: ACCESS, expiresIn: 3599, email: 'me@x.com' },
    refresh: async (token) => { did.push(`refresh ${token}`); return refresh ?? { ok: true, accessToken: ACCESS, expiresIn: 3599 }; },
    revoke: async (token) => { did.push(`revoke ${token}`); return revoked(token); },
    seal: async (text) => `locked(${text})`,
    unseal: async (sealed) => (unseals ? sealed.slice(7, -1) : null),
    save: async (email, sealed) => { if (save === 'ok') kept[email] = sealed; return save; },
    load: async (email) => kept[email] ?? null,
    forget: async (email) => {
      did.push('forget');
      const going = Object.keys(kept).filter((k) => email === null || k === email);
      return going.map((k) => { const old = kept[k]; delete kept[k]; return old; });
    },
  };
}
const MINE = { 'me@x.com': `locked(${REFRESH})` };
const TWO = { ...MINE, 'school@x.com': 'locked(school-token)' };

await check('connect: saves the permission locked, answers with a pass', async () => {
  const s = server();
  return same([await answer(CONNECT, s), s.kept], [{ ok: true, email: 'me@x.com', accessToken: ACCESS, expiresIn: 3599 }, MINE]);
});
await check('connect: Google said no → its reason, and the old connection stays', async () => {
  const s = server({ saved: MINE, exchange: { ok: false, reason: 'notAllowed' } });
  return same([await answer(CONNECT, s), s.kept], [{ ok: false, reason: 'notAllowed' }, MINE]);
});
await check('connect: not in a suite → noSuite, and no pass', async () =>
  same(await answer(CONNECT, server({ save: 'no_suite' })), { ok: false, reason: 'noSuite' }));
await check('connect: too many accounts → full, and no pass', async () =>
  same(await answer(CONNECT, server({ save: 'full' })), { ok: false, reason: 'full' }));
await check('connect a second account: the first stays', async () => {
  const s = server({ saved: { 'school@x.com': 'locked(school-token)' } });
  await answer(CONNECT, s);
  return same(Object.keys(s.kept).sort(), ['me@x.com', 'school@x.com']);
});
await check('access: opens the account that was asked for', async () => {
  const s = server({ saved: TWO });
  await answer({ action: 'access', email: 'school@x.com' }, s);
  return same(s.did, ['refresh school-token']);
});
await check('disconnect one: the other stays connected', async () => {
  const s = server({ saved: TWO });
  await answer(LEAVE, s);
  return same([Object.keys(s.kept), s.did], [['school@x.com'], ['forget', `revoke ${REFRESH}`]]);
});
await check('disconnect all: every one is cancelled; one failing is said', async () => {
  const s = server({ saved: TWO, revoked: (token) => token !== 'school-token' });
  return same([await answer(LEAVE_ALL, s), s.kept, s.did.length], [{ ok: true, revoked: false }, {}, 3]);
});
await check('connect again: never cancels at Google (that would cut off the new one too)', async () => {
  const s = server({ saved: MINE });
  await answer(CONNECT, s);
  return same(s.did, []);
});
await check('access: unlocks mine and answers with a pass', async () => {
  const s = server({ saved: MINE });
  return same([await answer(ACCOUNT, s), s.did], [{ ok: true, email: 'me@x.com', accessToken: ACCESS, expiresIn: 3599 }, [`refresh ${REFRESH}`]]);
});
await check('access: never connected → notConnected, Google isn\'t asked', async () => {
  const s = server();
  return same([await answer(ACCOUNT, s), s.did], [{ ok: false, reason: 'notConnected' }, []]);
});
await check('access: can\'t be unlocked (the key was replaced) → notAllowed, Google isn\'t asked', async () => {
  const s = server({ saved: MINE, unseals: false });
  return same([await answer(ACCOUNT, s), s.did], [{ ok: false, reason: 'notAllowed' }, []]);
});
await checkEach(['notAllowed', 'retry'], (reason) => `access: ${reason} from Google is passed on, the row stays`, async (reason) => {
  const s = server({ saved: MINE, refresh: { ok: false, reason } });
  return same([await answer(ACCOUNT, s), s.kept], [{ ok: false, reason }, MINE]);
});
await check('disconnect: den. forgets first, then tells Google', async () => {
  const s = server({ saved: MINE });
  return same([await answer(LEAVE, s), s.kept, s.did], [{ ok: true, revoked: true }, {}, ['forget', `revoke ${REFRESH}`]]);
});
await check('disconnect: Google can\'t be reached → still forgotten, and says so', async () => {
  const s = server({ saved: MINE, revoked: () => false });
  return same([await answer(LEAVE, s), s.kept], [{ ok: true, revoked: false }, {}]);
});
await check('disconnect: can\'t be unlocked → still forgotten, Google not told', async () => {
  const s = server({ saved: MINE, unseals: false });
  return same([await answer(LEAVE, s), s.kept, s.did], [{ ok: true, revoked: false }, {}, ['forget']]);
});
await check('disconnect: nothing to forget is fine', async () =>
  same(await answer(LEAVE, server()), { ok: true, revoked: true }));
await check('no answer ever contains the lasting permission', async () => {
  const answers = [];
  for (const request of [CONNECT, ACCOUNT, LEAVE, LEAVE_ALL]) answers.push(await answer(request, server({ saved: MINE })));
  return !JSON.stringify(answers).includes('refresh-secret') || JSON.stringify(answers);
});

// ---------------------------------------------------------------------
const fails = results.filter((r) => r.verdict === 'FAIL').length;
for (const r of results) console.log(`${r.verdict}  ${String(r.n).padStart(3)}  ${r.label}${r.details ? `\n          → ${r.details}` : ''}`);
console.log(fails === 0 ? `\nPASS  all ${results.length} checks` : `\nFAIL  ${fails} of ${results.length} checks failed`);
process.exit(fails === 0 ? 0 : 1);
