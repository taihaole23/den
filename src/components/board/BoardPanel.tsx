// Desktop board: the right-hand panel. A raised, rounded sheet holding:
//   top:    the List / Calendar / Map / Settings switcher, and the + menu on the right
//   below:  whatever page is open (the tabs navigator, passed in as children)
//   bottom: toasts (passed in as `overlay`), so they sit inside the panel, not across the window
//
// The panel is the app's soft grey on a slightly darker page, so every screen inside it keeps
// its usual white cards on grey.
//
// It's always in the tree, at every width: only its look and the bar depend on `board`. That
// keeps the tabs navigator in the same spot, so React never rebuilds it when the window is
// resized across the breakpoint, and you stay on the page you were on.
//
// Also remembers which tab it last showed (src/lib/boardPanelTab.ts), so closing a roommate's
// page brings that tab back.

import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { usePathname } from 'expo-router';

import { READING_WIDTH } from '../../lib/boardLayout';
import { isPanelTab, rememberPanelTab } from '../../lib/boardPanelTab';
import { colors, radius, shadow, space } from '../../theme';
import { PlusButton } from '../home/PlusButton';
import { PlusMenu } from '../home/PlusMenu';
import { usePlusMenu } from '../home/usePlusMenu';
import { BoardTabSwitcher } from './BoardTabSwitcher';

type Props = { board: boolean; children: ReactNode; overlay?: ReactNode };

export function BoardPanel({ board, children, overlay }: Props) {
  const pathname = usePathname();
  const { width: windowWidth } = useWindowDimensions();
  const { open: menuOpen, anchor: menuAnchor, plusRef, toggle: toggleMenu, closeMenu, items: menuItems } =
    usePlusMenu();

  useEffect(() => {
    if (board && isPanelTab(pathname)) rememberPanelTab(pathname);
  }, [board, pathname]);

  // The menu lines its right edge up with the + button's right edge.
  const menuEdge = menuAnchor ? Math.max(space.lg, windowWidth - menuAnchor.x - menuAnchor.width) : space.lg;

  // The phone apps never get the board, so they get exactly the tree they always had.
  if (Platform.OS !== 'web') {
    return (
      <>
        {children}
        {overlay}
      </>
    );
  }

  return (
    <View style={board ? styles.panel : styles.page}>
      {board && (
        <View style={styles.bar}>
          <BoardTabSwitcher />
          <View ref={plusRef} collapsable={false} style={styles.plusHolder}>
            <PlusButton open={menuOpen} onPress={toggleMenu} />
          </View>
        </View>
      )}
      <View style={styles.page}>{children}</View>
      {overlay}

      {board && (
        <PlusMenu open={menuOpen} anchor={menuAnchor} edge={menuEdge} items={menuItems} onClose={closeMenu} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    marginVertical: space.lg,
    marginRight: space.lg,
    backgroundColor: colors.background,
    borderRadius: radius.cardLg,
    overflow: 'hidden',
    ...shadow.floating,
  },
  bar: {
    // Same width as the centred pages below, so the switcher and + sit over the page's edges.
    width: '100%',
    maxWidth: READING_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingTop: space.lg + 4,
    paddingHorizontal: 20, // lines up with the pages' own side padding
  },
  plusHolder: {
    padding: space.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  page: {
    flex: 1,
  },
});
