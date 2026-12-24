// The event handler attributes of the window: `onkeydown`, `oncontextmenu`, `onerror`, `onresize`, ... -- HTML's
// GlobalEventHandlers and WindowEventHandlers, each `null` until a page sets it. A browser's window has them all as
// properties, so a script names one as a bare identifier: `onkeydown = (e) => ...` is the first line of the js13k
// engines Space Huggers, Bounce Back and L1TTLE PAWS run on, and in strict mode an assignment to a name the global
// object does not have is a ReferenceError ("onkeydown is not defined") -- the game stopped before its first frame.
// The adapter's input already calls `window.on<type>` for what it dispatches (index.js); this only makes the names exist.

export const GLOBAL_EVENT_HANDLERS = [
  "abort", "animationcancel", "animationend", "animationiteration", "animationstart", "auxclick", "beforeinput",
  "beforematch", "beforetoggle", "blur", "cancel", "canplay", "canplaythrough", "change", "click", "close",
  "contentvisibilityautostatechange", "contextlost", "contextmenu", "contextrestored", "copy", "cuechange", "cut",
  "dblclick", "drag", "dragend", "dragenter", "dragleave", "dragover", "dragstart", "drop", "durationchange", "emptied",
  "ended", "error", "focus", "formdata", "gotpointercapture", "input", "invalid", "keydown", "keypress", "keyup", "load",
  "loadeddata", "loadedmetadata", "loadstart", "lostpointercapture", "mousedown", "mouseenter", "mouseleave",
  "mousemove", "mouseout", "mouseover", "mouseup", "mousewheel", "paste", "pause", "play", "playing", "pointercancel", "pointerdown",
  "pointerenter", "pointerleave", "pointermove", "pointerout", "pointerover", "pointerrawupdate", "pointerup",
  "progress", "ratechange", "reset", "resize", "scroll", "scrollend", "securitypolicyviolation", "seeked", "seeking",
  "select", "selectionchange", "selectstart", "slotchange", "stalled", "submit", "suspend", "timeupdate", "toggle",
  "touchcancel", "touchend", "touchmove", "touchstart", "transitioncancel", "transitionend", "transitionrun",
  "transitionstart", "volumechange", "waiting", "wheel",
];

export const WINDOW_EVENT_HANDLERS = [
  "afterprint", "beforeprint", "beforeunload", "gamepadconnected", "gamepaddisconnected", "hashchange",
  "languagechange", "message", "messageerror", "offline", "online", "pagehide", "pagereveal", "pageshow", "pageswap",
  "popstate", "rejectionhandled", "storage", "unhandledrejection", "unload",
  // Which a browser's window has beside the two lists: the device sensors and the orientation of the screen.
  "devicemotion", "deviceorientation", "deviceorientationabsolute", "orientationchange",
];

// `{ onkeydown: null, ... }` for every handler the global object does not have already.
export function windowEventHandlers(scope) {
  const handlers = {};
  for (const type of [...GLOBAL_EVENT_HANDLERS, ...WINDOW_EVENT_HANDLERS]) {
    const name = "on" + type;
    if (!(name in scope)) handlers[name] = null;
  }
  return handlers;
}
