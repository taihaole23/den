// Tests for invite links and reading a code out of a link or QR (src/lib/inviteLink.ts).
//
// Run it:  node scripts/test-invite-link.mts
//   → every line should say PASS.
//
// (Node 22.18+ runs TypeScript files directly, which is why this ends in .mts.)

import { inviteLink, parseInviteCode } from '../src/lib/inviteLink.ts';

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

console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
