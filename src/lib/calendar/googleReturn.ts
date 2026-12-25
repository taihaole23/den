// Phones never leave den. to connect Google Calendar, so there's nothing to come back from.
// The website's version is googleReturn.web.ts (the bundler picks).

import type { GoogleSwap } from './googleServer';

export type GoogleReturn = { ok: true; swap: GoogleSwap } | { ok: false; reason: 'cancelled' | 'unknown' };

export const takeGoogleReturn = (_userId: string): GoogleReturn | null => null;
export const leaveForGoogle = async (_userId: string, _email?: string): Promise<boolean> => false;
