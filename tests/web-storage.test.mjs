// Web Storage as a page reads it: `Storage` is a global interface a library can extend, localStorage and sessionStorage are
// instances whose keys are also their properties (WebIDL's named properties), and the two areas keep their items apart.
import assert from "node:assert/strict";

const store = new Map();
globalThis.migo = {
  getStorageInfoSync: () => ({ keys: [...store.keys()] }),
  getStorageSync: (k) => store.get(k) ?? "",
  setStorageSync: (k, v) => { if (String(v).length > 1000) throw new Error("storage quota"); store.set(k, v); },
  removeStorageSync: (k) => { store.delete(k); },
  clearStorageSync: () => { store.clear(); },
};
const { Storage, localStorage, sessionStorage } = await import("../src/local-storage.js");
const { exposeInterfaces } = await import("../src/interfaces.js");

// The interface.
assert.equal(typeof Storage, "function");
assert.ok(localStorage instanceof Storage && sessionStorage instanceof Storage);
assert.throws(() => new Storage(), { name: "TypeError", message: "Illegal constructor" });
assert.equal(Object.prototype.toString.call(localStorage), "[object Storage]");
assert.notEqual(localStorage, sessionStorage);

// Radius Raid's first line: a library adds a method to the interface, and both storages have it.
Storage.prototype.setObject = function (key, value) { this.setItem(key, JSON.stringify(value)); };
Storage.prototype.getObject = function (key) { const value = this.getItem(key); return value && JSON.parse(value); };
localStorage.setObject("hero", { hp: 3, name: "x" });
assert.deepEqual(localStorage.getObject("hero"), { hp: 3, name: "x" });
sessionStorage.setObject("run", [1, 2]);
assert.deepEqual(sessionStorage.getObject("run"), [1, 2]);
delete Storage.prototype.setObject;
delete Storage.prototype.getObject;

// The methods, with WebIDL's conversions: strings in, strings out, null for a missing key, an argument count.
localStorage.clear();
localStorage.setItem(1, 2);
assert.equal(localStorage.getItem("1"), "2");
localStorage.setItem("flag", undefined);
assert.equal(localStorage.getItem("flag"), "undefined");
assert.equal(localStorage.getItem("nothing"), null);
localStorage.setItem("empty", "");
assert.equal(localStorage.getItem("empty"), "", "a stored empty string is not a missing key");
assert.equal(localStorage.length, 3);
assert.equal(localStorage.key(0), "1");
assert.equal(localStorage.key(3), null);
assert.equal(localStorage.key(-1), null);
assert.throws(() => localStorage.getItem(), TypeError);
assert.throws(() => localStorage.setItem("a"), TypeError);
assert.throws(() => Storage.prototype.getItem.call({}, "a"), TypeError, "a method of another object");
localStorage.removeItem("1");
assert.equal(localStorage.length, 2);
localStorage.removeItem("never there");

// A key is a property.
localStorage.clear();
localStorage.highScore = 10;
assert.equal(localStorage.getItem("highScore"), "10", "an assignment stores an item, as a string");
assert.equal(localStorage.highScore, "10");
assert.equal(localStorage["highScore"], "10");
assert.equal(localStorage.level, undefined, "a missing key reads as undefined");
assert.ok("highScore" in localStorage && !("level" in localStorage));
assert.deepEqual(Object.keys(localStorage), ["highScore"]);
assert.deepEqual(JSON.parse(JSON.stringify(localStorage)), { highScore: "10" });
assert.equal(Object.getOwnPropertyDescriptor(localStorage, "highScore").value, "10");
assert.equal(Object.hasOwn(localStorage, "highScore"), true);
assert.equal(Object.hasOwn(localStorage, "getItem"), false);
delete localStorage.highScore;
assert.equal(localStorage.length, 0);
Object.defineProperty(localStorage, "viaDefine", { value: 5 });
assert.equal(localStorage.getItem("viaDefine"), "5");

// A member of the interface is never shadowed by an item of the same name; an assignment still stores the item.
localStorage.clear();
localStorage.setItem("getItem", "item");
assert.equal(typeof localStorage.getItem, "function");
assert.equal(localStorage.getItem("getItem"), "item");
localStorage.setItem("length", "99");
assert.equal(localStorage.length, 2, "length is the count, not the item");
localStorage.clear();
localStorage.length = 7;
assert.equal(localStorage.getItem("length"), "7", "assigning to a member's name stores an item");
assert.equal(typeof localStorage.hasOwnProperty, "function");

// The two areas are separate; the session's is in memory.
localStorage.clear();
sessionStorage.clear();
sessionStorage.setItem("a", "session");
localStorage.setItem("a", "local");
assert.equal(sessionStorage.getItem("a"), "session");
assert.equal(localStorage.getItem("a"), "local");
assert.deepEqual([...store.keys()], ["a"], "only localStorage reached the host");
sessionStorage.clear();
assert.equal(sessionStorage.length, 0);
assert.equal(localStorage.length, 1);

// A write the store refuses is a QuotaExceededError, not a silent loss.
let quota;
try { localStorage.setItem("big", "x".repeat(2000)); } catch (error) { quota = error; }
assert.ok(quota, "a refused write throws");
assert.equal(quota.name, "QuotaExceededError");
assert.equal(quota.code, 22);
assert.equal(localStorage.getItem("big"), null);

// The interface's members are enumerable once the adapter has been through exposeInterfaces, as WebIDL has them, and an
// item still lists only itself under Object.keys.
exposeInterfaces({ Storage });
const listed = []; for (const name in localStorage) listed.push(name);
for (const name of ["a", "length", "key", "getItem", "setItem", "removeItem", "clear"]) assert.ok(listed.includes(name), `for-in lists ${name}`);
assert.deepEqual(Object.keys(localStorage), ["a"]);
console.log("web-storage ok");
