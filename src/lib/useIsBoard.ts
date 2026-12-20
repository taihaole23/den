// True while this window should show the desktop glance board (see boardLayout.ts).
// Re-checks whenever the window is resized, so dragging across 768px switches layouts live.

import { Platform, useWindowDimensions } from 'react-native';

import { isBoardWidth } from './boardLayout';

export function useIsBoard(): boolean {
  const { width } = useWindowDimensions();
  return isBoardWidth(Platform.OS, width);
}
