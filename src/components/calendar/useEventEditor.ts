// Changing my own events from a week view: the phone's sheet (src/app/week/[id].tsx) and the
// desktop board's Calendar tab (src/components/board/BoardCalendar.tsx) both use this.
//
//   const editor = useEventEditor(loaded, toast.show, now);
//   editor.rows          → the loaded rows with my edits laid over them
//   editor.start(id)     → opens the edit sheet for that event
//   editor.sheet         → null, or everything <EventSheet {...editor.sheet} /> needs
//   editor.close()       → slides the sheet away
//
// A change shows at once and saves in the background. If the save fails it goes back.

import { useCallback, useRef, useState } from 'react';

import { editEvent, removeEvent, restoreEvent } from '../../lib/calendar/events';
import { timeRange } from '../../lib/calendar/schedule';
import type { CalendarEventRow } from '../../lib/calendar/types';
import { calendarCopy as copy, dayHeading } from '../../lib/calendarCopy';
import * as Haptics from '../../lib/haptics';
import type { SheetHandle } from '../Sheet';
import type { EventPatch } from './EventSheet';

export function useEventEditor(loaded: CalendarEventRow[] | null, say: (line: string) => void, now: Date) {
  // My edits made here, laid over the loaded rows until the page next loads them.
  const [edits, setEdits] = useState<Record<string, Partial<CalendarEventRow>>>({});
  const rows = loaded?.map((r) => (edits[r.id] ? { ...r, ...edits[r.id] } : r)) ?? null;

  // The event in the edit sheet, while it's open (kept until it has slid away).
  const [editing, setEditing] = useState<CalendarEventRow | null>(null);
  const ref = useRef<SheetHandle>(null);
  const close = useCallback(() => ref.current?.close(), []);

  // Shows the change at once, then saves it; if the save fails, puts the row back.
  const change = async (row: CalendarEventRow, patch: Partial<CalendarEventRow>, save: () => Promise<boolean>, done: string) => {
    close();
    const before = edits[row.id];
    setEdits((all) => ({ ...all, [row.id]: { ...all[row.id], ...patch } }));
    if (await save()) {
      say(done);
    } else {
      setEdits((all) => ({ ...all, [row.id]: before ?? {} }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      say(copy.saveFailed);
    }
  };

  const sheet = editing && {
    ref,
    row: editing,
    when: `${dayHeading(new Date(editing.starts_at), now)} · ${timeRange(editing)}`,
    onSave: (patch: EventPatch | null) => {
      if (!patch) return close();
      void change(editing, patch, () => editEvent(editing.id, patch), copy.saved);
    },
    onHide: () => void change(editing, { removed: true }, () => removeEvent(editing.id), copy.hiddenDone),
    onShow: () => void change(editing, { removed: false }, () => restoreEvent(editing.id), copy.shownDone),
    onClosed: () => setEditing(null),
  };

  const start = (id: string) => {
    const row = rows?.find((r) => r.id === id);
    if (row) setEditing(row);
  };

  return { rows, start, sheet, close };
}
