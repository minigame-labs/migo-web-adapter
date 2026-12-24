// The Fullscreen API (Fullscreen Standard): `element.requestFullscreen()`, `document.exitFullscreen()`, and the state they
// change -- `document.fullscreenElement`, `fullscreenEnabled`, and the `fullscreenchange` event the element and the document
// hear. A game's window is the whole screen already, so asking for fullscreen is answered as the browser answers a page that
// is allowed it: the element becomes the fullscreen element, the change is announced, and leaving undoes it. A page has no
// button to press for either, and the page that shows a "fullscreen" toggle reads the state to draw it; without the API it
// had nothing to read, and the button did nothing.

import { Event } from "./events.js";
import { retarget } from "./shadow-tree.js";

let current = null;

/// The element showing fullscreen, or null.
export const fullscreenElement = () => retarget(current, globalThis.document);

function announce(target) {
  const document = globalThis.document;
  const dispatch = () => {
    // Chrome fires the prefixed name too, for the pages written before the standard one.
    for (const type of ["fullscreenchange", "webkitfullscreenchange"]) {
      const event = new Event(type, { bubbles: true, composed: true });
      if (target && typeof target.dispatchEvent === "function") target.dispatchEvent(event);
      else if (document) document.dispatchEvent(event);
    }
  };
  queueMicrotask(dispatch);
}

/// `element.requestFullscreen()`: a promise that settles once the element is the fullscreen element.
export function requestFullscreen() {
  if (current !== this) {
    const was = current;
    current = this;
    announce(this);
    if (was && was !== this) announce(was);
  }
  return Promise.resolve();
}

/// `document.exitFullscreen()`.
export function exitFullscreen() {
  if (current === null) return Promise.reject(new TypeError("Failed to execute 'exitFullscreen' on 'Document': Document not active"));
  const was = current;
  current = null;
  announce(was);
  return Promise.resolve();
}
