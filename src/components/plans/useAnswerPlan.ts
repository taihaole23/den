// "I'm in" / "Can't make it", from a ticket or from the plan sheet: saves the answer, then buzzes
// and says how it went. The screen itself changes straight away (state/Plans.tsx).

import * as Haptics from '../../lib/haptics';
import { answeredToast, planProblemLine } from '../../lib/planCopy';
import type { Plan } from '../../lib/plans/types';
import { usePlans } from '../../state/Plans';
import { usePlanPeople } from './usePlanPeople';

export function useAnswerPlan() {
  const { answer, toast } = usePlans();
  const { hostName } = usePlanPeople();

  return async (plan: Plan, next: 'in' | 'no') => {
    const problem = await answer(plan.id, next);
    const { Success, Error } = Haptics.NotificationFeedbackType;
    Haptics.notificationAsync(problem ? Error : Success).catch(() => {});
    toast.show(problem ? planProblemLine(problem) : answeredToast(next, hostName(plan)));
  };
}
