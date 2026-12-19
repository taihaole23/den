// The words for pings: the "know who's home." card on Home (src/components/home/PingsCard.tsx),
// and the toast when a tapped ping can't be opened.

export const pingsCardCopy = {
  // Ask: notifications not allowed yet, and Android can still ask.
  askTitle: "know who's home.",
  askLine: 'Get a ping when a roommate changes their status. Never about your own.',
  turnOn: 'Turn on',
  notNow: 'Not now',

  // The little pretend ping inside the card. Uses a real roommate's name when there is one.
  previewTime: 'now',
  previewTitle: (name: string | undefined) => (name ? `${name}'s home.` : 'Your roommate is home.'),
  previewLine: 'Go say hi.',

  // Blocked: Android won't ask again, so only the phone's settings can turn pings on.
  blockedTitle: 'pings are off.',
  blockedLine: "Your phone has den.'s notifications switched off. Flip them on in settings.",
  openSettings: 'Open settings',

  // On: shown for a moment after saying yes, then the card fades away.
  onTitle: "You're on.",
  onLine: 'Quiet while you sleep.',
};

// Tapping a ping (src/components/PingTapOpener.tsx). True whether the roommate has left the suite
// or the ping was meant for another account on this phone (den. can't tell those apart).
export const pingTapCopy = {
  notInSuite: "Can't open that one. They're not in your suite.",
};
