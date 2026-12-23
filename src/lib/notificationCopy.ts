// The words on Settings → Notifications and Quiet hours
// (src/app/notifications.tsx, src/app/quiet-hours.tsx).

import { ALL_NIGHTS } from './notificationPrefs';
import type { PrefsProblem } from './notificationPrefs';
import type { PushPermission } from './push';

export const notificationsCopy = {
  title: 'notifications.',
  rowTitle: 'Notifications',
  rowSubtitle: 'Pings, quiet hours, mutes',
  rowValue: (anyOn: boolean, permission: PushPermission | null) =>
    permission === 'ask' || permission === 'blocked' ? 'Off in phone settings' : anyOn ? 'On' : 'Off',

  // The card on top when this phone has notifications switched off.
  phoneOffTitle: 'pings are off on this phone.',
  phoneOffLine: "Your phone isn't letting den. send notifications, so nothing below reaches you.",
  phoneAskLine: "den. hasn't asked your phone yet. Turn them on and the switches below do the rest.",
  openSettings: 'Open phone settings',
  turnOn: 'Turn on',

  masterLabel: 'status pings',
  masterTitle: 'Status pings',
  masterSubtitle: 'When a roommate changes status',

  statusesLabel: 'ping me when someone is…',

  alsoLabel: 'also ping me about',
  plansTitle: 'Plans',
  plansSubtitle: "When you're asked, it moves, or someone answers",

  roommatesLabel: 'roommates',
  roommatesNote: 'mute someone without them knowing',
  muted: 'Muted',
  noRoommates: 'Nobody else here yet. Invite someone from Settings.',

  quietLabel: 'quiet',
  sleepTitle: 'Sleep time',
  sleepSubtitle: 'No status pings while you sleep. Pokes and plans are silent',
  quietTitle: 'Quiet hours',
  quietSubtitleOff: 'The same, during a set time',

  footer: 'You never get pinged about your own changes. Status pings land within about 15 seconds of someone settling on a status.',

  loadFailed: "Can't reach den. right now. These might not be your latest settings.",
  failed: (reason: PrefsProblem) =>
    reason === 'offline'
      ? "Can't reach den. right now, so that went back."
      : reason === 'signedOut'
        ? "You're signed out, so that didn't save."
        : "That didn't save, so it went back.",
};

export const quietCopy = {
  title: 'quiet hours.',
  switchTitle: 'Quiet hours',
  timeLabel: 'time',
  from: 'From',
  until: 'Until',
  daysLabel: 'days',
  daysNote: 'the night it starts',
  note: "Status pings during quiet hours are skipped, not saved for morning. Pokes and plans still land, silently.",
  zone: (zone: string | null) =>
    zone ? `Uses your phone's time zone (${zoneCity(zone)}).` : "Uses your phone's time zone.",
  keepOneNight: 'Keep at least one night, or switch quiet hours off.',
  sameTime: 'Quiet hours need to start and end at different times.',
  done: 'Done',
};

// "America/Toronto" → "Toronto", "America/Argentina/Buenos_Aires" → "Buenos Aires".
export function zoneCity(zone: string): string {
  const last = zone.split('/').pop() ?? zone;
  return last.replace(/_/g, ' ');
}

// 1380 → "11:00 pm", 0 → "12:00 am", 750 → "12:30 pm"
export function formatClock(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'am' : 'pm'}`;
}

// The buttons, Sunday first (like the design and getDay()).
export const nightLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const nightNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const nightShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// [0..6] → "every night", Sun–Thu → "school nights", Fri + Sat → "weekends", else "Mon, Wed nights".
export function describeNights(nights: number[]): string {
  const sorted = [...new Set(nights)].sort((a, b) => a - b);
  const key = sorted.join(',');
  if (key === ALL_NIGHTS.join(',')) return 'every night';
  if (key === '0,1,2,3,4') return 'school nights';
  if (key === '5,6') return 'weekends';
  if (sorted.length === 0) return 'no nights';
  if (sorted.length === 1) return `${nightNames[sorted[0]]}s`;
  return `${sorted.map((n) => nightShort[n]).join(', ')} nights`;
}

// "11:00 pm – 8:00 am · every night"
export const describeQuiet = (from: number, until: number, nights: number[]) =>
  `${formatClock(from)} – ${formatClock(until)} · ${describeNights(nights)}`;
