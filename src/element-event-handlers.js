// Event handlers on elements (HTML 8.1.8.1): `element.onclick = fn`, and the content attribute `<button onclick="...">`
// that makes the same handler from its text. A browser runs an element's handler for each event the element is the
// target of or a bubbling ancestor of, among its listeners; this adapter dispatched to listeners alone, so
// `canvas.onmousedown = ...`, `button.onclick = ...` and `<body onload="start()">` -- how much of the web's older game code
// takes its input and starts itself -- did nothing: the property held what was assigned, or the attribute's text.
//
// A handler is one listener, added the first time a function is set and removed when null is, so its place among the
// listeners is where it was first set, as HTML has it. A value that is not a function is null. A handler's `return
// false` cancels the event. The attribute's text is the body of a function of `event` (`this` is the element): a text
// that does not compile is reported and leaves no handler. The scope a browser gives the body (the element, its form,
// the document) is not built: names resolve in the global scope.
//
// A host canvas (the runtime's) runs its own `on<type>` property after its listeners (03_canvas.js), so it has no accessor
// here: an assignment is a plain property the runtime calls, and an attribute's text is compiled into one (canvas.js).
//
// <body> (and <frameset>) have the handlers the window has, and set them on it: `<body onload="...">` is `window.onload`,
// which the adapter calls when the document loads (index.js).
import { reportException } from "./report.js";
import { GLOBAL_EVENT_HANDLERS, WINDOW_EVENT_HANDLERS } from "./event-handlers.js";

const ELEMENT_TYPES = new Set([...GLOBAL_EVENT_HANDLERS, ...WINDOW_EVENT_HANDLERS]);
// The handlers of a <body> that are the window's (HTML 8.1.8.1: "the Window-reflecting body element event handler set").
const WINDOW_REFLECTING = new Set(["blur", "error", "focus", "load", "resize", "scroll", ...WINDOW_EVENT_HANDLERS]);

// element -> Map(type -> { fn, listener })
const states = new WeakMap();

const reflectsWindow = (element, type) => element.tagName === "BODY" && WINDOW_REFLECTING.has(type);

/// Whether `name` ("onclick") is the name of an event handler of an element.
export const isElementHandlerName = (name) => name.startsWith("on") && ELEMENT_TYPES.has(name.slice(2));

export function getHandler(element, type) {
  if (reflectsWindow(element, type)) return globalThis["on" + type] ?? null;
  const state = states.get(element);
  const entry = state && state.get(type);
  return entry ? entry.fn : null;
}

export function setHandler(element, type, value) {
  const fn = typeof value === "function" ? value : null;
  if (reflectsWindow(element, type)) {
    globalThis["on" + type] = fn;
    return;
  }
  let state = states.get(element);
  if (!state) states.set(element, state = new Map());
  let entry = state.get(type);
  if (!entry) state.set(type, entry = { fn: null, listener: null });
  entry.fn = fn;
  if (fn !== null && entry.listener === null) {
    entry.listener = function runHandler(event) {
      const current = entry.fn;
      if (current === null) return;
      const result = current.call(element, event);
      if (result === false && event && typeof event.preventDefault === "function") event.preventDefault();
    };
    element.addEventListener(type, entry.listener);
  } else if (fn === null && entry.listener !== null) {
    element.removeEventListener(type, entry.listener);
    entry.listener = null;
  }
}

/// The function an `on<type>` attribute's text is the body of, or null (the exception reported) for a text that does not
/// compile.
export function compileHandler(text) {
  try {
    return new Function("event", "source", "lineno", "colno", "error", text);
  } catch (error) {
    reportException(error);
    return null;
  }
}

/// `setAttribute("on<type>", text)`: the handler the text is the body of.
export function setHandlerAttribute(element, type, text) {
  setHandler(element, type, compileHandler(text));
}

/// The handler properties of every element: accessors on the prototype `target`.
export function defineElementEventHandlers(target) {
  for (const type of ELEMENT_TYPES) {
    Object.defineProperty(target, "on" + type, {
      configurable: true,
      enumerable: true,
      get() { return getHandler(this, type); },
      set(value) { setHandler(this, type, value); },
    });
  }
}
