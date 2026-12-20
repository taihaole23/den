// Does this window get the desktop "glance board" (who's home on the left, a panel on the right)?
//
// Only in a web browser, and only when the window is at least BOARD_MIN_WIDTH wide. Decided by
// width, not by device: a narrow browser window gets the normal phone layout, and a phone app
// (android / ios) always does, however wide the screen.
//
// No React or React Native in here, so the Node test (scripts/test-board-layout.mts) can load it.
// The hook that reads the live window size is in useIsBoard.ts.

export const BOARD_MIN_WIDTH = 768;

export function isBoardWidth(os: string, width: number): boolean {
  return os === 'web' && width >= BOARD_MIN_WIDTH;
}
