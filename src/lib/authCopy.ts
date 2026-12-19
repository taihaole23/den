// The words den. says during sign-in. Short and light, never a raw error.
// Change any line here to change what the screens say.

export const sendErrorCopy = {
  tooSoon: 'Easy, tiger. You can ask for another code in a sec.',
  hourlyLimit: "We've sent a lot of codes this hour. Give it a little while and try again.",
  tooManyTries: "Whoa, that's a lot of tries. Take a breather and try again in a few minutes.",
  badEmail: "That email doesn't look quite right. Mind checking it?",
  notAllowed: "den.'s still in testing, so it can only email the team right now.",
  offline: "Can't reach den. right now. Check your connection?",
  unknown: 'Something went sideways sending your code. Try again?',
} as const;

export const checkErrorCopy = {
  wrong: "that's not it, try again.",
  tooManyTries: 'Too many guesses. Take a breather and try again in a few minutes.',
  offline: "Can't reach den. right now. Check your connection?",
  unknown: 'Something went sideways. Try that code again?',
} as const;

// "Continue with Google" on Welcome. Cancelling and double taps say nothing, so they're not here.
export const googleErrorCopy = {
  noPlayServices: "This phone can't do Google sign-in. Try email instead?",
  offline: "Can't reach den. right now. Check your connection?",
  notSetUp: "Google sign-in isn't ready yet. Use email for now?",
  unknown: 'Something went sideways with Google. Try again, or use email?',
} as const;

// Changing your email (src/app/change-email.tsx). Reuses the sign-in lines above where
// they fit, and adds the ones only an email change can hit.
export const changeEmailCopy = {
  ...sendErrorCopy,
  hourlyLimit: "We've sent a lot of emails this hour. Give it a little while and try again.",
  tooSoon: (seconds: number) => `You just asked for one. Try again in ${seconds}s.`,
  sameEmail: "That's already your email. Nothing to change!",
  taken: 'That email already has a den. account. Try a different one?',
  signedOut: "You've been signed out. Sign in again, then try that.",
} as const;

export const changeEmailHints = {
  pickIdle: "We'll send a code there to make sure it's yours. Your old email works until then.",
  codeIdle: "Can't find it? Check your spam folder.",
  resent: 'Fresh code on its way. The old one won\'t work now.',
} as const;
