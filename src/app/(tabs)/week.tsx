// The Calendar tab, on the desktop board only: everyone's week, one person at a time
// (src/components/board/BoardCalendar.tsx).
//
// On phones and narrow windows there's no such tab: "Your week" is at the bottom of Home. So if
// this page would be on screen there (the window was made narrow, or someone opened the address),
// it goes Home instead. (/week/<id> is something else: the detailed week as a sheet.)

import { useCallback } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';

import { BoardCalendar } from '../../components/board/BoardCalendar';
import { useIsBoard } from '../../lib/useIsBoard';

export default function WeekTab() {
  const isBoard = useIsBoard();
  return isBoard ? <BoardCalendar /> : <GoHome />;
}

function GoHome() {
  const router = useRouter();
  useFocusEffect(
    useCallback(() => {
      router.navigate('/');
    }, [router])
  );
  return null;
}
