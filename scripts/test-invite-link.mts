// Tests for invite links and reading a code out of a link or QR (src/lib/inviteLink.ts).
//
// Run it:  node scripts/test-invite-link.mts
//   → every line should say PASS.
//
// (Node 22.18+ runs TypeScript files directly, which is why this ends in .mts.)

import { findInviteCode, inviteLink, parseInviteCode } from '../src/lib/inviteLink.ts';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)})`}`);
}

// ─── Making a link ───
check('inviteLink builds the https link', inviteLink('K7Q2MX'), 'https://den.ericzhong.ca/join/K7Q2MX');

// ─── Reading a code ───
check('full https link, lowercase code', parseInviteCode('https://den.ericzhong.ca/join/k7q2mx'), 'K7Q2MX');
check('bare code with spaces around it', parseInviteCode(' K7Q2MX '), 'K7Q2MX');
check('old den:// link (QRs made before https links)', parseInviteCode('den://join/K7Q2MX'), 'K7Q2MX');
check('padded https link', parseInviteCode('  https://den.ericzhong.ca/join/k7q2mx \n'), 'K7Q2MX');
check('https link with a trailing slash', parseInviteCode('https://den.ericzhong.ca/join/K7Q2MX/'), 'K7Q2MX');
check('address as the browser shows it (/app/join)', parseInviteCode('https://den.ericzhong.ca/app/join/K7Q2MX'), 'K7Q2MX');
check('bare lowercase code', parseInviteCode('k7q2mx'), 'K7Q2MX');

check('someone else\'s website', parseInviteCode('https://evil.com/join/K7Q2MX'), null);
check('lookalike website', parseInviteCode('https://den.ericzhong.ca.evil.com/join/K7Q2MX'), null);
check('plain http (not ours)', parseInviteCode('http://den.ericzhong.ca/join/K7Q2MX'), null);
check('wrong path on our site', parseInviteCode('https://den.ericzhong.ca/K7Q2MX'), null);
check('code too short', parseInviteCode('K7Q2M'), null);
check('code too long', parseInviteCode('K7Q2MXX'), null);
check('link with a code too long', parseInviteCode('https://den.ericzhong.ca/join/K7Q2MXX'), null);
check('symbols in the code', parseInviteCode('K7Q-2M'), null);
check('just a word', parseInviteCode('hello'), null);
check('empty', parseInviteCode(''), null);

// ─── Finding a code in whatever was pasted ───
check('paste: just the code', findInviteCode('K7Q2MX'), 'K7Q2MX');
check('paste: code with spaces, lowercase', findInviteCode(' k7q2mx '), 'K7Q2MX');
check('paste: just the link', findInviteCode('https://den.ericzhong.ca/join/K7Q2MX'), 'K7Q2MX');
check(
  'paste: the whole shared message',
  findInviteCode('Join Suite 4B on den. Code K7Q2MX, or tap: https://den.ericzhong.ca/join/K7Q2MX'),
  'K7Q2MX',
);
check('paste: the address from the browser, in a message', findInviteCode('join us https://den.ericzhong.ca/app/join/K7Q2MX ok?'), 'K7Q2MX');
check('paste: lookalike website with /app', findInviteCode('tap https://den.ericzhong.ca.evil.com/app/join/K7Q2MX'), null);
check('paste: words after the link', findInviteCode('here: https://den.ericzhong.ca/join/k7q2mx. see you!'), 'K7Q2MX');
check('paste: shouted link in a message', findInviteCode('tap HTTPS://DEN.ERICZHONG.CA/JOIN/K7Q2MX'), 'K7Q2MX');
check('paste: someone else\'s website', findInviteCode('https://evil.example/join/K7Q2MX'), null);
check('paste: lookalike website', findInviteCode('tap https://den.ericzhong.ca.evil.com/join/K7Q2MX'), null);
check('paste: link with a code too long', findInviteCode('tap https://den.ericzhong.ca/join/K7Q2MXX'), null);
check('paste: a normal sentence', findInviteCode('see you at dinner'), null);
check('paste: nothing', findInviteCode(''), null);

console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
