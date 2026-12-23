// =====================================================================
// den. — supabase/tests/plan_pings_check.mjs   (Plans, task 5, 2026-12-22)
//
// Tests what a plan ping says and how it's sent, without the internet:
//   - the words for asked / moved / answered / cancelled
//   - times are said in the PLAN's time zone, whatever zone the server is in
//   - quiet people get the silent channel; one message per phone; when it expires
//   - one kind of ping failing (status or plans) never stops the other
// Who gets which ping is the database's job (0030_plan_pings.sql): see rls_check 627 onwards.
//
// Run from the project folder (Node 24+ reads the .ts files by itself):
//   node supabase/tests/plan_pings_check.mjs
// Every line should say PASS.
// =====================================================================

import { gather } from '../functions/send-pings/gather.ts';
import { buildPlanMessages, planLines } from '../functions/send-pings/planPings.ts';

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

const ERIC = 'e1100000-0000-4000-8000-000000000006';
const PLAN = '91a00000-0000-4000-8000-000000000001';
const tok = (s) => `ExponentPushToken[${s}]`;

// Toronto is 5 hours behind UTC in December.
const NOW = new Date('2026-12-22T15:42:00-05:00'); // a Tuesday
const TONIGHT = '2026-12-22T19:00:00-05:00';
const TOMORROW = '2026-12-23T20:00:00-05:00';

const row = (over = {}) => ({
  kind: 'asked', plan_id: PLAN, from_user: ERIC, from_name: 'Eric', from_avatar: null, title: 'Dinner',
  starts_at: TONIGHT, time_zone: 'America/Toronto', answer: null, quiet: false, tokens: [tok('a')], ...over,
});
const says = (over, title, body, now = NOW) => {
  const l = planLines(row(over), now);
  return (l.title === title && l.body === body) || `"${l.title}" / "${l.body}"`;
};

// --- the words -------------------------------------------------------------------
await check('asked', () => says({}, 'Dinner tonight?', "Eric's asking. 7:00 pm. You in?"));
await check('moved', () => says({ kind: 'moved', starts_at: TOMORROW }, 'Dinner moved.', 'Now tomorrow at 8:00 pm. Still in?'));
await check('answered, in', () =>
  says({ kind: 'answered', from_name: 'Jordan', answer: 'in' }, "Jordan's in.", 'Dinner, tonight at 7:00 pm.'));
await check('answered, no', () =>
  says({ kind: 'answered', from_name: 'Jordan', answer: 'no' }, "Jordan can't make it.", 'Dinner, tonight at 7:00 pm.'));
await check('cancelled', () => says({ kind: 'cancelled' }, "Dinner's off.", 'Eric cancelled it.'));

// --- the day ----------------------------------------------------------------------
await check('before 5 pm it\'s "today", not "tonight"', () =>
  says({ title: 'Lunch', starts_at: '2026-12-22T16:30:00-05:00' }, 'Lunch today?', "Eric's asking. 4:30 pm. You in?"));
await check('further ahead: the day\'s name', () =>
  says({ starts_at: '2026-12-25T12:00:00-05:00' }, 'Dinner on Friday?', "Eric's asking. 12:00 pm. You in?"));
await check('...and in the middle of a sentence', () =>
  says({ kind: 'moved', starts_at: '2026-12-25T09:30:00-05:00' }, 'Dinner moved.', 'Now Friday at 9:30 am. Still in?'));
await check('the plan\'s time zone decides, not the server\'s: 7 pm in Los Angeles, already tomorrow in UTC', () =>
  says({ starts_at: '2026-12-22T19:00:00-08:00', time_zone: 'America/Los_Angeles' }, 'Dinner tonight?', "Eric's asking. 7:00 pm. You in?"));
await check('...and "tomorrow" is tomorrow there: 11 pm in Toronto is already the 23rd in UTC', () =>
  says({ starts_at: TOMORROW }, 'Dinner tomorrow?', "Eric's asking. 8:00 pm. You in?", new Date('2026-12-22T23:00:00-05:00')));
await check('the day the clocks change (14 Mar 2027, 23 hours long): the next day is still "tomorrow"', () =>
  says({ starts_at: '2027-03-15T00:00:00-04:00' }, 'Dinner tomorrow?', "Eric's asking. 12:00 am. You in?", new Date('2027-03-14T00:30:00-05:00')));

// --- how it's sent ------------------------------------------------------------------
await check('loud: "plans" channel, high priority, one message per phone', () => {
  const m = buildPlanMessages(row({ tokens: [tok('a'), tok('b')] }), null, NOW);
  return (m.length === 2 && m[0].to === tok('a') && m[1].to === tok('b')
    && m.every((x) => x.channelId === 'plans' && x.priority === 'high')) || JSON.stringify(m);
});
await check('quiet: the silent channel every version of the app already has ("pokes-quiet"), normal priority', () => {
  const [m] = buildPlanMessages(row({ quiet: true }), null, NOW);
  return (m.channelId === 'pokes-quiet' && m.priority === 'normal') || JSON.stringify(m);
});
await check('tapping it opens the plan: data { type, planId, userId }', () => {
  const [m] = buildPlanMessages(row(), null, NOW);
  return JSON.stringify(m.data) === JSON.stringify({ type: 'plan', planId: PLAN, userId: ERIC }) || JSON.stringify(m.data);
});
await check('no phones (muted, or Plans switched off): nothing to send', () =>
  buildPlanMessages(row({ tokens: [] }), null, NOW).length === 0 && buildPlanMessages(row({ tokens: null }), null, NOW).length === 0 || 'sent something');
await check('the sender\'s photo rides along, and only when there is one', () => {
  const [a] = buildPlanMessages(row(), 'https://den.test/face', NOW);
  const [b] = buildPlanMessages(row(), null, NOW);
  return (a.richContent?.image === 'https://den.test/face' && !('richContent' in b)) || JSON.stringify([a, b]);
});
const ttl = (starts_at, now = NOW) => buildPlanMessages(row({ starts_at }), null, now)[0].ttl;
await check('expires after 30 minutes', () => ttl(TONIGHT) === 1800 || ttl(TONIGHT));
await check('...also when it starts in 5 seconds: a slow phone still hears about it', () => {
  const t = ttl(TONIGHT, new Date('2026-12-22T18:59:55-05:00'));
  return t === 1800 || t;
});
await check('...and when it has already started', () => {
  const t = ttl(TONIGHT, new Date('2026-12-22T19:20:00-05:00'));
  return t === 1800 || t;
});

await check('a time zone only the database knows: that ping is skipped, nothing crashes', () => {
  const m = buildPlanMessages(row({ time_zone: 'posix/America/Toronto' }), null, NOW);
  return m.length === 0 || JSON.stringify(m);
});

// --- status pings and plan pings in one run ---------------------------------------------
await check('one kind failing: the other kind\'s pings, and any it had already claimed, still go', async () => {
  const pings = [];
  const failed = await gather(pings, {
    status: async (add) => { add(['s1']); throw new Error('database said no'); },
    plans: async (add) => { add(['p1']); },
  });
  return (JSON.stringify(pings) === '[["s1"],["p1"]]' && JSON.stringify(failed) === '["status: database said no"]') || JSON.stringify({ pings, failed });
});
await check('...the other way round too', async () => {
  const pings = [];
  const failed = await gather(pings, {
    status: async (add) => { add(['s1']); },
    plans: async () => { throw new Error('not there yet'); },
  });
  return (JSON.stringify(pings) === '[["s1"]]' && failed.length === 1) || JSON.stringify({ pings, failed });
});

// ---------------------------------------------------------------------
const fails = results.filter((r) => r.verdict === 'FAIL').length;
for (const r of results) console.log(`${r.verdict}  ${String(r.n).padStart(2)}  ${r.label}${r.details ? `\n          → ${r.details}` : ''}`);
console.log(fails === 0 ? `\nPASS  all ${results.length} checks` : `\nFAIL  ${fails} of ${results.length} checks failed`);
process.exitCode = fails === 0 ? 0 : 1;
