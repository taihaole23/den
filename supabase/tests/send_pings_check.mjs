// =====================================================================
// den. — supabase/tests/send_pings_check.mjs   (Push step B7, red-team fix #1)
//
// Can one bad push address still sink other people's pings? It mustn't.
// Tests supabase/functions/send-pings/expo.ts (the part that talks to Expo) against a
// PRETEND Expo that behaves like Expo's docs describe:
//   - a request whose addresses belong to more than one Expo project is refused as a
//     whole with PUSH_TOO_MANY_EXPERIENCE_IDS, and `details` maps project → addresses
//   - a request with only another project's addresses is refused (UNAUTHORIZED: our
//     access token isn't theirs)
//   - an uninstalled phone gets a DeviceNotRegistered ticket
// Nothing is sent anywhere: no internet, no Supabase, no secrets.
//
// Run from the project folder (Node 24+ reads the .ts file by itself):
//   node supabase/tests/send_pings_check.mjs
// Every line should say PASS.
// =====================================================================

import { eachLimited, makeExpoPost, photoLink, sendPing, splitByProject } from '../functions/_shared/expo.ts';

// expo.ts logs Expo's error codes; hide them here so only the PASS/FAIL lines show.
const realConsoleError = console.error;
console.error = () => {};

const DEN = '@den-owner/den';
const OTHER = '@mallory/other-app';
const tok = (s) => `ExponentPushToken[${s}]`;

// Which project each test address belongs to.
const project = new Map([
  [tok('a-1'), DEN], [tok('a-2'), DEN], [tok('a-3'), DEN],
  [tok('b-1'), DEN], [tok('b-2'), DEN],
  [tok('mallory-foreign'), OTHER], [tok('uninstalled'), DEN],
]);
const uninstalled = new Set([tok('uninstalled')]);

// The pretend Expo. `detailsStyle` changes the shape of `details`, to prove we cope.
function fakeExpo({ detailsStyle = 'arrays', brokenToken = false } = {}) {
  const calls = [];
  const post = async (messages) => {
    calls.push(messages.map((m) => m.to));
    if (brokenToken) return { kind: 'refused', status: 401, codes: ['UNAUTHORIZED'], details: undefined };
    const byProject = {};
    for (const m of messages) (byProject[project.get(m.to)] ??= []).push(m.to);
    const projects = Object.keys(byProject);
    if (projects.length > 1) {
      let details = byProject;
      if (detailsStyle === 'missing') details = undefined;
      if (detailsStyle === 'strings') details = Object.fromEntries(projects.map((p) => [p, byProject[p].join(',')]));
      if (detailsStyle === 'nonsense') details = [{ hello: 'world' }];
      return { kind: 'refused', status: 400, codes: ['PUSH_TOO_MANY_EXPERIENCE_IDS'], details };
    }
    if (projects[0] !== DEN) return { kind: 'refused', status: 403, codes: ['UNAUTHORIZED'], details: undefined };
    return {
      kind: 'tickets',
      tickets: messages.map((m) =>
        uninstalled.has(m.to)
          ? { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }
          : { status: 'ok', id: `ticket-${m.to}` },
      ),
    };
  };
  return { post, calls };
}

const msg = (to, who = 'someone') => ({
  to, title: `${who}'s home.`, body: 'The den just got cozier.', channelId: 'status',
  data: { type: 'status', userId: who }, priority: 'high', ttl: 1800,
});

const results = [];
async function check(n, label, fn) {
  try {
    const why = await fn();
    results.push({ n, verdict: why === true ? 'PASS' : 'FAIL', label, details: why === true ? '' : String(why) });
  } catch (e) {
    results.push({ n, verdict: 'FAIL', label, details: `crashed: ${e?.message ?? e}` });
  }
}
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// Suite A: Mallory changes status. Her ping goes to Alex (2 phones) AND to her own second
// account, which saved another app's address. Suite B: Bo's ping, to two normal phones.
const suiteAPing = [msg(tok('a-1'), 'Mallory'), msg(tok('a-2'), 'Mallory'), msg(tok('mallory-foreign'), 'Mallory')];
const suiteBPing = [msg(tok('b-1'), 'Bo'), msg(tok('b-2'), 'Bo')];

// ---------------------------------------------------------------------
await check(1, 'THE ATTACK, the old way (both suites in one request): Expo refuses everything', async () => {
  const { post } = fakeExpo();
  const r = await post([...suiteAPing, ...suiteBPing]);
  return r.kind === 'refused' || `expected refused, got ${r.kind}`;
});

await check(2, 'the new way: Suite B\'s ping goes through on its own, untouched', async () => {
  const { post, calls } = fakeExpo();
  const outcomes = [];
  await eachLimited([suiteAPing, suiteBPing], 4, async (p) => { outcomes.push(await sendPing(p, post)); });
  const b = outcomes.find((o) => o.accepted === 2 && !o.split);
  const bCalls = calls.filter((c) => c.includes(tok('b-1')));
  if (!b) return 'Suite B did not get 2 accepted phones in one go';
  if (bCalls.some((c) => c.some((t) => !t.includes('b-')))) return 'Suite B was sent together with another suite';
  return true;
});

await check(3, 'Mallory\'s mixed ping: split up, Alex\'s 2 phones still get it', async () => {
  const { post } = fakeExpo();
  const o = await sendPing(suiteAPing, post);
  return (o.split && o.accepted === 2 && o.lost === 1) || JSON.stringify(o);
});

await check(4, '...and ONLY the foreign address is handed back for deletion', async () => {
  const { post } = fakeExpo();
  const o = await sendPing(suiteAPing, post);
  return (same(o.refused, [tok('mallory-foreign')]) && o.dead.length === 0) || JSON.stringify(o);
});

await check(5, '...using Expo\'s `details` groups: 3 requests (mixed, den. group, other group)', async () => {
  const { post, calls } = fakeExpo();
  await sendPing(suiteAPing, post);
  return calls.length === 3 || `${calls.length} requests`;
});

for (const [n, style] of [[6, 'missing'], [7, 'strings'], [8, 'nonsense']]) {
  await check(n, `\`details\` ${style === 'missing' ? 'absent' : `in an unexpected shape (${style})`}: falls back to one request per phone, same result`, async () => {
    const { post, calls } = fakeExpo({ detailsStyle: style });
    const o = await sendPing(suiteAPing, post);
    if (!(o.accepted === 2 && same(o.refused, [tok('mallory-foreign')]))) return JSON.stringify(o);
    return calls.length === 4 || `${calls.length} requests (expected 1 + 3)`;
  });
}

await check(9, 'our own Expo token broken (everything refused): NOTHING is deleted', async () => {
  const { post } = fakeExpo({ brokenToken: true });
  const o = await sendPing(suiteAPing, post);
  return (o.refused.length === 0 && o.dead.length === 0 && o.lost === 3) || JSON.stringify(o);
});

await check(10, 'mixed, then Expo goes down for the split: nothing deleted, nothing crashes', async () => {
  let first = true;
  const post = async (m) => {
    if (first) { first = false; return { kind: 'refused', status: 400, codes: ['PUSH_TOO_MANY_EXPERIENCE_IDS'], details: undefined }; }
    return { kind: 'unreachable' };
  };
  const o = await sendPing(suiteAPing, post);
  return (o.refused.length === 0 && o.lost === 3) || JSON.stringify(o);
});

await check(11, 'a ping that only goes to the foreign address: refused, but not split or deleted (nobody real misses out)', async () => {
  const { post } = fakeExpo();
  const o = await sendPing([msg(tok('mallory-foreign'))], post);
  return (!o.split && o.refused.length === 0 && o.lost === 1) || JSON.stringify(o);
});

await check(12, 'an uninstalled phone (DeviceNotRegistered ticket) is handed back as dead, the rest delivered', async () => {
  const { post } = fakeExpo();
  const o = await sendPing([msg(tok('b-1')), msg(tok('uninstalled'))], post);
  return (o.accepted === 1 && same(o.dead, [tok('uninstalled')]) && o.refused.length === 0) || JSON.stringify(o);
});

await check(13, 'a ping to more than 100 phones is still sent in 100s', async () => {
  const many = Array.from({ length: 150 }, (_, i) => msg(tok(`b-many-${i}`)));
  for (const m of many) project.set(m.to, DEN);
  const { post, calls } = fakeExpo();
  const o = await sendPing(many, post);
  return (calls.length === 2 && calls[0].length === 100 && o.accepted === 150) || `${calls.length} requests, ${o.accepted} accepted`;
});

await check(14, 'splitByProject: a token listed under two projects is only sent once', async () => {
  const groups = splitByProject(suiteAPing, { [DEN]: [tok('a-1'), tok('a-2')], [OTHER]: [tok('a-1'), tok('mallory-foreign')] });
  const sent = groups.flat().map((m) => m.to);
  return (sent.length === 3 && new Set(sent).size === 3) || JSON.stringify(groups.map((g) => g.map((m) => m.to)));
});

// ---- makeExpoPost: the real request code, with a pretend `fetch` ----
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const noSleep = async () => {};

await check(15, 'request: sends our access token as "Authorization: Bearer"', async () => {
  let seen;
  const post = makeExpoPost('secret-123', async (_url, init) => { seen = init.headers.Authorization; return reply(200, { data: [{ status: 'ok', id: 'x' }] }); }, noSleep);
  await post([msg(tok('b-1'))]);
  return seen === 'Bearer secret-123' || `header was ${seen}`;
});

await check(16, 'request: PUSH_TOO_MANY_EXPERIENCE_IDS comes back as refused, with its details, no retry', async () => {
  let n = 0;
  const details = { [DEN]: [tok('a-1')], [OTHER]: [tok('mallory-foreign')] };
  const post = makeExpoPost('t', async () => { n++; return reply(400, { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS', message: 'mixed', details }] }); }, noSleep);
  const r = await post(suiteAPing);
  return (r.kind === 'refused' && r.codes[0] === 'PUSH_TOO_MANY_EXPERIENCE_IDS' && JSON.stringify(r.details) === JSON.stringify(details) && n === 1) || `${JSON.stringify(r)}, ${n} calls`;
});

await check(17, 'request: 429 (too many requests) is retried, then succeeds', async () => {
  let n = 0;
  const post = makeExpoPost('t', async () => (++n === 1 ? reply(429, { errors: [{ code: 'TOO_MANY_REQUESTS' }] }) : reply(200, { data: [{ status: 'ok', id: 'x' }] })), noSleep);
  const r = await post([msg(tok('b-1'))]);
  return (r.kind === 'tickets' && n === 2) || `${r.kind}, ${n} calls`;
});

await check(18, 'request: Expo down (500 three times) = unreachable, never "refused" (so nothing gets deleted)', async () => {
  let n = 0;
  const post = makeExpoPost('t', async () => { n++; return reply(500, {}); }, noSleep);
  const r = await post([msg(tok('b-1'))]);
  return (r.kind === 'unreachable' && n === 3) || `${r.kind}, ${n} calls`;
});

await check(19, 'request: network error three times = unreachable', async () => {
  const post = makeExpoPost('t', async () => { throw new Error('offline'); }, noSleep);
  const r = await post([msg(tok('b-1'))]);
  return r.kind === 'unreachable' || r.kind;
});

// --- photoLink: the sender's face on a ping (Ping faces, 0025) --------------------------
// A pretend Supabase admin client: only storage.from(bucket).createSignedUrl(path, seconds).
function fakeStorage(answer) {
  const asked = [];
  const admin = {
    storage: {
      from: (bucket) => ({
        createSignedUrl: async (path, seconds) => {
          asked.push({ bucket, path, seconds });
          if (answer === 'throw') throw new Error('storage down');
          return answer;
        },
      }),
    },
  };
  return { admin, asked };
}

await check(20, 'photoLink: no photo (null path) → no link, storage not even asked', async () => {
  const { admin, asked } = fakeStorage({ data: { signedUrl: 'https://x/y' }, error: null });
  const link = await photoLink(admin, null);
  return (link === null && asked.length === 0) || `${link}, asked ${asked.length}`;
});

await check(21, 'photoLink: storage says no → no link (the ping goes without a picture)', async () => {
  const { admin } = fakeStorage({ data: null, error: { message: 'Object not found' } });
  const link = await photoLink(admin, 'u/face.jpg');
  return link === null || String(link);
});

await check(22, 'photoLink: storage crashes → no link, no crash', async () => {
  const { admin } = fakeStorage('throw');
  const link = await photoLink(admin, 'u/face.jpg');
  return link === null || String(link);
});

await check(23, 'photoLink: asks the avatars bucket for a 1-hour (3600 s) link, and returns it', async () => {
  const { admin, asked } = fakeStorage({ data: { signedUrl: 'https://den.test/sign/avatars/u/face.jpg?token=t' }, error: null });
  const link = await photoLink(admin, 'u/face.jpg');
  const a = asked[0];
  return (link === 'https://den.test/sign/avatars/u/face.jpg?token=t' && a.bucket === 'avatars' && a.path === 'u/face.jpg' && a.seconds === 3600) || `${link} ${JSON.stringify(asked)}`;
});

// ---------------------------------------------------------------------
const fails = results.filter((r) => r.verdict === 'FAIL').length;
console.error = realConsoleError;
for (const r of results) console.log(`${r.verdict}  ${String(r.n).padStart(2)}  ${r.label}${r.details ? `\n          → ${r.details}` : ''}`);
console.log(fails === 0 ? `\nPASS  all ${results.length} checks` : `\nFAIL  ${fails} of ${results.length} checks failed`);
process.exitCode = fails === 0 ? 0 : 1;
