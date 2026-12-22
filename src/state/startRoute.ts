// "Where should I be right now?" The one rule the whole app uses:
//
//   signed out             → Welcome            /onboarding
//   signed in, no profile  → Profile            /onboarding/profile
//   profile, no suite      → Find your suite    /onboarding/suite
//     …but tapped an invite link (pending invite, src/lib/pendingInvite.ts)
//                          → "Join Suite 4B?"   /join/K7Q2MX
//   all set                → Home               /
//     …but an invite link is still remembered (signed in to an account that's already in
//      a suite)            → "You're in Suite 3A" /join/K7Q2MX, once: that screen forgets it
//                            (the iPhone home-screen app skips that page and goes on to Home)
//
// Used by the tabs (src/app/(tabs)/_layout.tsx), which redirect before drawing
// anything, and by the sign-in code screen, to know where to go next.
// `loading` means we're still checking (usually only the first moment after signing in,
// since the copies saved on the device answer instantly when the app opens).

import { usePendingInvite, usePendingInviteChecked } from '../lib/pendingInvite';
import { useMyProfile } from './MyStatus';
import { useSession } from './Session';
import { useSuite } from './Suite';

export type StartHref = '/onboarding' | '/onboarding/profile' | '/onboarding/suite' | `/join/${string}` | '/';
export type StartRoute = { loading: true } | { loading: false; href: StartHref };

export function useStartRoute(): StartRoute {
  const { userId } = useSession();
  const { savedProfile, profileChecked } = useMyProfile();
  const { savedSuite, suiteChecked } = useSuite();
  const pendingInvite = usePendingInvite();
  const pendingChecked = usePendingInviteChecked();

  if (!userId) return { loading: false, href: '/onboarding' };
  if (!profileChecked || !suiteChecked) return { loading: true };
  if (!savedProfile) return { loading: false, href: '/onboarding/profile' };
  if (!pendingChecked) return { loading: true }; // a split second at most, on startup
  if (pendingInvite) return { loading: false, href: `/join/${pendingInvite}` };
  return { loading: false, href: savedSuite ? '/' : '/onboarding/suite' };
}
