// Words for the roommate detail screen.

// Poke (2026-12-18): the outline button. Replaced the old pretend "Nudge when awake / Say hi"
// button, which never sent anything. A poke really arrives: loud, or silently if they're asleep
// or in quiet hours (the server decides, see src/lib/poke.ts).
export const pokeCopy = {
  button: 'Poke',
  screenReader: (name: string) => `Poke ${name}`,
  sent: (name: string) => `Booped ${name}.`,
  failed: (name: string) => `Couldn't boop ${name}. Try again.`,
  offline: "You're offline. The boop will have to wait.",
};

// Plans don't exist yet, so this button just says so, nicely.
export const planSoonToast = 'plans are coming soon. hold that thought';

// Someone with no calendar rows (never connected one, or nothing shared this week).
// On my own page there's a button straight to Profile → Calendar.
export const noCalendarCopy = {
  title: 'No calendar yet.',
  theirs: (name: string) => `When ${name} connects one, their week shows up here.`,
  mine: 'Connect yours and your week shows up here for the suite.',
  connect: 'Connect calendar',
};
