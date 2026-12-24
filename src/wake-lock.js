// `navigator.wakeLock` (Screen Wake Lock API): `request()` keeps the screen on, through the platform's
// `setKeepScreenOn`, until the lock is released or the page is hidden.
import EventTarget from "./event-target.js";
import { defineHandlerAttributes } from "./handler-attributes.js";
import { Event } from "./events.js";
import DOMException from "./dom-exception.js";

const MAKE = Symbol("wake lock");
const held = new Set();

const keepOn = (on) => new Promise((resolve, reject) => {
  const platform = globalThis.migo;
  if (!platform || typeof platform.setKeepScreenOn !== "function") { reject(new Error("no setKeepScreenOn")); return; }
  const result = platform.setKeepScreenOn({ keepScreenOn: on, success: resolve, fail: reject });
  if (result && typeof result.then === "function") result.then(resolve, reject);
});

export class WakeLockSentinel extends EventTarget {
  #released = false;
  constructor(token) {
    if (token !== MAKE) throw new TypeError("Failed to construct 'WakeLockSentinel': Illegal constructor");
    super();
  }
  get released() { return this.#released; }
  get type() { return "screen"; }
  async release() {
    if (this.#released) return;
    this.#released = true;
    held.delete(this);
    if (held.size === 0) keepOn(false).catch(() => {});
    this.dispatchEvent(new Event("release"));
  }
  get [Symbol.toStringTag]() { return "WakeLockSentinel"; }
}
defineHandlerAttributes(WakeLockSentinel.prototype, ["release"]);

const hidden = () => globalThis.document.visibilityState === "hidden";
let following = false;
export class WakeLock {
  constructor(token) { if (token !== MAKE) throw new TypeError("Failed to construct 'WakeLock': Illegal constructor"); }
  async request(type = "screen") {
    if (String(type) !== "screen") throw new TypeError(`Failed to execute 'request' on 'WakeLock': The provided value '${type}' is not a valid enum value of type WakeLockType.`);
    if (hidden()) throw new DOMException("Failed to execute 'request' on 'WakeLock': The requesting page is not visible", "NotAllowedError");
    try { await keepOn(true); } catch { throw new DOMException("Failed to execute 'request' on 'WakeLock': Wake Lock permission request denied", "NotAllowedError"); }
    if (!following) {
      following = true;
      globalThis.document.addEventListener("visibilitychange", () => { if (hidden()) for (const lock of [...held]) lock.release(); });
    }
    const lock = new WakeLockSentinel(MAKE);
    held.add(lock);
    return lock;
  }
  get [Symbol.toStringTag]() { return "WakeLock"; }
}
export const wakeLock = new WakeLock(MAKE);
