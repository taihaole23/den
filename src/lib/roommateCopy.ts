// Words for the roommate detail screen.
//
// The "nudge" button depends on what they're up to: you can't wait for Sam to
// wake up if Sam is already awake. (No real notification is sent yet.)

import type { StatusKey } from '../theme';

type Nudge = {
  button: string;
  toast: (name: string) => string;
};

export const nudgeCopy: Record<StatusKey, Nudge> = {
  sleeping: { button: 'Nudge when awake', toast: (n) => `we'll poke you when ${n}'s up` },
  studying: { button: 'Nudge when free', toast: (n) => `we'll poke you when ${n}'s done studying` },
  guests: { button: 'Nudge when free', toast: (n) => `we'll poke you once ${n}'s guests head out` },
  out: { button: 'Nudge when back', toast: (n) => `we'll poke you when ${n}'s back` },
  home: { button: 'Say hi', toast: (n) => `waved at ${n}. they'll see it soon` },
  hang: { button: "I'm down too", toast: (n) => `told ${n} you're down. go hang` },
};

// Plans don't exist yet, so this button just says so, nicely.
export const planSoonToast = 'plans are coming soon. hold that thought';
