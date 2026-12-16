// Two attributes of a browser's window that are not plain values.
//
// `window.event` (DOM 2.10): the event whose listeners are running -- what an old-style handler reads when it takes no
// argument (`onkeydown = function () { var k = window.event.keyCode; ... }`, `var i = window.event; i.which ? ...`), and
// `undefined` outside a dispatch. event-target.js keeps it as each node of a dispatch runs its listeners, and puts back
// the outer one after a dispatch made inside another. [Replaceable], as in Chromium: a page that assigns the name (a
// top-level `var event = ...`) replaces it with its value.
//
// `window.orientation` and the window's `orientationchange` (Compatibility Standard): the angle of the screen, as
// Chromium on a phone has them -- `screen.orientation.angle`, but -90 for 270 -- and an `orientationchange` event when
// it changes. A page asks `window.orientation !== undefined` to tell a phone from a desktop, so it is there on a phone
// or a tablet (screen-orientation.js's isHandheld) and not on a desktop, where Chromium has neither. Chromium's
// attribute has no setter, which a strict-mode page that names a global `orientation` meets as a TypeError only on a
// phone; here an assignment replaces it, as on a desktop, where the window has no such attribute.

import { getCurrentEvent } from "./event-target.js";
import { isHandheld } from "./screen-orientation.js";

function replaceable(win, name, get) {
  Object.defineProperty(win, name, {
    configurable: true,
    enumerable: true,
    get,
    set(value) {
      Object.defineProperty(win, name, { value, writable: true, enumerable: true, configurable: true });
    },
  });
}

export function installWindowEvent(win) {
  replaceable(win, "event", getCurrentEvent);
}

export function installWindowOrientation(win, screen) {
  if (!isHandheld()) return;
  const angle = () => {
    const orientation = screen && screen.orientation;
    const a = orientation ? Number(orientation.angle) || 0 : 0;
    return a === 270 ? -90 : a;
  };
  replaceable(win, "orientation", angle);
  if (typeof win.addEventListener !== "function" || typeof win.dispatchEvent !== "function") return;
  let last = angle();
  win.addEventListener("resize", () => {
    const now = angle();
    if (now === last) return;
    last = now;
    const Event = win.Event;
    win.dispatchEvent(typeof Event === "function" ? new Event("orientationchange") : { type: "orientationchange" });
  });
}
