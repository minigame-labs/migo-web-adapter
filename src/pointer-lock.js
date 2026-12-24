// Pointer Lock (W3C Pointer Lock 2.0): `element.requestPointerLock()`, `document.exitPointerLock()`,
// `document.pointerLockElement` and the document's `pointerlockchange` / `pointerlockerror` events. First-person camera
// controls ask for it (three.js's PointerLockControls, the mouse-look of Island Not Found -- which calls
// `document.exitPointerLock()` as it pauses and stopped there when the document had none).
//
// The lock itself is the host's: `migo.requestPointerLock()` hides the cursor and holds the mouse, so its movement is
// reported as `movementX` / `movementY` (the desktop hosts do; a host with no window or no mouse refuses). The host
// says whether it holds the lock through `migo.isPointerLocked()`, true only once it does, and drops it when the player
// does (Esc). It tells nothing else, so this watches it: from the request until the host answers, and while it holds,
// on a short timer -- never while there is no lock and no request.
//
// An element the host cannot lock for gets the same answer a browser that lacks the lock gives: the request's promise
// rejects and `pointerlockerror` fires, after the host has had a moment to answer.

import { Event } from "./events.js";
import { reportException } from "./report.js";
import { parentThroughShadow, retarget } from "./shadow-tree.js";

const POLL_MS = 16;
// How long the host has to take a lock it was asked for.
const ANSWER_MS = 750;

let locked = null; // the element the host holds the mouse for
let request = null; // { element, resolve, reject, since } until the host answers
let timer = 0;

const host = () => globalThis.migo;
const hostCanLock = () => {
  const migo = host();
  return Boolean(migo) && typeof migo.requestPointerLock === "function" && typeof migo.isPointerLocked === "function";
};
const connected = (element) => {
  const document = globalThis.document;
  for (let node = element; node; node = parentThroughShadow(node)) if (node === document || node === document.documentElement) return true;
  return false;
};

function fire(type) {
  const document = globalThis.document;
  const event = new Event(type, { bubbles: true });
  event.target = document;
  document.dispatchEvent(event);
}

function fail(reject, message, name) {
  const DOMExceptionClass = globalThis.DOMException;
  reject(typeof DOMExceptionClass === "function" ? new DOMExceptionClass(message, name) : new Error(message));
  fire("pointerlockerror");
}

function watch() {
  if (timer !== 0 || (locked === null && request === null)) return;
  timer = setTimeout(() => {
    timer = 0;
    let held = false;
    try { held = Boolean(host().isPointerLocked()); } catch { held = false; }
    if (request !== null) {
      const { element, resolve, reject, since } = request;
      if (held) {
        request = null;
        const changed = locked !== element;
        locked = element;
        resolve();
        if (changed) fire("pointerlockchange");
      } else if (Date.now() - since > ANSWER_MS) {
        request = null;
        fail(reject, "The user agent did not take the pointer lock.", "NotSupportedError");
      }
    } else if (locked !== null && (!held || !connected(locked))) {
      // The player let it go, or the element left the document: the lock goes, as a browser's does.
      if (held) { try { host().exitPointerLock(); } catch {} }
      locked = null;
      fire("pointerlockchange");
    }
    watch();
  }, POLL_MS);
}

// Members of every element that can be locked (`Element.requestPointerLock`), none where the host has no pointer lock at
// all, so that `'requestPointerLock' in element` -- how a page asks whether there is one -- stays honest.
export function pointerLockMembers() {
  return hostCanLock() ? members : {};
}

const members = {
  requestPointerLock() {
    return new Promise((resolve, reject) => {
      if (!hostCanLock()) return fail(reject, "Pointer lock is not supported here.", "NotSupportedError");
      if (!connected(this)) return fail(reject, "The element is not in the document.", "InvalidStateError");
      if (locked === this) return resolve();
      if (request !== null) {
        // A request already waits for the host; a newer one for another element replaces it, as a browser's does.
        request.reject(new (globalThis.DOMException || Error)("Another pointer lock request took its place.", "AbortError"));
        request = null;
      }
      try {
        host().requestPointerLock();
      } catch {
        return fail(reject, "The host refused the pointer lock.", "NotSupportedError");
      }
      request = { element: this, resolve, reject, since: Date.now() };
      watch();
    });
  },
};

/// The element the pointer is locked to, in whatever tree it is: where the mouse's events go.
export const lockedElement = () => locked;

// Defined on the document, where the host has a pointer lock: `pointerLockElement`, `exitPointerLock()` and the two
// event handler attributes.
export function installPointerLock(document) {
  if (!hostCanLock()) return;
  Object.defineProperties(document, {
    pointerLockElement: { configurable: true, enumerable: true, get() { return retarget(locked, document); } },
    exitPointerLock: {
      configurable: true,
      writable: true,
      value() {
        if (request !== null) {
          const { reject } = request;
          request = null;
          reject(new (globalThis.DOMException || Error)("The pointer lock was cancelled.", "AbortError"));
        }
        if (locked === null) return;
        try { host().exitPointerLock(); } catch {}
        watch();
      },
    },
    onpointerlockchange: { configurable: true, enumerable: true, writable: true, value: null },
    onpointerlockerror: { configurable: true, enumerable: true, writable: true, value: null },
  });
}
