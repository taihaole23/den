// Who's in a plan, ready to draw: names, colours and photos put together with their answers.
// Host first, then everyone else in the order they joined the suite (like the roommate list).

import { planCopy } from '../../lib/planCopy';
import type { Answer, Plan } from '../../lib/plans/types';
import { useMyStatus } from '../../state/MyStatus';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';
import type { AvatarPerson } from '../Avatar';

export type PlanGuest = AvatarPerson & { id: string; answer: Answer };

export function usePlanPeople() {
  const { userId } = useSession();
  const { members } = useSuite();
  const { me } = useMyStatus();

  const personOf = (id: string): AvatarPerson => {
    if (id === userId) return me; // my latest name and colour, even mid-save
    return members?.find((m) => m.id === id) ?? { name: planCopy.someone, color: 'grey' };
  };

  // Someone whose profile hasn't loaded goes last.
  const place = (id: string) => {
    const i = members?.findIndex((m) => m.id === id) ?? -1;
    return i === -1 ? Infinity : i;
  };
  const guestsOf = (plan: Plan): PlanGuest[] => {
    const rank = (id: string) => (id === plan.hostId ? -1 : place(id));
    return [...plan.people]
      .sort((a, b) => (rank(a.userId) === rank(b.userId) ? a.userId.localeCompare(b.userId) : rank(a.userId) - rank(b.userId)))
      .map(({ userId: id, answer }) => ({ ...personOf(id), id, answer }));
  };

  return { hostName: (plan: Plan) => personOf(plan.hostId).name, guestsOf };
}
