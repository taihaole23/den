// Does this window get the desktop "glance board" (who's home on the left, a panel on the right)?
//
// Only in a web browser, and only when the window is at least BOARD_MIN_WIDTH wide. Decided by
// width, not by device: a narrow browser window gets the normal phone layout, and a phone app
// (android / ios) always does, however wide the screen.
//
// No React or React Native in here, so the Node test (scripts/test-board-layout.mts) can load it.
// The hook that reads the live window size is in useIsBoard.ts.

export const BOARD_MIN_WIDTH = 768;

// On the board, pages that read like a column (List, Settings, a roommate) stop growing at this
// width and sit centred in the right panel. The panel's top bar uses the same width, so the
// switcher and the + line up with the page's edges. The Map ignores it and fills the panel.
export const READING_WIDTH = 760;

export function isBoardWidth(os: string, width: number): boolean {
  return os === 'web' && width >= BOARD_MIN_WIDTH;
}
