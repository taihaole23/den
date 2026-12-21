// The shapes calendar data takes, from a stored row to what the roommate page draws.

// What an event means for being free. Team = a group thing (practice, club, group project).
export type EventKind = 'busy' | 'free' | 'team';

// The tags in the Tomorrow list: event kinds, plus den. plans.
export type BlockKind = EventKind | 'plan';

// How much of one phone calendar is shared with the suite.
export type CalendarMode = 'off' | 'titles' | 'busy' | 'team';

// One row of the calendar_events table.
export type CalendarEventRow = {
  id: string;
  user_id: string;
  calendar_key: string; // which phone calendar it came from
  source_key: string; // which event on the phone (stays the same between imports)
  starts_at: string; // ISO timestamp
  ends_at: string;
  title: string | null; // null when the calendar is shared as "Busy" only
  kind: EventKind;
  title_override: string | null; // the user's rename in den. (imports never touch it)
  kind_override: EventKind | null; // the user's Busy / Free / Team pick in den.
  removed: boolean; // removed in den.; kept so the next import doesn't bring it back
};

// One line of the Tomorrow list.
export type TimeBlock = {
  time: string; // "10:00", shown as-is
  title: string;
  kind: BlockKind;
};

// Monday → Sunday, 7 entries each, true = free.
export type WeekGrid = { am: boolean[]; pm: boolean[]; eve: boolean[] };
