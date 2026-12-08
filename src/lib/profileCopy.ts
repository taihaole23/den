// What den. says when saving your profile doesn't work. Short, light, never a raw error.
// Change any line here to change what the toast says.

export const saveErrorCopy = {
  signedOut: "You're not signed in. Head back and sign in with your email.",
  offline: "Can't reach den. right now. Check your connection and try again?",
  unknown: "Couldn't save that. Give it another tap?",
} as const;

// Settings → Profile. The little indicator next to the title, and what the toast says when
// a change didn't save (it's been put back, so the line says what you've got again).
export const editCopy = {
  saving: 'saving…',
  saved: 'saved',
  failed: (
    reason: 'signedOut' | 'offline' | 'unknown',
    what: 'name' | 'colour' | 'avatar',
    kept: { name: string } | null
  ) => {
    if (reason === 'signedOut') return "You've been signed out. Sign back in to change things.";
    if (reason === 'offline') {
      if (what === 'name' && kept) return `Can't reach den. right now, so you're still ${kept.name}.`;
      if (what === 'avatar') return "Can't reach den. right now. Your avatar's back to how it was.";
      return "Can't reach den. right now. Your colour's back to how it was.";
    }
    if (what === 'avatar') return "Couldn't save that avatar. Try again?";
    return what === 'name' ? "Couldn't save your new name. Try again?" : "Couldn't save that colour. Try again?";
  },
} as const;

// Settings → Profile → a photo that didn't make it (src/lib/avatarPhoto.ts). Your avatar
// stays as it was, so each line just says what happened.
export const photoCopy = {
  pickFailed: "Couldn't open that. Try again?",
  denied: "den. needs the camera for that. You can allow it in your phone's settings.",
  unreadable: "Couldn't open that photo. Try another one?",
  notClean: 'That photo still had hidden info in it (like where it was taken), so it stayed off den. Try another?',
  tooBig: "That photo's too big. Try another one?",
  full: "Couldn't make room for a new photo. Try again in a bit?",
  offline: "Can't reach den. right now, so your photo didn't upload.",
  signedOut: "You've been signed out. Sign back in to change things.",
  unknown: "Couldn't upload that photo. Try again?",
} as const;
