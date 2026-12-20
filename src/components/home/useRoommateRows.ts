// Who to show under "Roommates", in what order, and the one-line summary (the vibe).
// Shared by Home on a phone and the desktop board's left column (src/components/board/GlanceColumn.tsx).
//
// Order: current statuses first, then "no status yet", then run-out ones at the bottom.
// Just removed someone (owner, from their page)? Their row is put back in its old spot
// (useSuite().farewells), marked `leaving`, so it can turn to dust (DustAway) before it goes.

import { describeStatus } from '../../lib/statusCopy';
import type { StatusView } from '../../lib/statusCopy';
import { getVibe } from '../../lib/suiteCopy';
import type { Present } from '../../lib/suiteCopy';
import { useNow } from '../../lib/useNow';
import type { Member } from '../../lib/members';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';

// Sort order: current statuses, then "no status yet", then run-out ones.
// (sort() keeps people in the same group in joining order.)
const RANK: Record<StatusView['kind'], number> = { current: 0, none: 1, expired: 2 };

export type RoommateRowData = { person: Member; view: StatusView; leaving: boolean };

export function useRoommateRows() {
  const { userId } = useSession();
  const { members, farewells } = useSuite();
  const now = useNow(); // ticks every minute, so statuses run out on their own

  // Everyone, plus anyone just removed, put back where they were (until their dust settles).
  const everyone = [...(members ?? [])];
  const leavingIds = new Set<string>();
  if (members) {
    for (const { member, index } of [...farewells].sort((a, b) => a.index - b.index)) {
      leavingIds.add(member.id);
      if (!everyone.some((m) => m.id === member.id)) everyone.splice(Math.min(index, everyone.length), 0, member);
    }
  }

  // Everyone but me, each with what their status means right now.
  const rows: RoommateRowData[] = everyone
    .filter((person) => person.id !== userId)
    .map((person) => ({ person, view: describeStatus(person.status, now), leaving: leavingIds.has(person.id) }))
    .sort((a, b) => RANK[a.view.kind] - RANK[b.view.kind]);
  // Only current statuses count towards the banner and the headcount (and not the person leaving).
  const present: Present[] = rows.flatMap(({ person, view, leaving }) =>
    view.kind === 'current' && !leaving ? [{ name: person.name, status: view.key }] : []
  );

  return { rows, present, vibe: getVibe(present), now };
}
