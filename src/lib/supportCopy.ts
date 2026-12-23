// The words for Settings → help and about, the Help page (src/app/help.tsx), the Open source
// page (src/app/licenses.tsx), and the line under Welcome's buttons.

export type EmailKind = 'feedback' | 'bug' | 'report';

// What the email draft starts with.
export const emailCopy: Record<EmailKind, { subject: string; prompt: string }> = {
  feedback: { subject: 'den. feedback', prompt: "Here's a thought:" },
  bug: { subject: 'Something broke in den.', prompt: 'What happened, and what you were doing just before:' },
  report: {
    subject: 'Reporting someone in den.',
    prompt: "Who it's about, your suite's name, and what happened (a screenshot helps):",
  },
};

export const helpCopy = {
  title: 'help.',
  rowTitle: 'Help and feedback',
  rowSubtitle: 'Ideas, bugs, or a roommate problem',

  talkLabel: 'say something',
  feedbackTitle: 'Send feedback',
  feedbackSubtitle: "What you'd change, add or bin",
  bugTitle: "Something's broken",
  bugSubtitle: 'Tell us what happened',

  peopleLabel: 'someone being awful?',
  reportTitle: 'Report someone',
  reportSubtitle: "For anything that breaks the house rules. They won't be told",
  muteNote:
    "To stop someone's pings and pokes, open their page from Home and switch on Mute. They can't tell. " +
    "Your suite's owner can also remove people.",

  addressLabel: 'or write yourself',
  copyHint: 'Copies the address',
  copied: 'Address copied.',
  noMailApp: "Couldn't open an email app, so the address is copied instead.",
  nothingWorked: (email: string) => `Email us at ${email}.`,
  footer: 'A real person reads these.',
};

export const aboutCopy = {
  privacyTitle: 'Privacy policy',
  privacySubtitle: 'What den. keeps, and who sees it',
  termsTitle: 'Terms',
  termsSubtitle: 'The house rules',
  licensesTitle: 'Open source',
  licensesSubtitle: "The free software den. is built on",
  opensBrowser: 'Opens in your browser',
  cantOpen: "Couldn't open that page.",
};

export const licensesCopy = {
  title: 'open source.',
  intro: (count: number) => `den. stands on ${count} free libraries. Thanks to everyone who made them. Tap one for its licence.`,
  mapLabel: 'the map',
  mapTitle: 'OpenFreeMap',
  mapSubtitle: '© OpenMapTiles. Data from OpenStreetMap',
  librariesLabel: 'libraries',
};
