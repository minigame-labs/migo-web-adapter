import { reportException } from "./report.js";
import DOMException from "./dom-exception.js";
import { Event } from "./events.js";
import { AT_TARGET, BUBBLING_PHASE, CAPTURING_PHASE, NONE, stateOf } from "./event-state.js";
import { anyShadow, containingShadow, hostOf, retarget, rootOf, slotOf } from "./shadow-tree.js";

// EventTarget (DOM 2.7) and its dispatch (DOM 2.9). An event dispatched at a target travels the path of the target and its
// ancestors -- for an element its parents, then the document and the window -- in two passes: down it, through each one's
// capture listeners, and back up through the rest, the target's included; an event that does not bubble makes only the
// target's turn on the way back. `eventPhase`, `currentTarget` and `composedPath()` say where it is; `stopPropagation()`
// ends the trip after the node it is called on, `stopImmediatePropagation()` before the next listener; a listener added
// `passive` cannot cancel it. Listeners are kept by type, in the order added, as (listener, capture) pairs: the same
// function added once for each of the two passes is two listeners.
//
// What the options argument of addEventListener carries is all here: `capture` (or a boolean in its place), `once`,
// `passive` and `signal` (a listener that goes away with an AbortController). A listener may be a function or an object
// with `handleEvent`.
//
// A node's parent in the path is `_eventParent(event)`: its `parentNode`, unless the node says otherwise (a document's is the
// window, a screen no page attached has <body>). The window is an EventTarget of its own that stands for the global
// object (`_eventSelf`), registered with setWindowTarget.
//
// An event may be a plain object -- the adapter's protocol events are -- and is dispatched as one: it gets `target`,
// `currentTarget` and `eventPhase` as properties, and a listener's `preventDefault()` is its own.

let windowTarget = null;

/// The EventTarget that stands for the window, where a document's events go on to.
export function setWindowTarget(target) {
  windowTarget = target;
}
export const getWindowTarget = () => windowTarget;

function flatten(options) {
  if (options !== null && typeof options === "object") {
    return { capture: !!options.capture, once: !!options.once, passive: !!options.passive, signal: options.signal };
  }
  return { capture: !!options, once: false, passive: false, signal: undefined };
}

const isListener = (listener) => typeof listener === "function" || (listener !== null && typeof listener === "object" && typeof listener.handleEvent === "function");

export default class EventTarget {
  constructor() {
    this._listeners = Object.create(null);
  }

  addEventListener(type, listener, options) {
    if (!isListener(listener)) return;
    const { capture, once, passive, signal } = flatten(options);
    if (signal && signal.aborted) return;
    type = String(type);
    const store = this._listeners || (this._listeners = Object.create(null));
    const list = store[type] || (store[type] = []);
    for (let i = 0; i < list.length; i++) if (list[i].listener === listener && list[i].capture === capture) return;
    list.push({ listener, capture, once, passive });
    if (signal && typeof signal.addEventListener === "function") {
      signal.addEventListener("abort", () => this.removeEventListener(type, listener, capture));
    }
  }

  removeEventListener(type, listener, options) {
    const list = this._listeners && this._listeners[String(type)];
    if (!list) return;
    const { capture } = flatten(options);
    for (let i = 0; i < list.length; i++) {
      if (list[i].listener === listener && list[i].capture === capture) { list.splice(i, 1); return; }
    }
  }

  // The node an event goes to next after this one (DOM "get the parent").
  _eventParent() {
    return this.parentNode || null;
  }

  // This node's turn in a dispatch: its listeners of the event's type that the pass runs -- the capture ones going down, the
  // others coming back up -- each called with the node as `this`. A host object that has listeners of its own (the runtime's
  // canvas) replaces this with the way it runs them.
  _runListeners(event, state, capturing, self) {
    const list = this._listeners && this._listeners[event.type];
    // A node that hears `mousewheel`, the name the wheel had before the standard, and not `wheel` is told under it, as
    // Chromium tells it.
    if (event.type === "wheel" && event.isTrusted && !(list && list.length > 0) && typeof self.onwheel !== "function") {
      event.type = "mousewheel";
      try { this._runListeners(event, state, capturing, self); } finally { event.type = "wheel"; }
      return;
    }
    // And one that hears the end of an animation under its older name alone (DOM 2.9, "inner invoke").
    const older = event.isTrusted ? OLDER_NAMES[event.type] : undefined;
    if (older !== undefined && !(list && list.length > 0)) {
      const { type } = event;
      event.type = older;
      try { this._runListeners(event, state, capturing, self); } finally { event.type = type; }
      return;
    }
    if (list && list.length > 0) this._callListeners(list, event, state, capturing, self);
    // The `on<type>` property of the window and of a document is the last of the listeners of the pass that is not capturing.
    if (!capturing && !state.stopImmediate && typeof this._runHandler === "function") this._runHandler(event, self);
  }

  _callListeners(list, event, state, capturing, self) {
    // Iterate over a copy: a listener may add or remove during dispatch.
    const snapshot = list.slice();
    for (let i = 0; i < snapshot.length; i++) {
      const entry = snapshot[i];
      // A listener removed by an earlier one in this dispatch is not called.
      if (list.indexOf(entry) === -1) continue;
      if (entry.capture !== capturing) continue;
      if (entry.once) this.removeEventListener(event.type, entry.listener, entry.capture);
      state.passive = entry.passive;
      try {
        if (typeof entry.listener === "function") entry.listener.call(self, event);
        else entry.listener.handleEvent(event);
      } catch (e) {
        // A listener throwing does not stop the others, and what it threw is reported (HTML's "report the
        // exception"): the game's onError hears it, as a page's window.onerror would. It was only logged, so a game
        // whose listener failed looked, to everything that watches for errors, like a game that had none.
        this._reportException(e);
      }
      state.passive = false;
      if (state.stopImmediate) break;
    }
  }

  dispatchEvent(event) {
    if (event === null || typeof event !== "object" || !event.type) return false;
    const state = stateOf(event);
    if (state.dispatching) throw new DOMException("The event is already being dispatched.", "InvalidStateError");
    const self = this._eventSelf || this;
    // What each node of the path is told the target is, where a shadow tree is on the way.
    const told = anyShadow() ? [] : null;
    const path = told === null ? pathFrom(this, event) : shadowPath(this, event, state, told);
    if (path.length === 0) return !event.defaultPrevented;
    state.dispatching = true;
    state.path = path.map((node) => node._eventSelf || node);
    event.target = self;
    try {
      // Down the path to the target, then back up it.
      for (let i = path.length - 1; i >= 0; i--) {
        if (told !== null) tell(event, told[i]);
        invoke(path[i], event, state, isTarget(told, i) ? AT_TARGET : CAPTURING_PHASE, true);
      }
      for (let i = 0; i < path.length; i++) {
        const at = isTarget(told, i);
        if (!at && !event.bubbles) {
          if (told === null) break;
          continue;
        }
        if (told !== null) tell(event, told[i]);
        invoke(path[i], event, state, at ? AT_TARGET : BUBBLING_PHASE, false);
      }
      if (told !== null) forget(event, told[told.length - 1]);
    } finally {
      state.dispatching = false;
      state.phase = NONE;
      state.path = null;
      state.stop = false;
      state.stopImmediate = false;
      state.passive = false;
      event.currentTarget = null;
      if (!(event instanceof Event)) event.eventPhase = NONE;
    }
    return !event.defaultPrevented;
  }

  // Where an exception thrown by one of this target's listeners goes: the game's, unless the target lives somewhere
  // else -- a worker's global object reports its own (worker.js).
  _reportException(error) {
    reportException(error);
  }
}

const OLDER_NAMES = {
  __proto__: null, animationstart: "webkitAnimationStart", animationiteration: "webkitAnimationIteration", animationend: "webkitAnimationEnd",
  transitionend: "webkitTransitionEnd",
};

// The nodes an event at `target` passes through, from it up.
function pathFrom(target, event) {
  const path = [];
  for (let node = target; node && path.length < 4096; node = above(node, event)) path.push(node);
  return path;
}

const above = (node, event) => (typeof node._eventParent === "function" ? node._eventParent(event) : node.parentNode || null);

// The same with shadow trees (DOM 2.9): from a node assigned to a slot through the slot, and from the root of a shadow tree
// to its host -- the root the target is in, only for a `composed` event, as what the runtime makes of the user's input is.
// `told` takes what the listeners at each node are told: the target and the related target, each as the host of the tree
// that hides it from the node. An event whose two are the same to a node (a pointer that moved within a component) does
// not reach it.
function shadowPath(target, event, state, told) {
  const relatedTarget = event.relatedTarget ?? null;
  const composed = event.composed === undefined ? state.trusted : event.composed;
  const root = rootOf(target);
  const path = [];
  let to = target;
  let related = retarget(relatedTarget, target);
  if (related === target && relatedTarget !== target) return path;
  for (let node = target; node && path.length < 4096;) {
    path.push(node);
    told.push({ target: to, related });
    const host = hostOf(node);
    const next = slotOf(node) || (host === null ? above(node, event) : composed || node !== root ? host : null);
    if (!next) break;
    const seen = retarget(target, next);
    related = retarget(relatedTarget, next);
    if (seen !== to && seen === related) break;
    to = seen;
    node = next;
  }
  return path;
}

const isTarget = (told, i) => i === 0 || (told !== null && told[i].target !== told[i - 1].target);

function tell(event, { target, related }) {
  event.target = target._eventSelf || target;
  if (related !== null) event.relatedTarget = related;
}

// After the dispatch an event keeps what the last node was told, but nothing that is in a shadow tree.
function forget(event, last) {
  const hidden = containingShadow(last.target) !== null || containingShadow(last.related) !== null;
  tell(event, last);
  if (!hidden) return;
  event.target = null;
  if (last.related !== null) event.relatedTarget = null;
}

/// The `on<type>` property of `owner` -- the window or a document, which have these as plain properties a page sets -- run for
/// `event` as HTML runs an event handler: with the event, and what it returns cancels it when it is false; the window's `onerror`
/// is called with (message, filename, lineno, colno, error) and cancels the event when it returns true. What it throws is
/// reported, and the rest of the dispatch goes on.
export function runEventHandler(owner, event) {
  const handler = owner["on" + event.type];
  if (typeof handler !== "function") return;
  const errorArguments = owner === globalThis && event.type === "error" && typeof event.lineno === "number" && "message" in event;
  try {
    const result = errorArguments ? handler.call(owner, event.message, event.filename, event.lineno, event.colno, event.error) : handler.call(owner, event);
    if ((errorArguments ? result === true : result === false) && typeof event.preventDefault === "function") event.preventDefault();
  } catch (error) {
    reportException(error);
  }
}

// The event whose listeners are running, `undefined` outside a dispatch: the window's `event` (window-attributes.js).
let currentEvent;
export const getCurrentEvent = () => currentEvent;

function invoke(node, event, state, phase, capturing) {
  if (state.stop || typeof node._runListeners !== "function") return;
  const self = node._eventSelf || node;
  event.currentTarget = self;
  state.phase = phase;
  // An Event answers for its phase from the state; a plain object is given the number.
  if (!(event instanceof Event)) event.eventPhase = phase;
  // DOM's "inner invoke": the window's current event is this one while the node's listeners run, then the one before.
  const outer = currentEvent;
  currentEvent = event;
  try {
    node._runListeners(event, state, capturing, self);
  } finally {
    currentEvent = outer;
  }
}
