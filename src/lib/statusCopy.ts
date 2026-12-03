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
export type DurationKey = '30m' | '1h' | 'tonight' | 'custom';

export const durations: { key: DurationKey; chip: string; lead: string; word: string }[] = [
  { key: '30m', chip: '30 min', lead: 'for', word: '30 min' },
  { key: '1h', chip: '1 hour', lead: 'for', word: 'an hour' },
  { key: 'tonight', chip: 'Tonight', lead: 'for', word: 'the night' },
  // A real time picker for Custom comes in a later step.
  { key: 'custom', chip: 'Custom', lead: 'for', word: 'a while' },
];

export const durationInfo = (key: DurationKey) => durations.find((d) => d.key === key) ?? durations[1];

// The small line under my status on the home card, e.g. "until 10:42 pm".
export function noteFor(duration: DurationKey, now = new Date()): string {
  switch (duration) {
    case '30m':
      return `until ${formatTime(addMinutes(now, 30))}`;
    case '1h':
      return `until ${formatTime(addMinutes(now, 60))}`;
    case 'tonight':
      return 'for the night';
    case 'custom':
      return 'for a while';
  }
}

const addMinutes = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);

// 22:05 → "10:05 pm" (lowercase, to match the rest of the app's copy)
function formatTime(date: Date): string {
  const h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}
