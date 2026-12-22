// Where is this person using den.? A computer, an iPhone (Safari, the home-screen app, or some
// other browser), or Android.
//
// It matters because "Add to Home Screen" is only where our steps say it is in iPhone Safari.
// Chrome, Instagram's built-in browser and the rest are 'iphone-other': they never get steps
// that don't exist there.
//
// The front page can't use this file (it has no build step), so the same rules are written again
// in site/public/place.js. Change both; scripts/test-place.mts runs one list through the two.
//
// iPads say they are Macs, so they count as computers.
//
// No React Native imports here on purpose: the test runs it in plain Node.

export type Place = 'computer' | 'iphone-safari' | 'iphone-app' | 'iphone-other' | 'android';

// Names other iPhone browsers and apps add to their description. Most also lack "Version/" or
// "Safari/", but not all, so both are checked.
const OTHER_APPS = /CriOS|FxiOS|EdgiOS|GSA|OPiOS|OPT\/|DuckDuckGo|YaBrowser|Instagram|FBAN|FBAV|FB_IAB|Snapchat|musical_ly|Line\//;

export function placeFrom({ userAgent, standalone }: { userAgent: string; standalone: boolean }): Place {
  if (/Android/.test(userAgent)) return 'android';
  if (!/iPhone/.test(userAgent)) return 'computer';
  if (standalone) return 'iphone-app';
  const safari = /Version\//.test(userAgent) && /Safari\//.test(userAgent) && !OTHER_APPS.test(userAgent);
  return safari ? 'iphone-safari' : 'iphone-other';
}

export function getPlace(): Place {
  // Phone builds have no web page. They're Android today, and need none of the iPhone web extras.
  if (typeof document === 'undefined') return 'android';
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    matchMedia('(display-mode: standalone)').matches;
  return placeFrom({ userAgent: navigator.userAgent, standalone });
}
