// Desktop board only: which tab the right-hand panel showed last (List, Map or Settings).
// Home has no place in the panel (Home is the left column), so whenever Home would show there,
// for example after closing a roommate's page, the panel goes back to this tab instead.
// Starts on the List (spec: the board's first screen is the shared list).

export type PanelTab = '/list' | '/map' | '/settings';

export const PANEL_TABS: readonly PanelTab[] = ['/list', '/map', '/settings'];

let last: PanelTab = '/list';

export function isPanelTab(path: string): path is PanelTab {
  return (PANEL_TABS as readonly string[]).includes(path);
}

export function rememberPanelTab(tab: PanelTab) {
  last = tab;
}

export function lastPanelTab(): PanelTab {
  return last;
}
