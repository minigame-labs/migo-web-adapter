// `navigator.permissions` (Permissions API): what a page may do without the player being asked. The adapter asks nothing on a
// page's behalf, so each answer is a browser's to a page that has not asked yet: what needs no question is granted (the
// sensors, writing the clipboard), the rest is "prompt", and it does not change.
import EventTarget from "./event-target.js";
import { defineHandlerAttributes } from "./handler-attributes.js";

const MAKE = Symbol("permissions");
const GRANTED = new Set(["accelerometer", "gyroscope", "magnetometer", "ambient-light-sensor", "background-sync", "clipboard-write", "midi", "payment-handler", "screen-wake-lock"]);
const ASKED = new Set(["background-fetch", "camera", "clipboard-read", "display-capture", "geolocation", "idle-detection", "local-fonts", "microphone", "notifications", "persistent-storage", "storage-access", "window-management"]);

export class PermissionStatus extends EventTarget {
  #name;
  #state;
  constructor(token, name, state) {
    if (token !== MAKE) throw new TypeError("Failed to construct 'PermissionStatus': Illegal constructor");
    super();
    this.#name = name;
    this.#state = state;
  }
  get name() { return this.#name; }
  get state() { return this.#state; }
  get [Symbol.toStringTag]() { return "PermissionStatus"; }
}
defineHandlerAttributes(PermissionStatus.prototype, ["change"]);

export class Permissions {
  constructor(token) { if (token !== MAKE) throw new TypeError("Failed to construct 'Permissions': Illegal constructor"); }
  async query(permission) {
    const failed = "Failed to execute 'query' on 'Permissions': ";
    if (arguments.length < 1) throw new TypeError(`${failed}1 argument required, but only 0 present.`);
    if (permission === null || typeof permission !== "object") throw new TypeError(`${failed}parameter 1 is not of type 'object'.`);
    if (permission.name === undefined) throw new TypeError(`${failed}Failed to read the 'name' property from 'PermissionDescriptor': Required member is undefined.`);
    const name = String(permission.name);
    // Every message of a MIDI device but the plain ones is asked for.
    const granted = name === "midi" ? permission.sysex !== true : GRANTED.has(name);
    if (!granted && !ASKED.has(name) && name !== "midi") throw new TypeError(`${failed}Failed to read the 'name' property from 'PermissionDescriptor': The provided value '${name}' is not a valid enum value of type PermissionName.`);
    return new PermissionStatus(MAKE, name, granted ? "granted" : "prompt");
  }
  get [Symbol.toStringTag]() { return "Permissions"; }
}
export const permissions = new Permissions(MAKE);
