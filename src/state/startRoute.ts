// "Where should I be right now?" The one rule the whole app uses:
//
//   signed out             → Welcome            /onboarding
//   signed in, no profile  → Profile            /onboarding/profile
//   profile, no suite      → Find your suite    /onboarding/suite
//   all set                → Home               /
//
// Used by the tabs (src/app/(tabs)/_layout.tsx), which redirect before drawing
// anything, and by the sign-in code screen, to know where to go next.
// `loading` means we're still checking (usually only the first moment after signing in,
// since the copies saved on the device answer instantly when the app opens).

import { useMyProfile } from './MyStatus';
import { useSession } from './Session';
import { useSuite } from './Suite';

export type StartHref = '/onboarding' | '/onboarding/profile' | '/onboarding/suite' | '/';
export type StartRoute = { loading: true } | { loading: false; href: StartHref };

export function useStartRoute(): StartRoute {
  const { userId } = useSession();
  const { savedProfile, profileChecked } = useMyProfile();
  const { savedSuite, suiteChecked } = useSuite();

  if (!userId) return { loading: false, href: '/onboarding' };
  if (!profileChecked || !suiteChecked) return { loading: true };
  if (!savedProfile) return { loading: false, href: '/onboarding/profile' };
  if (!savedSuite) return { loading: false, href: '/onboarding/suite' };
  return { loading: false, href: '/' };
}
