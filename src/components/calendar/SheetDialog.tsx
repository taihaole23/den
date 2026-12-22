// The layer a calendar sheet sits on. On the website it adds what a keyboard or VoiceOver needs:
// focus moves into the sheet when it opens and back to where it was when it closes, and Escape
// closes it. On phones it's just a full-size box.

import { useEffect, useRef } from 'react';
import type { ComponentRef, ReactNode, RefObject } from 'react';
import { StyleSheet, View } from 'react-native';

import { IS_WEB } from '../../lib/webMotion';
import type { SheetHandle } from '../Sheet';

// Lets the page move focus here (web only; not in React Native's types).
const canFocus = (IS_WEB ? { tabIndex: -1 } : {}) as object;
const noFocusRing = (IS_WEB ? { outlineStyle: 'none' } : {}) as object;

type Props = { label: string; sheet: RefObject<SheetHandle | null>; children: ReactNode };

export function SheetDialog({ label, sheet, children }: Props) {
  const box = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (!IS_WEB) return;
    const before = document.activeElement as HTMLElement | null;
    const here = box.current as unknown as HTMLElement | null;
    // Something inside may have taken the focus already (a text box).
    if (!here?.contains(document.activeElement)) here?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') sheet.current?.close();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      before?.focus({ preventScroll: true });
    };
  }, [sheet]);

  return (
    <View ref={box} style={[StyleSheet.absoluteFill, noFocusRing]} role="dialog" aria-modal aria-label={label} {...canFocus}>
      {children}
    </View>
  );
}
