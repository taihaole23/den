// =====================================================================
// den. — supabase/tests/poke_check.mjs   (Poke, 2026-12-18)
//
// Tests the parts of the poke Edge Function that decide things, without the internet:
//   - what the app is allowed to send: ONLY { to: <a roommate's id> }, nothing else
//   - what the poke looks like: loud → the "pokes" channel at high priority; quiet (asleep
//     or quiet hours) → the silent "pokes-quiet" channel; the sender's photo when there is
//     one; tapping it opens the sender's page
// Who may poke whom is the database's job (public.poke_targets, 0025): see rls_check 458–469.
//
// Run from the project folder (Node 24+ reads the .ts files by itself):
//   node supabase/tests/poke_check.mjs
// Every line should say PASS.
// =====================================================================

import { buildPokeMessages, parsePokeRequest } from '../functions/poke/message.ts';
import { pickBody, pokeBodies, pokeTitle } from '../functions/poke/copy.ts';

const results = [];
async function check(n, label, fn) {
  try {
    const why = await fn();
    results.push({ n, verdict: why === true ? 'PASS' : 'FAIL', label, details: why === true ? '' : String(why) });
  } catch (e) {
    results.push({ n, verdict: 'FAIL', label, details: `crashed: ${e?.message ?? e}` });
  }
}

const GUS = '90500000-0000-4000-8000-000000000008';
const ERIN = 'e1100000-0000-4000-8000-000000000006';
const tok = (s) => `ExponentPushToken[${s}]`;

// --- what the app may send ---------------------------------------------------------
await check(1, 'accepts { to: <id> }', () => {
  const r = parsePokeRequest({ to: GUS });
  return (r !== null && r.to === GUS) || JSON.stringify(r);
});
await check(2, 'accepts an id in capitals too (and keeps it lower-case)', () => {
  const r = parsePokeRequest({ to: GUS.toUpperCase() });
  return (r !== null && r.to === GUS) || JSON.stringify(r);
});
await check(3, 'refuses anything extra, e.g. a "from" (the sender only ever comes from the login)', () =>
  parsePokeRequest({ to: GUS, from: ERIN }) === null || 'accepted');
await check(4, 'refuses a "to" that isn\'t an id', () =>
  [parsePokeRequest({ to: 'gus' }), parsePokeRequest({ to: 42 }), parsePokeRequest({ to: `${GUS} ` }), parsePokeRequest({ to: '' })]
    .every((r) => r === null) || 'one got through');
await check(5, 'refuses no body, null, a list, a string, an empty object', () =>
  [parsePokeRequest(undefined), parsePokeRequest(null), parsePokeRequest([GUS]), parsePokeRequest(GUS), parsePokeRequest({})]
    .every((r) => r === null) || 'one got through');

// --- what the poke looks like ----------------------------------------------------
const loud = { sender_name: 'Erin', quiet: false, tokens: [tok('gus-1'), tok('gus-2')] };
const quiet = { ...loud, quiet: true };

await check(6, 'loud: "pokes" channel, priority high, one message per phone', () => {
  const m = buildPokeMessages(loud, ERIN, null, 'Boop.');
  return (m.length === 2 && m.every((x) => x.channelId === 'pokes' && x.priority === 'high') && m[0].to === tok('gus-1') && m[1].to === tok('gus-2')) || JSON.stringify(m);
});
await check(7, 'quiet (asleep / quiet hours): silent "pokes-quiet" channel, priority normal', () => {
  const m = buildPokeMessages(quiet, ERIN, null, 'Boop.');
  return m.every((x) => x.channelId === 'pokes-quiet' && x.priority === 'normal') || JSON.stringify(m);
});
await check(8, 'title "Erin poked you.", the body as given, lives 30 min', () => {
  const [m] = buildPokeMessages(loud, ERIN, null, 'Boop.');
  return (m.title === 'Erin poked you.' && m.body === 'Boop.' && m.ttl === 1800) || JSON.stringify(m);
});
await check(9, 'tapping it opens the SENDER\'s page: data { type: "poke", userId: sender }', () => {
  const [m] = buildPokeMessages(loud, ERIN, null, 'Boop.');
  return (m.data.type === 'poke' && m.data.userId === ERIN && Object.keys(m.data).length === 2) || JSON.stringify(m.data);
});
await check(10, 'with a photo: the picture rides along (richContent.image)', () => {
  const m = buildPokeMessages(loud, ERIN, 'https://den.test/face', 'Boop.');
  return m.every((x) => x.richContent?.image === 'https://den.test/face') || JSON.stringify(m);
});
await check(11, 'no photo: no richContent at all (den.\'s icon shows)', () => {
  const m = buildPokeMessages(loud, ERIN, null, 'Boop.');
  return m.every((x) => !('richContent' in x)) || JSON.stringify(m);
});
await check(12, 'no phones (muted, or none saved): nothing to send', () =>
  buildPokeMessages({ ...loud, tokens: [] }, ERIN, null, 'Boop.').length === 0 || 'sent something');

// --- copy -------------------------------------------------------------------------
await check(13, 'pokeTitle', () => pokeTitle('Jordan') === 'Jordan poked you.' || pokeTitle('Jordan'));
await check(14, 'at least 5 lines to pick from, none empty, none repeated', () =>
  (pokeBodies.length >= 5 && pokeBodies.every((b) => b.trim().length > 0) && new Set(pokeBodies).size === pokeBodies.length) || pokeBodies.length);
await check(15, 'pickBody: always one of the lines, even at the edges of random', () =>
  [0, 0.5, 0.9999999].every((r) => pokeBodies.includes(pickBody(() => r))) || 'picked something else');

// ---------------------------------------------------------------------
const fails = results.filter((r) => r.verdict === 'FAIL').length;
for (const r of results) console.log(`${r.verdict}  ${String(r.n).padStart(2)}  ${r.label}${r.details ? `\n          → ${r.details}` : ''}`);
console.log(fails === 0 ? `\nPASS  all ${results.length} checks` : `\nFAIL  ${fails} of ${results.length} checks failed`);
process.exitCode = fails === 0 ? 0 : 1;
