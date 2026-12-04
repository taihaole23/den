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
