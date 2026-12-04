// Web-only fix for a bug in react-native-gesture-handler (3.x).
//
// When you let go of a swipe, Gesture Handler calls
// `element.releasePointerCapture(id)`. If the browser has already dropped
// that capture (for example you dragged the row far left and back), some
// browsers throw "Invalid pointer id". Gesture Handler doesn't catch that, so
// the swipe ends in a red error screen.
//
// Releasing a capture that's already gone should simply do nothing, so we
// swallow that one error. (Checking `hasPointerCapture` first isn't enough:
// the browser can still say "yes" for a pointer it has already forgotten.)
// Phones (Android / iOS) don't use this code at all.
//
// Remove this file (and its import in app/_layout.tsx) once Gesture Handler
// fixes it.

if (typeof Element !== 'undefined') {
  const release = Element.prototype.releasePointerCapture;
  Element.prototype.releasePointerCapture = function (pointerId: number) {
    try {
      release.call(this, pointerId);
    } catch (e) {
      // "Invalid pointer id" is a NotFoundError. Anything else is a real bug.
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e;
    }
  };
}

export {};
