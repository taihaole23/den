// Tests for the import merge rules (src/lib/calendar/merge.ts): what an import
// adds, changes and deletes, and that it never undoes the user's edits in den.
//
// Run it:  node scripts/test-calendar-merge.mts
//   → every line should say PASS.

import { carryEdits, googleAccounts, googleKeysToRead, hasPhoneCalendar, isLinkKey, leftoverPhoneRows, planGoogleList, withoutGoogle, remoteRowsToCompare, modeForNew, newSources, phoneKeysToRead, phoneRows, planSync, titlesToClear, toRow } from '../src/lib/calendar/merge.ts';
import type { PhoneCalendar, PhoneEvent, SourceSetting } from '../src/lib/calendar/merge.ts';
import type { CalendarEventRow } from '../src/lib/calendar/types.ts';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  const ok = a === e;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${a}, wanted ${e})`}`);
}

const at = (h: number, m = 0) => new Date(2027, 0, 13, h, m);

function phone(sourceKey: string, extra: Partial<PhoneEvent> = {}): PhoneEvent {
  return {
    sourceKey,
    calendarKey: 'school',
    title: 'Lecture',
    start: at(10),
    end: at(11),
    allDay: false,
    hasGuests: false,
    ...extra,
  };
}

// A stored row that matches phone(sourceKey) exactly with the 'titles' setting.
function stored(sourceKey: string, extra: Partial<CalendarEventRow> = {}): CalendarEventRow {
  return {
    id: `row-${sourceKey}`,
    user_id: 'u1',
    calendar_key: 'school',
    source_key: sourceKey,
    starts_at: at(10).toISOString(),
    ends_at: at(11).toISOString(),
    title: 'Lecture',
    kind: 'busy',
    title_override: null,
    kind_override: null,
    removed: false,
    ...extra,
  };
}

const source = (mode: SourceSetting['mode'], key = 'school'): SourceSetting => ({
  calendar_key: key,
  name: key,
  color: '#3DBE6A',
  mode,
});
const titles = [source('titles')];
const empty = { insert: [], update: [], remove: [] };

// ─── toRow(): one phone event → one row ───
check('toRow: off calendar → null', toRow(phone('a'), 'off'), null);
check('toRow: all-day event → null', toRow(phone('a', { allDay: true }), 'titles'), null);
check('toRow: busy mode uploads no title', toRow(phone('a'), 'busy')?.title, null);
check('toRow: titles mode keeps the title', toRow(phone('a'), 'titles')?.title, 'Lecture');
check('toRow: team mode → kind team', toRow(phone('a'), 'team')?.kind, 'team');
check('toRow: invited guests → kind team', toRow(phone('a', { hasGuests: true }), 'titles')?.kind, 'team');
check('toRow: otherwise kind busy', toRow(phone('a'), 'busy')?.kind, 'busy');

// ─── planSync(): new events ───
check(
  'new phone event → insert',
  planSync([phone('a')], titles, []),
  {
    insert: [
      {
        calendar_key: 'school',
        source_key: 'a',
        starts_at: at(10).toISOString(),
        ends_at: at(11).toISOString(),
        title: 'Lecture',
        kind: 'busy',
      },
    ],
    update: [],
    remove: [],
  },
);
check('all-day event → nowhere', planSync([phone('a', { allDay: true })], titles, []), empty);
check('event in an off calendar → nowhere', planSync([phone('a')], [source('off')], []), empty);
check('event in a calendar with no setting → nowhere', planSync([phone('a', { calendarKey: 'gym' })], titles, []), empty);

// ─── planSync(): unchanged ───
check('unchanged event → empty plan', planSync([phone('a')], titles, [stored('a')]), empty);
check(
  'same time written differently by the database (+00:00) → still unchanged',
  planSync(
    [phone('a')],
    titles,
    [stored('a', { starts_at: at(10).toISOString().replace('Z', '+00:00'), ends_at: at(11).toISOString().replace('.000Z', '+00:00') })],
  ),
  empty,
);

// ─── planSync(): untouched rows follow the phone fully ───
check(
  'untouched row whose time and title changed → update both',
  planSync([phone('a', { title: 'Lab', start: at(14), end: at(16) })], titles, [stored('a')]),
  {
    insert: [],
    update: [{ id: 'row-a', patch: { starts_at: at(14).toISOString(), ends_at: at(16).toISOString(), title: 'Lab' } }],
    remove: [],
  },
);
check(
  'patch only has the fields that changed (end time only)',
  planSync([phone('a', { end: at(12) })], titles, [stored('a')]).update,
  [{ id: 'row-a', patch: { ends_at: at(12).toISOString() } }],
);

// ─── planSync(): edits are kept ───
check(
  'edited row whose time changed → patch has times only, no title/kind',
  planSync([phone('a', { start: at(14), end: at(15) })], titles, [stored('a', { title_override: 'Gym', kind_override: 'free' })]).update,
  [{ id: 'row-a', patch: { starts_at: at(14).toISOString(), ends_at: at(15).toISOString() } }],
);
check(
  'a patch never touches the overrides or removed flag',
  planSync([phone('a', { title: 'Lab' })], titles, [stored('a', { title_override: 'Gym', kind_override: 'free', removed: true })]).update.flatMap((u) => Object.keys(u.patch)),
  ['title'],
);
check('removed row still on the phone → stays removed, no insert, no update', planSync([phone('a')], titles, [stored('a', { removed: true })]), empty);

// ─── planSync(): deletions ───
check('untouched row missing from phone → remove', planSync([], titles, [stored('a')]).remove, ['row-a']);
check('edited row missing from phone → remove', planSync([], titles, [stored('a', { title_override: 'Gym' })]).remove, ['row-a']);
check('removed (tombstone) row missing from phone → remove, no orphan', planSync([], titles, [stored('a', { removed: true })]).remove, ['row-a']);

// ─── planSync(): changing a calendar's setting ───
check(
  'calendar switched titles → busy → patch sets title null',
  planSync([phone('a')], [source('busy')], [stored('a')]).update,
  [{ id: 'row-a', patch: { title: null } }],
);
check(
  'titles → busy also clears the title on edited rows (privacy)',
  planSync([phone('a')], [source('busy')], [stored('a', { title_override: 'Gym' })]).update,
  [{ id: 'row-a', patch: { title: null } }],
);
check(
  'calendar switched titles → team → patch sets kind team',
  planSync([phone('a')], [source('team')], [stored('a')]).update,
  [{ id: 'row-a', patch: { kind: 'team' } }],
);
check('calendar switched to off → its rows removed', planSync([phone('a')], [source('off')], [stored('a')]).remove, ['row-a']);

// ─── planSync(): odd input ───
check(
  'phone lists the same event twice → inserted once',
  planSync([phone('a'), phone('a')], titles, []).insert.length,
  1,
);
check(
  'two stored rows share a source key → the extra one is removed',
  planSync([phone('a')], titles, [stored('a'), stored('a', { id: 'row-a2' })]),
  { insert: [], update: [], remove: ['row-a2'] },
);
check(
  'mix: one new, one kept, one gone',
  planSync([phone('a'), phone('b')], titles, [stored('a'), stored('c')]),
  {
    insert: [
      {
        calendar_key: 'school',
        source_key: 'b',
        starts_at: at(10).toISOString(),
        ends_at: at(11).toISOString(),
        title: 'Lecture',
        kind: 'busy',
      },
    ],
    update: [],
    remove: ['row-c'],
  },
);

// ─── Phone calendars and pasted links are kept apart ───
const phoneRow = stored('a', { id: 'row-1' });
const linkRow = stored('link:abc:event', { id: 'row-2', calendar_key: 'link:abc' });
const both = [phoneRow, linkRow];
check('isLinkKey: a pasted link', isLinkKey('link:abc'), true);
check('isLinkKey: a phone calendar', isLinkKey('7'), false);
check('phoneRows: leaves linked rows out', phoneRows(both), [phoneRow]);
check('event gone from the phone → only the phone row is removed, never the linked one', planSync([], titles, phoneRows(both)).remove, ['row-1']);
check(
  'phoneKeysToRead: shared phone calendars only (Android crashes on a "link:" key)',
  phoneKeysToRead([source('titles', '7'), source('off', '8'), source('titles', 'link:abc')]),
  ['7'],
);

// ─── Pasted links: which saved rows an import may compare (and so delete) ───
const inCal = (id: string, key: string, extra: Partial<CalendarEventRow> = {}) =>
  stored(`${key}:${id}`, { id, calendar_key: key, ...extra });
const rowA = inCal('row-a1', 'link:a');
const rowB = inCal('row-b1', 'link:b');
const phone7 = stored('p', { id: 'row-p', calendar_key: '7' });
const abOn = [source('titles', 'link:a'), source('titles', 'link:b'), source('titles', '7')];
const compared = remoteRowsToCompare([rowA, rowB, phone7], abOn, new Set(['link:a']));
check('one link works, one fails → only the working one is compared', compared, [rowA]);
check('…so only its missing events are removed', planSync([], abOn, compared).remove, ['row-a1']);
check('no link could be read → nothing is compared', remoteRowsToCompare([rowA, rowB, phone7], abOn, new Set()), []);
check(
  'a linked calendar switched to off → its rows are removed, without opening the link',
  planSync([], [source('off', 'link:a')], remoteRowsToCompare([rowA], [source('off', 'link:a')], new Set())).remove,
  ['row-a1'],
);
check(
  'a calendar removed on another device → its leftover rows are removed',
  planSync([], [], remoteRowsToCompare([rowA], [], new Set())).remove,
  ['row-a1'],
);
check(
  '…even when this import had just read it: nothing is added back',
  planSync([phone('link:a:new', { calendarKey: 'link:a' })], [], remoteRowsToCompare([rowA], [], new Set(['link:a']))),
  { insert: [], update: [], remove: ['row-a1'] },
);
check('phone rows never come back', remoteRowsToCompare([phone7], [], new Set(['7'])), []);
const nap = inCal('row-n', 'link:a', { title_override: 'Nap' });
check(
  'an edited linked event that moved → the patch holds only the times',
  planSync(
    [phone(nap.source_key, { calendarKey: 'link:a', start: at(14), end: at(15) })],
    abOn,
    remoteRowsToCompare([nap], abOn, new Set(['link:a'])),
  ),
  { insert: [], update: [{ id: 'row-n', patch: { starts_at: at(14).toISOString(), ends_at: at(15).toISOString() } }], remove: [] },
);

// ─── Switching a link to "Busy" hides names even when the link can't be read ───
const aBusy = [source('busy', 'link:a'), source('titles', 'link:b')];
check('unreadable link shared as "Busy" → its saved names go', titlesToClear([rowA, rowB, phone7], aBusy, new Set()), ['row-a1']);
check('readable link → planSync does it instead', titlesToClear([rowA], aBusy, new Set(['link:a'])), []);
check('no name saved → nothing to do', titlesToClear([inCal('row-x', 'link:a', { title: null })], aBusy, new Set()), []);

// ─── New calendars copy how I share now; ones den. already knows keep their setting ───
const onPhone = [
  { key: '7', name: 'Classes', color: '#4A90F0' },
  { key: '8', name: 'Personal', color: '#F06A9E' },
];
check('first connect → every calendar starts shared with titles', newSources(onPhone, []).map((s) => [s.calendar_key, s.mode]), [['7', 'titles'], ['8', 'titles']]);
check('a calendar already listed (even Not shared) is left alone', newSources(onPhone, [source('off', '7')]).map((s) => s.calendar_key), ['8']);
check('modeForNew: nothing listed yet → titles', modeForNew([]), 'titles');
check('modeForNew: all titles → titles', modeForNew([source('titles', '1'), source('titles', '2')]), 'titles');
check('modeForNew: all busy → busy', modeForNew([source('busy', '1'), source('busy', 'link:a')]), 'busy');
check('modeForNew: all Not shared → Not shared', modeForNew([source('off', '1'), source('off', '2')]), 'off');
check('modeForNew: mixed → what most have', modeForNew([source('off', '1'), source('titles', '2'), source('titles', '3')]), 'titles');
check('modeForNew: tie → the more private one', modeForNew([source('titles', '1'), source('busy', '2')]), 'busy');
check('modeForNew: tie with Not shared → Not shared', modeForNew([source('titles', '1'), source('off', '2')]), 'off');
check('modeForNew: team counts as titles (a new calendar is not a team one)', modeForNew([source('team', '1')]), 'titles');
check('a new phone calendar copies the current choice', newSources(onPhone, [source('busy', '7')]).map((s) => [s.calendar_key, s.mode]), [['8', 'busy']]);
check('hasPhoneCalendar: nothing listed (new, or just reset) → not connected', hasPhoneCalendar([]), false);
check('hasPhoneCalendar: only pasted links → not connected', hasPhoneCalendar([source('titles', 'link:abc')]), false);
check('hasPhoneCalendar: a phone calendar, shared or not → connected', hasPhoneCalendar([source('off', '7')]), true);

// ─── Google: its own kind ───
const gRow = inCal('row-g', 'google:g1');
check('a Google row is not a phone row', phoneRows([gRow, phone7]), [phone7]);
check('phoneKeysToRead: Google keys stay out too', phoneKeysToRead([source('titles', 'google:g1'), source('titles', '7')]), ['7']);
check('googleKeysToRead: shared ones only', googleKeysToRead([source('titles', 'google:g1'), source('off', 'google:g2'), source('titles', 'link:a')]), ['google:g1']);
check('Google could not be read → its rows are not compared', remoteRowsToCompare([gRow], [source('titles', 'google:g1')], new Set()), []);
check('Google switched to "Busy" while unreadable → names go', titlesToClear([gRow], [source('busy', 'google:g1')], new Set()), ['row-g']);
check('hasPhoneCalendar: only Google → not connected', hasPhoneCalendar([source('titles', 'google:g1')]), false);
check('no name → saved as nothing, so it shows as Busy', toRow(phone('a', { title: '' }), 'titles')?.title, null);

// ─── Google takes over from the phone's copy ───
const me = 'me@gmail.com';
const phoneCal = (key: string, name: string, account: string | null, owner: string | null): PhoneCalendar => ({ key, name, color: '#3DBE6A', account, owner });
const onThisPhone = [phoneCal('7', me, me, me), phoneCal('8', 'Club', me, 'club@group'), phoneCal('9', 'Samsung', null, 'local')];
const google = [
  { key: 'google:me', id: me, name: 'Eric', color: '#3DBE6A' },
  { key: 'google:club', id: 'club@group', name: 'Club', color: '#3DBE6A' },
  { key: 'google:new', id: 'new@group', name: 'New', color: '#3DBE6A' },
];
const before = [source('busy', '7'), source('off', '8'), source('titles', '9'), source('titles', 'link:a')];
const takeover = planGoogleList(google, onThisPhone, before, 'Me@gmail.com');
check('each calendar keeps its sharing choice (a private one stays private)', takeover.add.map((s) => [s.calendar_key, s.mode]), [['google:me', 'busy'], ['google:club', 'off'], ['google:new', 'titles']]);
check('…and only the phone copies of that account go', takeover.remove, ['7', '8']);
const settled = [...takeover.add, source('titles', '9'), source('titles', 'link:a')];
check('running it again changes nothing', planGoogleList(google, onThisPhone, settled, me), { add: [], remove: [], adopt: [] });
check('a calendar deleted on Google leaves the list', planGoogleList(google.slice(0, 2), onThisPhone, settled, me).remove, ['google:new']);
check('phone unreadable → goes by name', planGoogleList([google[1]], null, [{ ...source('off', '8'), name: 'Club' }, source('titles', '9')], me), {
  add: [{ calendar_key: 'google:club', name: 'Club', color: '#3DBE6A', mode: 'off', account: me }], remove: ['8'], adopt: [],
});
const keyOf = (id: string) => (id === me ? 'google:me' : 'google:other');
check('phone copies of the connected account are not offered again', withoutGoogle(onThisPhone, settled, [me], keyOf).map((c) => c.key), ['9']);
check('…nor, on a second phone, ones Google already covers', withoutGoogle(onThisPhone, settled, [], keyOf).map((c) => c.key), ['8', '9']);
check('leftover rows: only from phone calendars no longer listed', leftoverPhoneRows([phone7, gRow, stored('q', { calendar_key: '9' })], settled), [phone7]);

// ─── Two Google accounts ───
const school = 'me@school.edu';
const schoolCal = { key: 'google:school', id: school, name: 'School', color: '#3DBE6A' };
const inAccount = (key: string, account: string | null, mode: SourceSetting['mode'] = 'titles') => ({ ...source(mode, key), account });
const twoAccounts = [inAccount('google:me', me), inAccount('google:school', school, 'off')];
check('checking one account leaves the other account\'s calendars alone', [planGoogleList([google[0]], [], twoAccounts, me), planGoogleList([schoolCal], [], twoAccounts, school)], [{ add: [], remove: [], adopt: [] }, { add: [], remove: [], adopt: [] }]);
check('a new calendar says which account it came from', planGoogleList([google[0], google[1]], [], twoAccounts, 'Me@Gmail.com').add.map((s) => [s.calendar_key, s.account]), [['google:club', me]]);
check('a calendar both accounts have stays with the first', planGoogleList([schoolCal, google[0]], [], twoAccounts, school), { add: [], remove: [], adopt: [] });
check('listed before den. kept accounts → it gets this one', planGoogleList([google[0]], [], [inAccount('google:me', null, 'busy')], me), { add: [], remove: [], adopt: ['google:me'] });
check('…but one this account doesn\'t have is left alone', planGoogleList([google[0]], [], [inAccount('google:x', null)], me).remove, []);
check('googleAccounts: each once, in order; none for phone and links', googleAccounts([...twoAccounts, inAccount('google:club', me), inAccount('google:old', null), source('titles', '7'), source('titles', 'link:a')]), [me, school]);
check('phone copies of a second connected account are not offered either', withoutGoogle([phoneCal('5', 'School', school, 'x@group')], twoAccounts, [me, school], keyOf), []);

// ─── Edits move to Google's copy ───
const hidden = stored('old', { id: 'row-old', calendar_key: '7', removed: true, title_override: 'Shh' });
const fromGoogle = phone('google:me:x', { calendarKey: 'google:me' });
const gOn = [source('titles', 'google:me')];
const swapped = planSync([fromGoogle], gOn, [hidden]);
check('a hidden, renamed event stays hidden and renamed', carryEdits(swapped, [hidden]).carried.map((r) => [r.source_key, r.removed, r.title_override]), [['google:me:x', true, 'Shh']]);
check('…its old row still goes', swapped.remove, ['row-old']);
const other = { ...hidden, title: 'Dinner' };
check('another event at the same time does not take the edits', carryEdits(planSync([fromGoogle], gOn, [other]), [other]).carried, []);
const plain = { ...hidden, removed: false, title_override: null };
check('no edits → an ordinary new row', carryEdits(planSync([fromGoogle], gOn, [plain]), [plain]).rest.length, 1);
const twice = planSync([fromGoogle, phone('google:me:y', { calendarKey: 'google:me' })], gOn, [hidden]);
check('one edit is used once', [carryEdits(twice, [hidden]).carried.length, carryEdits(twice, [hidden]).rest.length], [1, 1]);

console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
