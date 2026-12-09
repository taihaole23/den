import type { DeleteProblem } from './account';
import type { Member } from './members';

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
  // Back on Profile after changing your email (src/app/change-email.tsx).
  emailChanged: (email: string) => `All set. Your codes go to ${email} now.`,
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

// Settings → Profile → "Delete account" (hold to confirm; src/lib/account.ts).
// The warning shows while you hold, worked out the moment you press, from the people Home has
// loaded. The next owner is picked the same way as leaving (see leaveWarning in suiteCopy.ts):
// the first person in the list who isn't me.
export function deleteWarning(members: Member[] | null, myId: string, suiteName: string): string {
  const others = members?.filter((m) => m.id !== myId) ?? null;
  const meMember = members?.find((m) => m.id === myId);

  if (others !== null && meMember && others.length === 0) return `Gone for good, along with ${suiteName} and its list.`;
  if (others !== null && meMember?.role === 'owner') {
    return `Gone for good. ${others[0].name} becomes the owner. Your list items stay, as "Someone".`;
  }
  return 'Gone for good: your name, photo and status. Your list items stay, as "Someone".';
}

export const deleteCopy = {
  title: 'Delete account',
  hint: 'hold to confirm',
  subtitle: 'Your profile, photo and status',
  // The tap-twice version, used instead when a screen reader is on (holding is awkward there).
  screenReaderTitle: 'Delete account',
  confirmTitle: 'Tap again to delete',
  busyTitle: 'Deleting…',
  problems: {
    offline: "Can't reach den. right now. Your account's still here.",
    signedOut: "You're signed out. Sign in and try again.",
    unknown: "That didn't work. Your account's still here.",
  } satisfies Record<DeleteProblem, string>,
};
