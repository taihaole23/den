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

// Mute: the switch near the bottom of their page. Also den.'s "block" for pokes (Google Play
// asks for one), so keep it saying plainly what it stops.
export const muteCopy = {
  title: (name: string) => `Mute ${name}`,
  off: "No pings, pokes or plan alerts from them. They won't know",
  on: "Nothing from them reaches your phone. They can't tell",
};

// Someone with no calendar rows (never connected one, or nothing shared this week).
// On my own page there's a button straight to Profile → Calendar.
export const noCalendarCopy = {
  title: 'No calendar yet.',
  theirs: (name: string) => `When ${name} connects one, their week shows up here.`,
  mine: 'Connect yours and your week shows up here for the suite.',
  connect: 'Connect calendar',
};
