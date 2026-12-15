// What an event carries while it is dispatched, and the flags DOM keeps on it (DOM 2.2, 2.9): the phase, the path it travels,
// whether a listener stopped it, whether it is running a passive listener, and whether it came from the user agent. Kept
// beside the event, not on it: an event may be a plain object a runtime built (the adapter's own protocol events are), and a
// listener must not see, or be able to set, these as properties of it.

export const NONE = 0;
export const CAPTURING_PHASE = 1;
export const AT_TARGET = 2;
export const BUBBLING_PHASE = 3;

const states = new WeakMap();

/// The state of `event`, made on first use.
export function stateOf(event) {
  let state = states.get(event);
  if (state === undefined) {
    state = { dispatching: false, phase: NONE, path: null, stop: false, stopImmediate: false, passive: false, trusted: false };
    states.set(event, state);
  }
  return state;
}

/// The state of `event` when it has one.
export const peekState = (event) => states.get(event);

/// An event the runtime made from what the user did: its `isTrusted` is true, as a user agent's events are.
export function markTrusted(event) {
  stateOf(event).trusted = true;
  return event;
}
