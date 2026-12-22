// The words in the "put den. on your iPhone." popup.
//
// Used by the app's popup. The front page (site/public/index.html) is plain HTML, so it has the
// same lines typed in; scripts/test-site-pages.mts fails if the two ever differ.
//
// The steps match Safari on iOS 26: Share is the first item in the ••• menu, and
// Add to Home Screen sits just below Find on Page.

export const addToIphoneCopy = {
  title: 'put den. on your iPhone.',
  sub: 'No App Store needed. Just a few taps.',
  // Replaces `sub` when the popup was opened from an invite and the code really was copied.
  copied: (code: string) => `${code} is copied. You'll paste it in den.`,
  steps: [
    { title: 'Tap •••, then Share', line: 'No •••? Share is in the toolbar.' },
    { title: 'Tap Add to Home Screen', line: 'Scroll down a little to find it.' },
    { title: 'Tap Add', line: 'Leave “Open as Web App” on.' },
  ],
  done: 'Got it',
};
