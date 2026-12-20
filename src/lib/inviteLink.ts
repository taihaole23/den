// Invite links: making one, and reading a suite code back out of anything a person might
// scan or tap.
//
//   inviteLink('K7Q2MX')  → 'https://den.ericzhong.ca/join/K7Q2MX'
//                            (the QR on the Invite screen + the "Share invite link" message)
//   parseInviteCode(text) → 'K7Q2MX', or null if it isn't a den. code
//
// One https address works everywhere: on an Android phone with den. installed it opens the
// app (Android App Links), anywhere else it opens the web version at the same address.
//
// parseInviteCode accepts:
//   https://den.ericzhong.ca/join/K7Q2MX   (today's links and QRs)
//   den://join/K7Q2MX                      (QRs made before the https links)
//   K7Q2MX                                 (a bare code)
// Spaces around it and lowercase are fine. Anything else (another website, a code that's
// not exactly 6 letters/digits) → null, which the scanner shows as "That's not a den. code."
//
// No React Native imports here on purpose: scripts/test-invite-link.mts runs it in plain Node.

export const INVITE_BASE = 'https://den.ericzhong.ca';

const CODE = /^[A-Z0-9]{6}$/;
const LINK_PREFIXES = [`${INVITE_BASE}/join/`, 'den://join/'];

export function inviteLink(code: string): string {
  return `${INVITE_BASE}/join/${code}`;
}

export function parseInviteCode(text: string): string | null {
  let rest = text.trim();
  // Compared in lowercase so "HTTPS://DEN.ERICZHONG.CA/JOIN/…" (some QR apps shout) still works.
  const prefix = LINK_PREFIXES.find((p) => rest.toLowerCase().startsWith(p));
  if (prefix) rest = rest.slice(prefix.length).replace(/\/$/, ''); // allow one trailing "/"
  const code = rest.toUpperCase();
  return CODE.test(code) ? code : null;
}
