// The one toast plans use, drawn above every screen (src/app/_layout.tsx): "You're in. Eric will
// know" comes after the plan sheet has slid away, so it can't live inside that sheet.

import { useIsBoard } from '../../lib/useIsBoard';
import { usePlans } from '../../state/Plans';
import { useIslandClearance } from '../IslandTabBar';
import { Toast } from '../Toast';

// The desktop board has no island, so the toast would sit right on top of a sheet's buttons.
const ABOVE_BUTTONS = 96;

export function PlansToast() {
  const { toast } = usePlans();
  const islandClearance = useIslandClearance();
  const bottom = useIsBoard() ? ABOVE_BUTTONS : islandClearance;
  return <Toast toast={toast.current} bottom={bottom} onDismiss={toast.hide} />;
}
