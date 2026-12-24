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
    return area(this, "length").size();
  }

  key(index) {
    required(arguments.length, 1, "key");
    return area(this, "key").key(index >>> 0);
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

// The host's store, written behind. A browser's localStorage is memory that reaches the disk later; the platform's sync write
// is on the disk when it returns, a committed transaction: 1 to 2 ms on a PC and more on a phone's flash, and its key list
// 0.3 ms. A page that saves its settings as a browser lets it stopped the game: libGDX's preferences delete and store every
// key again at each flush, and a 2048 flushing as it started ran into the runtime's watchdog.
//
// So a write is kept here and leaves in a task of its own, once for each key and only when it changes what is stored, by the
// platform's awaited calls. The runtime does what it is asked of one store in order, so a sync read of `migo`'s that comes
// after them sees them. What is on its way is answered from here, and the key list is kept while something is; after that,
// both are the platform's again, and what the game stored through `migo` itself is seen.
//
// A write the store may refuse is made at once, as `setItem` has to throw for it: a value that may be over the store's 1 MiB,
// or one that may not fit in what is left.
const LARGE = 1024 * 1024;
const MANY_KEYS = 9000;

const hostArea = {
  // key -> { value, sent }: null for a removed one. An entry leaves when the platform has it.
  waiting: new Map(),
  // Set while a `clear` is on its way: nothing the platform answers is there any more.
  cleared: null,
  known: null, // the keys, while anything waits: a Set
  list: null, // and as an array, for key(i)
  room: 0, // bytes a write may take, at the least, before the platform has to be asked
  scheduled: false,

  settled() { return this.waiting.size === 0 && this.cleared === null; },

  info() {
    try { return migo.getStorageInfoSync(); } catch { return { keys: [] }; }
  },

  keySet() {
    if (this.known !== null) return this.known;
    const info = this.info();
    this.room = Number.isFinite(info.limitSize) ? (info.limitSize - (info.currentSize || 0) - 1) * 1024 : 0;
    const keys = new Set(this.cleared ? [] : info.keys);
    for (const [key, { value }] of this.waiting) {
      if (value === null) keys.delete(key);
      else keys.add(key);
    }
    // Kept to the end of this turn, or until what waits has been written.
    this.known = keys;
    this.list = null;
    this.schedule();
    return keys;
  },
  keys() { return [...this.keySet()]; },
  size() { return this.keySet().size; },
  key(index) {
    if (this.list === null || this.known === null) this.list = this.keys();
    return index < this.list.length ? this.list[index] : null;
  },

  get(key) {
    const waiting = this.waiting.get(key);
    if (waiting !== undefined) return waiting.value;
    if (this.cleared !== null) return null;
    return this.stored(key);
  },
  // The platform answers a missing key with "", which a stored empty string answers too; the key list says which it was.
  stored(key) {
    let value;
    try { value = migo.getStorageSync(key); } catch { return null; }
    if (value === "" || value === undefined) return this.keySet().has(key) ? "" : null;
    return typeof value === "string" ? value : String(value);
  },

  set(key, value) {
    const keys = this.keySet();
    // At most: six bytes for a character JSON escapes, three for one of the key, and the entry's own.
    const bytes = value.length * 6 + key.length * 3 + 1024;
    if (typeof migo.setStorage !== "function" || bytes > LARGE || bytes > this.room || keys.size >= MANY_KEYS) {
      this.send();
      migo.setStorageSync(key, value);
      this.waiting.delete(key);
      this.known = null;
      this.keySet();
      return;
    }
    this.room -= bytes;
    this.waiting.set(key, { value, sent: false });
    if (!keys.has(key)) {
      keys.add(key);
      this.list = null;
    }
    this.schedule();
  },
  remove(key) {
    const keys = this.keySet();
    if (!keys.delete(key)) return;
    this.list = null;
    this.waiting.set(key, { value: null, sent: false });
    this.schedule();
  },
  clear() {
    this.waiting.clear();
    this.cleared = { sent: false };
    this.known = new Set();
    this.list = null;
    this.schedule();
  },

  schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    setTimeout(() => {
      this.scheduled = false;
      this.send();
      this.release();
    }, 0);
  },
  release() {
    if (!this.settled() || this.scheduled) return;
    this.known = null;
    this.list = null;
  },

  // Everything that waits, to the platform.
  send() {
    const clear = this.cleared;
    // With nothing on its way a read costs microseconds, and a value that is there already need not be written. All of them
    // before anything is asked for: a read waits for what was.
    if (clear === null && ![...this.waiting.values()].some((entry) => entry.sent)) {
      for (const [key, { value }] of [...this.waiting]) {
        if (value !== null && value !== "" && this.written(key) === value) this.waiting.delete(key);
      }
    }
    if (clear !== null && !clear.sent) {
      clear.sent = true;
      this.ask("clearStorage", {}, () => {
        if (this.cleared === clear) this.cleared = null;
      });
    }
    for (const [key, entry] of [...this.waiting]) {
      if (entry.sent) continue;
      entry.sent = true;
      const done = () => {
        if (this.waiting.get(key) === entry) this.waiting.delete(key);
      };
      if (entry.value === null) this.ask("removeStorage", { key }, done);
      else this.ask("setStorage", { key, data: entry.value }, done);
    }
  },
  written(key) {
    try { return migo.getStorageSync(key); } catch { return undefined; }
  },
  // An awaited call; its sync one where the platform has none, or refuses it (too much is on its way).
  ask(name, options, done) {
    const settle = () => {
      done();
      this.release();
    };
    const now = () => {
      try {
        if (name === "setStorage") migo.setStorageSync(options.key, options.data);
        else if (name === "removeStorage") migo.removeStorageSync(options.key);
        else migo.clearStorageSync();
      } catch (error) {
        console.warn(`[migo-web-adapter] localStorage could not be written (${name} ${options.key ?? ""}):`, error);
      }
      settle();
    };
    if (typeof migo[name] !== "function") {
      now();
      return;
    }
    migo[name]({ ...options, success: settle, fail: now });
  },
};

/// What localStorage holds that the platform has not been given yet, given to it: before the page is hidden or replaced.
export function sendLocalStorage() { hostArea.send(); }

function memoryArea() {
  const items = new Map();
  return {
    keys: () => [...items.keys()],
    size: () => items.size,
    key: (index) => [...items.keys()][index] ?? null,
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
