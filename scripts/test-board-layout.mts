// Tests for "should this window get the desktop board?" (src/lib/boardLayout.ts).
//
// Run it:  node scripts/test-board-layout.mts
//   → every line should say PASS.
//
// (Node 22.18+ runs TypeScript files directly, which is why this ends in .mts.)

import { BOARD_MIN_WIDTH, isBoardWidth } from '../src/lib/boardLayout.ts';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = actual === expected;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${JSON.stringify(actual)}, wanted ${JSON.stringify(expected)})`}`);
}

check('the breakpoint is 768px', BOARD_MIN_WIDTH, 768);
check('web, exactly 768 wide → board', isBoardWidth('web', 768), true);
check('web, 767 wide → phone layout', isBoardWidth('web', 767), false);
check('web, laptop 1440 wide → board', isBoardWidth('web', 1440), true);
check('android, even if very wide → phone layout', isBoardWidth('android', 1440), false);
check('ios tablet → phone layout', isBoardWidth('ios', 1024), false);

console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
