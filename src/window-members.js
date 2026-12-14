// What the window has beside the globals the runtime and the adapter's other modules install: the idle callbacks, the dialogs
// and window-management methods of a page that cannot open or move windows, `CSS.supports` and `CSS.escape`, the window's
// own place and name, and the visual viewport. A game written for a browser reaches for them without asking -- an
// analytics library schedules its work with `requestIdleCallback`, a router reads `history`, a layout reads `visualViewport`
// -- and a missing one is a ReferenceError or a TypeError in the middle of its start-up.

import EventTarget from "./event-target.js";
import { Event } from "./events.js";
import { CSS_PROPERTIES } from "./css-properties.js";
import { ORIGIN } from "./origin.js";

// requestIdleCallback (Cooperative Scheduling): `callback` runs in a later task with a deadline that says how much of the
// 50 ms of idle time it was given is left, or -- after `timeout`, if the page gave one -- that the time ran out. There is no
// idle period to find here, so the task is the next one a timer gives. Ids count from 1.
const idle = new Map();
let nextIdleId = 1;

function requestIdleCallback(callback, options) {
  if (typeof callback !== "function") throw new TypeError("Failed to execute 'requestIdleCallback' on 'Window': The callback provided as parameter 1 is not a function.");
  const id = nextIdleId++;
  const timeout = options && typeof options === "object" && Number(options.timeout) > 0 ? Number(options.timeout) : 0;
  const queued = Date.now();
  const run = () => {
    if (!idle.delete(id)) return;
    const start = Date.now();
    const didTimeout = timeout > 0 && start - queued >= timeout;
    callback({ didTimeout, timeRemaining: () => (didTimeout ? 0 : Math.max(0, 50 - (Date.now() - start))) });
  };
  idle.set(id, setTimeout(run, 1));
  return id;
}

function cancelIdleCallback(id) {
  const timer = idle.get(id);
  if (timer === undefined) return;
  idle.delete(id);
  clearTimeout(timer);
}

// CSS.escape (CSSOM 2.1): the string as a CSS identifier.
function escape(value) {
  const text = String(value);
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0) { out += "\uFFFD"; continue; }
    
    const isDigit = code >= 0x30 && code <= 0x39;
    if ((code >= 0x1 && code <= 0x1f) || code === 0x7f || (i === 0 && isDigit) || (i === 1 && isDigit && text.charCodeAt(0) === 0x2d)) {
      out += "\\" + code.toString(16) + " ";
    } else if (i === 0 && code === 0x2d && text.length === 1) {
      out += "\\" + text[i];
    } else if (code >= 0x80 || code === 0x2d || code === 0x5f || isDigit || (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) {
      out += text[i];
    } else {
      out += "\\" + text[i];
    }
  }
  return out;
}

// CSS.supports (CSS Conditional 6.3): whether a declaration is one the page's style declarations take -- the property is one
// they have. Nothing here lays out or paints a style sheet, so the value is not weighed: a page that asks is deciding which
// of two styles to write, and either is accepted. `selector(...)` and `(property: value)` conditions are read as one.
const known = new Set(CSS_PROPERTIES);
const camel = (name) => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

function supports(first, second) {
  if (arguments.length >= 2) {
    const property = String(first).trim();
    const value = String(second).trim();
    if (property.startsWith("--")) return true;
    
    // A vendor-prefixed name is one a browser keeps beside the standard one: it is supported where either is.
    const standard = property.replace(/^-(webkit|moz|ms|o)-/, "");
    return value !== "" && (known.has(camel(property.replace(/^-/, ""))) || known.has(camel(standard)));
  }
  const condition = String(first).trim();
  if (/^selector\(/i.test(condition)) return true;
  const declarations = [...condition.matchAll(/\(\s*([-a-zA-Z0-9]+)\s*:\s*([^()]*(?:\([^()]*\)[^()]*)*)\)/g)];
  return declarations.length > 0 && declarations.every(([, property, value]) => supports(property, value));
}

export const CSS = Object.assign(Object.create(null), { supports, escape });
Object.defineProperty(CSS, Symbol.toStringTag, { value: "CSS", configurable: true });
Object.freeze(CSS);

// The visual viewport (CSSOM View 4): the part of the page the screen shows. Nothing pinch-zooms or scrolls here, so it is the
// window's own size at scale 1 and offset 0, and it hears `resize` when the window does.
export class VisualViewport extends EventTarget {
  // It hears `resize` when the window does (`followWindow`, once the window takes listeners).
  followWindow() {
    globalThis.addEventListener("resize", () => this.dispatchEvent(new Event("resize")));
  }
  get offsetLeft() { return 0; }
  get offsetTop() { return 0; }
  get pageLeft() { return globalThis.scrollX || 0; }
  get pageTop() { return globalThis.scrollY || 0; }
  get width() { return globalThis.innerWidth || 0; }
  get height() { return globalThis.innerHeight || 0; }
  get scale() { return 1; }
}
for (const name of ["onresize", "onscroll", "onscrollend"]) {
  Object.defineProperty(VisualViewport.prototype, name, { get() { return null; }, set() {}, configurable: true });
}

const nothing = () => {};

/// The members a window has, as the properties to publish on it. `history` is the page's (location.js).
export function windowMembers(history) {
  const members = {
    visualViewport: new VisualViewport(),
    requestIdleCallback,
    cancelIdleCallback,
    CSS,
    VisualViewport,
    history,
    // A page that cannot be navigated, nor open or move another window: the answers a browser gives a script that is not
    // allowed to, or whose user is not there to answer.
    open: () => null,
    close: nothing,
    stop: nothing,
    print: nothing,
    confirm: () => false,
    prompt: () => null,
    find: () => false,
    moveTo: nothing,
    moveBy: nothing,
    resizeTo: nothing,
    resizeBy: nothing,
    captureEvents: nothing,
    releaseEvents: nothing,
    // Where the window is on the screen, its name, and the frames it has -- none: it is the top of its own page.
    screenX: 0,
    screenY: 0,
    screenLeft: 0,
    screenTop: 0,
    name: "",
    status: "",
    closed: false,
    length: 0,
    opener: null,
    frameElement: null,
    origin: ORIGIN,
  };
  return members;
}
