// Browser-style Event classes: what content constructs, and what the adapter dispatches for the runtime's input (touch,
// pointer, mouse, wheel, keyboard), with the fields and methods engines read on a browser's.

import DOMException from "./dom-exception.js";
import { defineConstants } from "./constants.js";
import { AT_TARGET, BUBBLING_PHASE, CAPTURING_PHASE, NONE, peekState, stateOf } from "./event-state.js";
import { openPath } from "./shadow-tree.js";

// The attributes of an event are accessors on the prototype of their interface, as WebIDL has them, over what the event
// holds: `"key" in KeyboardEvent.prototype` is how a page finds out whether a browser has one, and a polyfill for one that
// has not (keyboardevent-key-polyfill) defines a read-only accessor there, which a field assigned by the constructor
// ran into. The adapter assigns them as it makes an event; a page's assignment stays too, where a browser's is ignored.
let heldBy;
export function eventAttributes(Interface, names) {
  for (const name of names.split(" ")) {
    Object.defineProperty(Interface.prototype, name, {
      configurable: true, // and enumerable, with the members of every interface (interfaces.js)
      get() { return heldBy(this)[name]; },
      set(value) { heldBy(this)[name] = value; },
    });
  }
}

export class Event {
  #held = {};
  static { heldBy = (event) => event.#held; }
  constructor(type, init = {}) {
    if (arguments.length === 0) throw new TypeError("Failed to construct 'Event': 1 argument required, but only 0 present.");
    init = init === null || init === undefined ? {} : init;
    this.type = String(type);
    this.bubbles = !!init.bubbles;
    this.cancelable = !!init.cancelable;
    this.composed = !!init.composed;
    this.target = null;
    this.currentTarget = null;
    this.timeStamp = Date.now();
    this.defaultPrevented = false;
  }
  // The phase of the dispatch the event is in (DOM 2.2): 0 before and after it, 1 going down the path, 2 at the target, 3
  // coming back up.
  get eventPhase() { const state = peekState(this); return state ? state.phase : NONE; }
  // Whether the user agent made it -- the runtime, for what the user did -- and not a script.
  get isTrusted() { const state = peekState(this); return state ? state.trusted : false; }
  // The old name of `target`.
  get srcElement() { return this.target; }
  // The nodes the event passes through, from the target to the window, while it is dispatched; none after. A closed shadow
  // tree's are told only to a listener in it.
  composedPath() { const state = peekState(this); return state && state.path ? openPath(state.path.slice(), this.currentTarget) : []; }
  // A listener added `passive` promises not to cancel the event: its preventDefault() does nothing.
  preventDefault() {
    const state = peekState(this);
    if (this.cancelable && !(state && state.passive)) this.defaultPrevented = true;
  }
  // The event goes no further than the node whose listener called it; the listeners after it on that node still run.
  stopPropagation() { stateOf(this).stop = true; }
  // The listeners after the current one on the same target are skipped, and the event goes no further.
  stopImmediatePropagation() { const state = stateOf(this); state.stop = true; state.stopImmediate = true; }
  // The old spellings: `cancelBubble = true` is stopPropagation(), and `returnValue = false` is preventDefault().
  get cancelBubble() { const state = peekState(this); return !!(state && state.stop); }
  set cancelBubble(value) { if (value) this.stopPropagation(); }
  get returnValue() { return !this.defaultPrevented; }
  set returnValue(value) { if (!value) this.preventDefault(); }
  // DOM 2's way to make an event: document.createEvent("Event"), then this, then dispatchEvent. It is initialised again
  // as a fresh event: the stop flags and the canceled flag cleared, the target forgotten. (Not while it is dispatched.)
  initEvent(type, bubbles = false, cancelable = false) {
    const state = peekState(this);
    if (state && state.dispatching) return;
    if (state) { state.stop = false; state.stopImmediate = false; }
    this.type = String(type);
    this.bubbles = !!bubbles;
    this.cancelable = !!cancelable;
    this.defaultPrevented = false;
    this.target = null;
    this.currentTarget = null;
  }
}

eventAttributes(Event, "type target currentTarget bubbles cancelable composed timeStamp defaultPrevented");

for (const [name, value] of [["NONE", NONE], ["CAPTURING_PHASE", CAPTURING_PHASE], ["AT_TARGET", AT_TARGET], ["BUBBLING_PHASE", BUBBLING_PHASE]]) {
  for (const holder of [Event, Event.prototype]) {
    Object.defineProperty(holder, name, { value, configurable: true });
  }
}

// ProgressEvent: how a page is told a load's progress. three.js's FileLoader makes one for every chunk it reads from a
// streamed body; without the constructor that load ended in a ReferenceError.
export class ProgressEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.lengthComputable = !!init.lengthComputable;
    this.loaded = Number(init.loaded) || 0;
    this.total = Number(init.total) || 0;
  }
}
eventAttributes(ProgressEvent, "lengthComputable loaded total");

// UI Events' modifier state, shared by MouseEvent and KeyboardEvent (TouchEvent has the four flags but no method).
// getModifierState(key) answers the four from their flags and the lock and other keys from the event's init
// (`modifierCapsLock`, ...), false when not given: Migo's key and pointer events carry no lock state. Ebitengine calls it
// on every mousedown and keydown, unguarded -- without it, a Go program's first click or key panicked and exited.
const MODIFIER_FLAGS = { Alt: "altKey", Control: "ctrlKey", Meta: "metaKey", Shift: "shiftKey" };
const OTHER_MODIFIERS = ["AltGraph", "CapsLock", "Fn", "FnLock", "Hyper", "NumLock", "ScrollLock", "Super", "Symbol", "SymbolLock"];
function initModifiers(event, init) {
  event.ctrlKey = !!init.ctrlKey;
  event.shiftKey = !!init.shiftKey;
  event.altKey = !!init.altKey;
  event.metaKey = !!init.metaKey;
  const others = new Set();
  for (const key of OTHER_MODIFIERS) if (init["modifier" + key]) others.add(key);
  Object.defineProperty(event, "_otherModifiers", { value: others });
}
function getModifierState(key) {
  const flag = MODIFIER_FLAGS[key];
  if (flag) return !!this[flag];
  return !!(this._otherModifiers && this._otherModifiers.has(key));
}

// UIEvent (UI Events): an event with a `view` (the window it happened in) and a `detail` (for a mouse button, the click
// count). What the input events extend; `new UIEvent` and `document.createEvent("UIEvent")` make a plain one.
export class UIEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.view = init.view !== undefined ? init.view : (typeof window === "object" ? window : null);
    this.detail = init.detail !== undefined ? Number(init.detail) || 0 : 0;
  }
  // The old number of the button or the key: 1, 2 and 3 for the main, the middle and the other button -- for a move, the one
  // held -- and a key's keyCode.
  get which() { return this._which(); }
  _which() { return 0; }
  initUIEvent(type, bubbles = false, cancelable = false, view = null, detail = 0) {
    this.initEvent(type, bubbles, cancelable);
    this.view = view;
    this.detail = Number(detail) || 0;
  }
}
eventAttributes(UIEvent, "view detail");

export class TouchEvent extends UIEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.touches = init.touches || [];
    this.targetTouches = init.targetTouches || this.touches;
    this.changedTouches = init.changedTouches || this.touches;
    this.ctrlKey = !!init.ctrlKey;
    this.shiftKey = !!init.shiftKey;
    this.altKey = !!init.altKey;
    this.metaKey = !!init.metaKey;
  }
}
eventAttributes(TouchEvent, "touches targetTouches changedTouches ctrlKey shiftKey altKey metaKey");

// Where in an element a point of the page is, or null where the layout does not know: offsets.js's `pointIn`, given by index.js,
// since the layout is made of modules that need the events.
let pointIn = () => null;
export function placeEventsWith(find) { pointIn = find; }

// A mouse event's coordinates are whole px, and so is a click's, a pointer event though it is; any other pointer event has
// what its device gives. A finger on a phone of three pixels to the px is at 123.33, and the mouse event made of it said so:
// a game that looks a tile up by `clientX` found none.
const WHOLE_POINTER_EVENTS = new Set(["click", "auxclick", "contextmenu"]);
const isWhole = (event) => !(event instanceof PointerEvent) || WHOLE_POINTER_EVENTS.has(event.type);
// The coordinate as it came, which a whole one was cut from.
const exactly = (event, axis, value) => {
  const given = heldBy(event).given?.[axis];
  return given !== undefined && Math.floor(given) === value ? given : value;
};
// An offset is of the place the event came with, and whole in its turn.
const offsetIn = (event, axis) => (isWhole(event) ? Math.round(offsetOf(event, axis)) + 0 : offsetOf(event, axis));

// Where in its target an event is.
function offsetOf(event, axis) {
  const { target } = event;
  const [pageX, pageY] = [exactly(event, "x", event.pageX), exactly(event, "y", event.pageY)];
  const page = axis === "x" ? pageX : pageY;
  if (!target || typeof target.getBoundingClientRect !== "function") return page;
  const point = pointIn(target, pageX, pageY);
  if (point !== null) return point[axis];
  const { left, top } = target.getBoundingClientRect();
  return axis === "x" ? page - left - (target.clientLeft || 0) : page - top - (target.clientTop || 0);
}

export class MouseEvent extends UIEvent {
  constructor(type, init = {}) {
    super(type, init);
    const whole = isWhole(this) ? Math.floor : (value) => value;
    this.clientX = whole(+init.clientX || 0);
    this.clientY = whole(+init.clientY || 0);
    this.pageX = whole(+init.pageX || +init.clientX || 0);
    this.pageY = whole(+init.pageY || +init.clientY || 0);
    heldBy(this).given = { x: +init.pageX || +init.clientX || 0, y: +init.pageY || +init.clientY || 0 };
    // The app owns the screen and its canvas starts at the window's origin, so screen and offset are the client point.
    this.screenX = init.screenX === undefined ? this.clientX : whole(+init.screenX || 0);
    this.screenY = init.screenY === undefined ? this.clientY : whole(+init.screenY || 0);
    if (init.offsetX !== undefined) this.offsetX = init.offsetX;
    if (init.offsetY !== undefined) this.offsetY = init.offsetY;
    this.x = this.clientX;
    this.y = this.clientY;
    this.button = init.button || 0;
    this.buttons = init.buttons || 0;
    this.movementX = init.movementX || 0;
    this.movementY = init.movementY || 0;
    initModifiers(this, init);
    // A button's down, up and click are its first click; a double click's is its second.
    if (init.detail === undefined) this.detail = type === "dblclick" ? 2 : (type === "mousedown" || type === "mouseup" || type === "click") ? 1 : 0;
    this.relatedTarget = init.relatedTarget || null;
  }
  // Where in its target the event is, from inside the border: the canvas a page puts in the middle of its window has its
  // own origin. An event without a target is measured from the page's.
  get offsetX() { return heldBy(this).offsetX ?? offsetIn(this, "x"); }
  set offsetX(value) { heldBy(this).offsetX = value; }
  get offsetY() { return heldBy(this).offsetY ?? offsetIn(this, "y"); }
  set offsetY(value) { heldBy(this).offsetY = value; }
  get layerX() { return this.pageX; }
  get layerY() { return this.pageY; }
  // Internet Explorer's names, which browsers have kept: the element the mouse left, and the one it came to.
  get fromElement() { return /(out|leave)$/.test(this.type) ? this.target : this.relatedTarget; }
  get toElement() { return /(out|leave)$/.test(this.type) ? this.relatedTarget : this.target; }
  _which() {
    if (!/move$/.test(this.type)) return this.button + 1;
    return this.buttons & 1 ? 1 : this.buttons & 4 ? 2 : this.buttons & 2 ? 3 : 0;
  }
  getModifierState(key) { return getModifierState.call(this, key); }
  initMouseEvent(type, bubbles = false, cancelable = false, view = null, detail = 0, screenX = 0, screenY = 0, clientX = 0,
    clientY = 0, ctrlKey = false, altKey = false, shiftKey = false, metaKey = false, button = 0, relatedTarget = null) {
    this.initUIEvent(type, bubbles, cancelable, view, detail);
    this.screenX = +screenX || 0;
    this.screenY = +screenY || 0;
    this.clientX = this.pageX = this.x = +clientX || 0;
    this.clientY = this.pageY = this.y = +clientY || 0;
    this.ctrlKey = !!ctrlKey;
    this.altKey = !!altKey;
    this.shiftKey = !!shiftKey;
    this.metaKey = !!metaKey;
    this.button = button | 0;
    this.relatedTarget = relatedTarget;
  }
}
eventAttributes(MouseEvent, "clientX clientY pageX pageY screenX screenY x y button buttons movementX movementY relatedTarget ctrlKey shiftKey altKey metaKey");

// The Pointer Events interface: what an engine reads when it listens for `pointerdown` instead of touch and mouse
// (Babylon.js, three.js's OrbitControls, Pixi when `PointerEvent` exists). `pointerType` says which device, `pointerId`
// which contact, `isPrimary` whether it is the first of its type still down.
export class PointerEvent extends MouseEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.pointerId = init.pointerId || 0;
    this.width = init.width === undefined ? 1 : init.width;
    this.height = init.height === undefined ? 1 : init.height;
    this.pressure = init.pressure || 0;
    this.tangentialPressure = init.tangentialPressure || 0;
    this.tiltX = init.tiltX || 0;
    this.tiltY = init.tiltY || 0;
    this.twist = init.twist || 0;
    this.pointerType = init.pointerType || "";
    this.isPrimary = !!init.isPrimary;
  }
  getCoalescedEvents() { return []; }
  getPredictedEvents() { return []; }
}
eventAttributes(PointerEvent, "pointerId width height pressure tangentialPressure tiltX tiltY twist pointerType isPrimary");

// WheelEvent extends MouseEvent in the DOM. deltaMode reports the unit
// (0 = pixel, 1 = line, 2 = page); it is carried, not normalized.
export class WheelEvent extends MouseEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.deltaX = init.deltaX || 0;
    this.deltaY = init.deltaY || 0;
    this.deltaZ = init.deltaZ || 0;
    this.deltaMode = init.deltaMode || 0;
    // What the wheel said before `deltaY`, and still does: 120 a notch, and up is positive.
    this.wheelDeltaX = init.wheelDeltaX || -Math.trunc(this.deltaX) || 0;
    this.wheelDeltaY = init.wheelDeltaY || -Math.trunc(this.deltaY) || 0;
  }
  get wheelDelta() { return this.wheelDeltaY || this.wheelDeltaX; }
}
defineConstants(WheelEvent, { DOM_DELTA_PIXEL: 0, DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 });
eventAttributes(WheelEvent, "deltaX deltaY deltaZ deltaMode wheelDeltaX wheelDeltaY");

// The legacy numbers a browser still puts on a key event, which engines written before `key` and `code` -- and the
// C libraries Emscripten maps (SDL2, GLFW), Phaser, Cocos 2.x, melonJS, OpenFL/Lime -- read to tell which key it was:
// `keyCode` (and `which`) for keydown and keyup, from the physical key, as a browser reports it on a US layout;
// `charCode` for keypress, the character's code point. A key the table does not know falls back to its `key`: a letter's
// upper case, a digit's own code, or 0, as browsers give 0 to keys with no legacy code.
const KEY_CODES = {
  Backspace: 8, Tab: 9, Enter: 13, NumpadEnter: 13, ShiftLeft: 16, ShiftRight: 16, ControlLeft: 17, ControlRight: 17,
  AltLeft: 18, AltRight: 18, Pause: 19, CapsLock: 20, Escape: 27, Space: 32, PageUp: 33, PageDown: 34, End: 35, Home: 36,
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, PrintScreen: 44, Insert: 45, Delete: 46,
  MetaLeft: 91, MetaRight: 92, ContextMenu: 93, NumpadMultiply: 106, NumpadAdd: 107, NumpadSubtract: 109,
  NumpadDecimal: 110, NumpadDivide: 111, NumLock: 144, ScrollLock: 145, Semicolon: 186, Equal: 187, Comma: 188,
  Minus: 189, Period: 190, Slash: 191, Backquote: 192, BracketLeft: 219, Backslash: 220, BracketRight: 221, Quote: 222,
  IntlBackslash: 226,
};
function legacyKeyCode(code, key) {
  if (Object.prototype.hasOwnProperty.call(KEY_CODES, code)) return KEY_CODES[code];
  let m;
  if ((m = /^Key([A-Z])$/.exec(code))) return m[1].charCodeAt(0);
  if ((m = /^Digit([0-9])$/.exec(code))) return 48 + Number(m[1]);
  if ((m = /^Numpad([0-9])$/.exec(code))) return 96 + Number(m[1]);
  if ((m = /^F([1-9]|1[0-9]|2[0-4])$/.exec(code))) return 111 + Number(m[1]);
  if (typeof key === "string" && key.length === 1) {
    const upper = key.toUpperCase();
    if (/^[A-Z0-9]$/.test(upper)) return upper.charCodeAt(0);
  }
  return 0;
}
// The character a key produces, as keypress reports it: Enter's 13, a single character's code point, else none.
export function keyCharCode(key) {
  if (key === "Enter") return 13;
  if (typeof key !== "string" || key.length === 0) return 0;
  const point = key.codePointAt(0);
  return key.length === (point > 0xffff ? 2 : 1) ? point : 0;
}
// Which of a pair the key is, or the numeric keypad: KeyboardEvent.DOM_KEY_LOCATION_*.
function keyLocation(code) {
  if (/Left$/.test(code) && /^(Shift|Control|Alt|Meta)/.test(code)) return 1;
  if (/Right$/.test(code) && /^(Shift|Control|Alt|Meta)/.test(code)) return 2;
  return /^Numpad/.test(code) ? 3 : 0;
}

export class KeyboardEvent extends UIEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.key = init.key || "";
    this.code = init.code || "";
    initModifiers(this, init);
    this.repeat = !!init.repeat;
    this.isComposing = !!init.isComposing;
    this.location = init.location !== undefined ? Number(init.location) || 0 : keyLocation(this.code);
    const pressed = type === "keypress";
    this.charCode = init.charCode !== undefined ? Number(init.charCode) || 0 : pressed ? keyCharCode(this.key) : 0;
    this.keyCode = init.keyCode !== undefined ? Number(init.keyCode) || 0 : pressed ? this.charCode : legacyKeyCode(this.code, this.key);
    heldBy(this).which = init.which !== undefined ? Number(init.which) || 0 : this.keyCode;
  }
  _which() { return heldBy(this).which; }
  getModifierState(key) { return getModifierState.call(this, key); }
  initKeyboardEvent(type, bubbles = false, cancelable = false, view = null, key = "", location = 0, ctrlKey = false,
    altKey = false, shiftKey = false, metaKey = false) {
    this.initUIEvent(type, bubbles, cancelable, view, 0);
    this.key = String(key);
    this.location = location | 0;
    this.ctrlKey = !!ctrlKey;
    this.altKey = !!altKey;
    this.shiftKey = !!shiftKey;
    this.metaKey = !!metaKey;
  }
}
eventAttributes(KeyboardEvent, "key code location repeat isComposing charCode keyCode ctrlKey shiftKey altKey metaKey");
defineConstants(KeyboardEvent, { DOM_KEY_LOCATION_STANDARD: 0, DOM_KEY_LOCATION_LEFT: 1, DOM_KEY_LOCATION_RIGHT: 2, DOM_KEY_LOCATION_NUMPAD: 3 });

export class CompositionEvent extends UIEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.data = init.data != null ? init.data : "";
  }
}
eventAttributes(CompositionEvent, "data");

// FocusEvent, InputEvent and SubmitEvent: what a page's form controls fire (text-control.js, focus.js) -- focus moving
// (`relatedTarget`, the element it came from or went to), a text control's value edited (`data`, the text inserted, and
// `inputType`), a form submitted (`submitter`, the button that did it, or null).
export class FocusEvent extends UIEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.relatedTarget = init.relatedTarget === undefined ? null : init.relatedTarget;
  }
}
eventAttributes(FocusEvent, "relatedTarget");

export class InputEvent extends UIEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.data = init.data === undefined ? null : init.data;
    this.inputType = init.inputType === undefined ? "" : String(init.inputType);
    this.isComposing = !!init.isComposing;
  }
}
eventAttributes(InputEvent, "data inputType isComposing");

export class SubmitEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.submitter = init.submitter === undefined ? null : init.submitter;
  }
}
eventAttributes(SubmitEvent, "submitter");

// CustomEvent: an event carrying `detail`, what a page dispatches between its own parts (three.js's examples, any
// game's event bus); ErrorEvent: an error as a window or worker reports it (Pixi 8 makes one for a failed asset).
/// What a CSS animation tells its element (CSS Animations 1, 4): `animationstart`, `animationiteration`, `animationend`,
/// `animationcancel`.
export class AnimationEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.animationName = String(init.animationName ?? "");
    this.elapsedTime = Number(init.elapsedTime ?? 0);
    this.pseudoElement = String(init.pseudoElement ?? "");
  }
}
eventAttributes(AnimationEvent, "animationName elapsedTime pseudoElement");

/// A popover or a <dialog> about to open or close (`beforetoggle`), or that did (`toggle`; HTML 6.12.1).
export class ToggleEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.oldState = String(init.oldState ?? "");
    this.newState = String(init.newState ?? "");
  }
}
eventAttributes(ToggleEvent, "oldState newState");

/// What a CSS transition does (CSS Transitions 1, 6): `transitionrun`, `transitionstart`, `transitionend`, `transitioncancel`.
export class TransitionEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.propertyName = String(init.propertyName ?? "");
    this.elapsedTime = Number(init.elapsedTime ?? 0);
    this.pseudoElement = String(init.pseudoElement ?? "");
  }
}
eventAttributes(TransitionEvent, "propertyName elapsedTime pseudoElement");

/// What an Animation does (Web Animations 1, 6.7): `finish`, `cancel`, `remove`.
export class AnimationPlaybackEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.currentTime = init.currentTime ?? null;
    this.timelineTime = init.timelineTime ?? null;
  }
}
eventAttributes(AnimationPlaybackEvent, "currentTime timelineTime");

export class CustomEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.detail = init.detail === undefined ? null : init.detail;
  }
  initCustomEvent(type, bubbles, cancelable, detail) {
    this.type = String(type);
    this.bubbles = !!bubbles;
    this.cancelable = !!cancelable;
    this.detail = detail === undefined ? null : detail;
  }
}
eventAttributes(CustomEvent, "detail");

export class ErrorEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.message = init.message === undefined ? "" : String(init.message);
    this.filename = init.filename === undefined ? "" : String(init.filename);
    this.lineno = init.lineno >>> 0;
    this.colno = init.colno >>> 0;
    this.error = init.error === undefined ? null : init.error;
  }
}
eventAttributes(ErrorEvent, "message filename lineno colno error");

// CloseEvent: how a WebSocket's connection ended -- the code and the reason of the close, and whether both ends agreed to it.
export class CloseEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.wasClean = !!init.wasClean;
    this.code = init.code & 0xffff;
    this.reason = init.reason === undefined ? "" : String(init.reason);
  }
}
eventAttributes(CloseEvent, "wasClean code reason");

export class DeviceMotionEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.acceleration = init.acceleration || null;
    this.accelerationIncludingGravity = init.accelerationIncludingGravity || null;
    this.rotationRate = init.rotationRate || null;
    this.interval = init.interval || 0;
  }
}
eventAttributes(DeviceMotionEvent, "acceleration accelerationIncludingGravity rotationRate interval");

// The angles are null when the device cannot say them (DeviceOrientationEventInit: nullable, default null).
export class DeviceOrientationEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    const angle = (value) => (value === undefined || value === null ? null : Number(value));
    this.alpha = angle(init.alpha);
    this.beta = angle(init.beta);
    this.gamma = angle(init.gamma);
    this.absolute = !!init.absolute;
  }
}
eventAttributes(DeviceOrientationEvent, "alpha beta gamma absolute");

// `document.createEvent(interface)` (DOM 2.? "legacy"): an uninitialised event of the interface's class -- the type "" until
// its init method names one -- for the interfaces a browser takes, case-insensitively, and the ones the adapter has.
// Cesium's timeline makes its `setzoom` event this way. An interface the adapter has no class for is, as in a browser
// for one it does not know, a NotSupportedError.
const LEGACY_INTERFACES = {
  event: Event, events: Event, htmlevents: Event, svgevents: Event,
  customevent: CustomEvent, uievent: UIEvent, uievents: UIEvent,
  mouseevent: MouseEvent, mouseevents: MouseEvent, keyboardevent: KeyboardEvent, focusevent: FocusEvent,
  compositionevent: CompositionEvent, touchevent: TouchEvent, devicemotionevent: DeviceMotionEvent,
  deviceorientationevent: DeviceOrientationEvent,
};
export function createEvent(name) {
  const Class = LEGACY_INTERFACES[String(name).toLowerCase()];
  if (!Class) throw new DOMException("The provided event type ('" + name + "') is invalid.", "NotSupportedError");
  return new Class("");
}
