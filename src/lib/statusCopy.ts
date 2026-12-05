// Words for statuses and durations, used by the Change Status screen and the
// home card. Keeping them here means the copy stays consistent everywhere.
//
//   I'm  studying  for  an hour
//   ───  ────────  ───  ───────
//   lead   word    lead   word      (the "word" parts are the bold ones)

import type { StatusKey } from '../theme';

// ─── Statuses ───────────────────────────────────────────────────────────────
// `me` is how I say it ("I'm"), `you` is how the app says it back ("you're").
export const statusPhrases: Record<StatusKey, { me: string; you: string; word: string }> = {
  home: { me: "I'm", you: "you're", word: 'home' },
  sleeping: { me: "I'm", you: "you're", word: 'sleeping' },
  studying: { me: "I'm", you: "you're", word: 'studying' },
  guests: { me: "I've got", you: "you've got", word: 'guests over' },
  out: { me: "I'm", you: "you're", word: 'out' },
  hang: { me: "I'm", you: "you're", word: 'down to hang' },
};

// The order the chips appear on the Change Status screen.
export const statusOrder: StatusKey[] = ['home', 'sleeping', 'studying', 'guests', 'out', 'hang'];

// Chip labels. ("Guests over" here, though the small pills just say "Guests".)
export const statusChipLabels: Record<StatusKey, string> = {
  home: 'Home',
  sleeping: 'Sleeping',
  studying: 'Studying',
  guests: 'Guests over',
  out: 'Out',
  hang: 'Down to hang',
};

// ─── Durations ──────────────────────────────────────────────────────────────
export type DurationKey = 'open' | '30m' | '1h' | 'tonight' | 'custom';
type Duration = { key: DurationKey; chip: string; lead: string; word: string };

// "Until I change": no end time, never runs out. Its own full-width pill, above the timed ones.
export const untilIChange: Duration = { key: 'open', chip: 'Until I change', lead: 'until', word: 'I change it' };

// The timed ones, in a row.
export const durations: Duration[] = [
  { key: '30m', chip: '30 min', lead: 'for', word: '30 min' },
  { key: '1h', chip: '1 hour', lead: 'for', word: 'an hour' },
  { key: 'tonight', chip: 'Tonight', lead: 'for', word: 'the night' },
  // Custom's lead/word are only a fallback: the sheet says "until 11:45 pm" with the picked time.
  { key: 'custom', chip: 'Custom', lead: 'for', word: 'a while' },
];

export const durationInfo = (key: DurationKey) =>
  key === 'open' ? untilIChange : (durations.find((d) => d.key === key) ?? durations[1]);

// ─── My card, before I've ever set a status ─────────────────────────────────
export const noStatusCopy = {
  lead: (name: string) => `${name}, what's up?`,
  word: 'no status yet',
  line: 'tap change to set one',
};

// ─── My card, once my status has run out ────────────────────────────────────
// Also used, gently, when an "until I change" status is over a day old (only I see that).
export const ranOutCopy = {
  endedAt: (time: string) => `your status ran out at ${time}`,
  // The small line for the day-old check-in: "home since yesterday".
  checkIn: (word: string, since: string) => `${word} ${since}`,
  // The big question. Guests reads better the other way round.
  still: {
    home: 'still home?',
    sleeping: 'still sleeping?',
    studying: 'still studying?',
    guests: 'guests still over?',
    out: 'still out?',
    hang: 'still down to hang?',
  } satisfies Record<StatusKey, string>,
  keepGoing: 'keep going',
  // The quick picks (minutes from now). Custom opens the − / + row instead.
  options: [
    { label: '30 min', minutes: 30 },
    { label: '1 hour', minutes: 60 },
    { label: '2 hours', minutes: 120 },
  ],
  custom: 'Custom',
  until: (time: string) => `until ${time}`,
  untilTomorrow: 'tmrw', // replaces "until" in the time picker when the time is tomorrow
  set: 'Set',
  somethingElse: 'Doing something else',
};

// ─── Saving my status didn't work ───────────────────────────────────────────
// The toast after a failed save. `kept` is what's back on screen now.
export function saveFailedLine(kept: StatusView, reason: 'signedOut' | 'offline' | 'unknown'): string {
  const start = reason === 'offline' ? "couldn't reach den." : "that didn't save.";
  if (kept.kind !== 'current') return `${start} try again in a sec.`;
  // "you're still studying" / "you've still got guests over"
  const still = kept.key === 'guests' ? "you've still got" : "you're still";
  return `${start} ${still} ${statusPhrases[kept.key].word}.`;
}

// ─── A roommate's status, right now ─────────────────────────────────────────
// Statuses are never deleted from the database, so the app decides when one is
// over by comparing it with the clock:
//   - it had an end time, and that's passed ("was studying · ended 11:00 pm").
// No end time ("until I change") never runs out; the line says how old it is instead
// ("since 4:30 pm", "since yesterday", "since Tuesday"), and `openSince` says when it was set.
// (Until 2026-12-05 those went grey after 12 hours; the user chose "never" instead.)
//
//   current → coloured pill, sorted first, counts in the banner and headcount
//   none    → no status set yet: calm, no pill
//   expired → grey pill with a hollow dot, sorted last, doesn't count

// The shape of a saved status (same as SavedStatus in members.ts, written out
// here so this file only needs the clock and the words).
type StatusAt = { key: StatusKey; endsAt: string | null; note: string | null; updatedAt: string };

export type StatusView =
  | { kind: 'current'; key: StatusKey; line: string; openSince?: Date } // openSince: "until I change" only
  | { kind: 'expired'; key: StatusKey; line: string; endedAt: Date }
  | { kind: 'none'; line: string };

export function describeStatus(status: StatusAt | null, now: Date): StatusView {
  if (!status) return { kind: 'none', line: 'no status yet' };

  const { key, endsAt, note, updatedAt } = status;
  const word = statusPhrases[key].word; // "studying", "guests over"…
  const setAt = new Date(updatedAt);

  if (endsAt) {
    const end = new Date(endsAt);
    if (end <= now) return { kind: 'expired', key, line: `was ${word} · ended ${formatTime(end)}`, endedAt: end };
    return { kind: 'current', key, line: note || `until ${formatUntil(end, now)}` };
  }

  // No end time: until I change it. Never runs out; just says how old it is.
  return { kind: 'current', key, line: note || formatSince(setAt, now), openSince: setAt };
}

// How long ago something was set: "since 4:30 pm" · "since yesterday" · "since Tuesday" · "since Dec 1".
export function formatSince(date: Date, now = new Date()): string {
  const daysAgo = -daysAfter(date, now);
  if (daysAgo <= 0) return `since ${formatTime(date)}`;
  if (daysAgo === 1) return 'since yesterday';
  if (daysAgo < 7) return `since ${date.toLocaleDateString('en', { weekday: 'long' })}`;
  return `since ${date.toLocaleDateString('en', { month: 'short', day: 'numeric' })}`;
}

// How many calendar days after `now` a time falls (0 = today, 1 = tomorrow).
export function daysAfter(date: Date, now = new Date()): number {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((midnight(date) - midnight(now)) / 86_400_000);
}

// An end time, saying the day when it isn't today, so 4:35 am tomorrow never
// looks like 5 minutes from now: "4:35 am" · "4:35 am tomorrow" · "4:35 am Mon".
export function formatUntil(date: Date, now = new Date()): string {
  const days = daysAfter(date, now);
  if (days === 0) return formatTime(date);
  if (days === 1) return `${formatTime(date)} tomorrow`;
  return `${formatTime(date)} ${date.toLocaleDateString('en', { weekday: 'short' })}`;
}

// 22:05 → "10:05 pm" (lowercase, to match the rest of the app's copy)
export function formatTime(date: Date): string {
  const h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}
