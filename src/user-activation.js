// User activation (HTML 6.4.3): whether the person playing has interacted with the page -- sticky activation, from their
// first press on -- and whether they did a moment ago -- transient activation, which lasts 5 seconds, as Chromium's
// does. The APIs a browser holds back from a page nobody has touched ask it: `navigator.vibrate` wants sticky
// activation. `navigator.userActivation` (`hasBeenActive`, `isActive`) is how a page asks itself.
//
// The activation-triggering input events are trusted ones, noted before they are dispatched: a `keydown` of a key other
// than Escape, a `mousedown`, a `pointerdown` of a mouse, a `pointerup` of anything else, and a `touchend` -- not a
// `touchstart`, so a swipe that scrolls in a browser does not activate it.

// Chromium's transient activation duration (UserActivationState's kActivationLifespan).
const TRANSIENT_ACTIVATION_DURATION = 5000;

// When the page was last activated, in performance.now() time: +Infinity until it is, -Infinity once an API has
// consumed the activation (HTML's "last activation timestamp").
let lastActivation = Infinity;
const now = () => (typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now());

function triggersActivation(event) {
  switch (event.type) {
    case "keydown": return event.key !== "Escape";
    case "mousedown": case "touchend": return true;
    case "pointerdown": return event.pointerType === "mouse";
    case "pointerup": return event.pointerType !== "mouse";
    default: return false;
  }
}

/// Called with each trusted input event the adapter is about to dispatch: one that triggers activation activates the
/// page.
export function noteActivation(event) {
  if (event && triggersActivation(event)) lastActivation = now();
}

export const hasStickyActivation = () => lastActivation !== Infinity;

export function hasTransientActivation() {
  if (!Number.isFinite(lastActivation)) return false;
  const t = now();
  return t >= lastActivation && t < lastActivation + TRANSIENT_ACTIVATION_DURATION;
}

/// HTML's "consume user activation": the transient activation is spent, the sticky one stays.
export function consumeActivation() {
  if (lastActivation !== Infinity) lastActivation = -Infinity;
}

const CONSTRUCTING = Symbol("UserActivation");

/// `navigator.userActivation`. A page cannot make one (`new UserActivation()` is an illegal constructor).
export class UserActivation {
  constructor(key) {
    if (key !== CONSTRUCTING) throw new TypeError("Failed to construct 'UserActivation': Illegal constructor");
  }

  get hasBeenActive() { return hasStickyActivation(); }

  get isActive() { return hasTransientActivation(); }

  get [Symbol.toStringTag]() { return "UserActivation"; }
}

export const userActivation = new UserActivation(CONSTRUCTING);

/// For tests: the page as it was before anyone touched it.
export function resetActivationForTests() {
  lastActivation = Infinity;
}
