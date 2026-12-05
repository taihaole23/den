// Turn what's typed in the time boxes ( [ 9 ] : [ 30 ] [pm] ) into the NEXT moment that
// time comes round, so it's never in the past.
//
//   readTimeBoxes('1', '00', 'am', at 11 pm)  → 1:00 am tomorrow
//   readTimeBoxes('21', '30', 'am')           → 9:30 pm (a 24-hour hour wins over am/pm)
//   readTimeBoxes('13', '75', 'pm')           → null (couldn't read it)

export type Half = 'am' | 'pm';

// The next time the clock shows hour24:minute (later today, or else tomorrow).
export function nextOccurrence(hour24: number, minute: number, now = new Date()): Date {
  const d = new Date(now);
  d.setHours(hour24, minute, 0, 0);
  if (d <= now) d.setDate(d.getDate() + 1);
  return d;
}

export function readTimeBoxes(hourText: string, minuteText: string, half: Half, now = new Date()): Date | null {
  if (!/^\d{1,2}$/.test(hourText) || !/^\d{1,2}$/.test(minuteText)) return null;
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (minute > 59 || hour > 23) return null;

  // 1–12 use the am/pm toggle; 0 and 13–23 are 24-hour times and mean just one thing.
  const hour24 = hour === 0 || hour > 12 ? hour : (hour % 12) + (half === 'pm' ? 12 : 0);
  return nextOccurrence(hour24, minute, now);
}
