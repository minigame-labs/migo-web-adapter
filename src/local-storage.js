// Web Storage: the `Storage` interface, `localStorage` on top of migo.*StorageSync, and `sessionStorage`.
//
// What a page reads off it. `Storage` is a global: a library extends it (`Storage.prototype.setObject = function (key,
// value) { this.setItem(key, JSON.stringify(value)); }` -- Radius Raid and SpacePi, both js13k games, do it on their
// first line and threw "Storage is not defined" without it), `localStorage instanceof Storage` tells a storage from a
// plain object, and a storage's keys are its properties: `localStorage.highScore = 10`, `localStorage["level"]`,
// `delete localStorage.level`, `"level" in localStorage` and `Object.keys(localStorage)` all go to the stored items. That
// is WebIDL's named-property interface; a Proxy gives it the same rules -- a name the interface or Object.prototype
// has (`getItem`, `length`, `toString`) is that member, never an item of the same name, and an assignment to any
// string-named property stores an item (so `localStorage.length = 5` stores "length", as a browser does).
//
// The two areas differ in where the items live: localStorage's are the host's persistent store, sessionStorage's are
// kept for the run of the process.

import DOMException from "./dom-exception.js";

const CREATE = Symbol("create a Storage");
// The area behind each storage, keyed by the interface object and by the proxy that stands for it.
const areas = new WeakMap();

function area(storage, method) {
  const found = areas.get(storage);
  if (found === undefined) throw new TypeError(`Failed to execute '${method}' on 'Storage': Illegal invocation`);
  return found;
}

function required(count, needed, method) {
  if (count < needed) {
    throw new TypeError(`Failed to execute '${method}' on 'Storage': ${needed} argument${needed === 1 ? "" : "s"} required, but only ${count} present.`);
  }
}

class Storage {
  constructor(token) {
    if (token !== CREATE) throw new TypeError("Illegal constructor");
  }

  get length() {
    return area(this, "length").keys().length;
  }

  key(index) {
    required(arguments.length, 1, "key");
    const keys = area(this, "key").keys();
    const position = index >>> 0;
    return position < keys.length ? keys[position] : null;
  }

  getItem(key) {
    required(arguments.length, 1, "getItem");
    return area(this, "getItem").get(String(key));
  }

  setItem(key, value) {
    required(arguments.length, 2, "setItem");
    key = String(key);
    value = String(value);
    try {
      area(this, "setItem").set(key, value);
    } catch (error) {
      if (error instanceof TypeError) throw error;
      throw new DOMException(`Failed to execute 'setItem' on 'Storage': Setting the value of '${key}' exceeded the quota.`, "QuotaExceededError");
    }
  }

  removeItem(key) {
    required(arguments.length, 1, "removeItem");
    area(this, "removeItem").remove(String(key));
  }

  clear() {
    area(this, "clear").clear();
  }
}
Object.defineProperty(Storage.prototype, Symbol.toStringTag, { value: "Storage", configurable: true });

// The named properties: what is not a member of the interface (or of what it inherits) is an item.
const named = {
  get(target, name, receiver) {
    if (typeof name === "symbol" || name in target) return Reflect.get(target, name, receiver);
    const value = areas.get(target).get(name);
    return value === null ? undefined : value;
  },
  set(target, name, value, receiver) {
    if (typeof name === "symbol" || !areas.has(receiver)) return Reflect.set(target, name, value, receiver);
    target.setItem(name, value);
    return true;
  },
  has(target, name) {
    return typeof name === "symbol" || name in target || areas.get(target).get(name) !== null;
  },
  deleteProperty(target, name) {
    if (typeof name === "symbol") return Reflect.deleteProperty(target, name);
    areas.get(target).remove(name);
    return true;
  },
  ownKeys(target) {
    return [...areas.get(target).keys(), ...Reflect.ownKeys(target)];
  },
  getOwnPropertyDescriptor(target, name) {
    if (typeof name === "symbol") return Reflect.getOwnPropertyDescriptor(target, name);
    const value = areas.get(target).get(name);
    if (value === null) return undefined;
    return { value, writable: true, enumerable: true, configurable: true };
  },
  defineProperty(target, name, descriptor) {
    if (typeof name === "symbol") return Reflect.defineProperty(target, name, descriptor);
    if (!("value" in descriptor)) return false;
    target.setItem(name, descriptor.value);
    return true;
  },
};

function createStorage(backend) {
  const target = new Storage(CREATE);
  const storage = new Proxy(target, named);
  areas.set(target, backend);
  areas.set(storage, backend);
  return storage;
}

// The host's store. It answers a missing key with "", which a stored empty string answers too; the key list says
// which of the two it was.
const hostArea = {
  keys() {
    try { return [...migo.getStorageInfoSync().keys]; } catch { return []; }
  },
  get(key) {
    let value;
    try { value = migo.getStorageSync(key); } catch { return null; }
    if (value === "" || value === undefined) return this.keys().includes(key) ? "" : null;
    return typeof value === "string" ? value : String(value);
  },
  set(key, value) {
    migo.setStorageSync(key, value);
  },
  remove(key) {
    try { migo.removeStorageSync(key); } catch {}
  },
  clear() {
    try { migo.clearStorageSync(); } catch {}
  },
};

function memoryArea() {
  const items = new Map();
  return {
    keys: () => [...items.keys()],
    get: (key) => (items.has(key) ? items.get(key) : null),
    set: (key, value) => { items.set(key, value); },
    remove: (key) => { items.delete(key); },
    clear: () => { items.clear(); },
  };
}

const localStorage = createStorage(hostArea);
const sessionStorage = createStorage(memoryArea());

export { Storage, localStorage, sessionStorage };
export default localStorage;
