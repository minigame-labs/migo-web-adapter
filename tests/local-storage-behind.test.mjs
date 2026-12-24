// localStorage is written behind (src/local-storage.js): a page's turn costs memory, and the platform gets each key once,
// when it changed. Run with `node tests/local-storage-behind.test.mjs`.
import assert from "node:assert/strict";

const store = new Map();
let calls = [];
let line = [];      // what the platform was asked for and has not done, in order
let limitSize = 10240;
const settle = () => { while (line.length) line.shift()(); };
const later = (name, apply) => (options) => {
  calls.push(`${name} ${options.key ?? ""}`.trim());
  line.push(() => { apply(options); options.success({ errMsg: `${name}:ok` }); });
};
// A sync call comes after everything asked for before it, as the runtime has it.
const sync = (name, apply) => (...args) => { calls.push(name); settle(); return apply(...args); };
globalThis.migo = {
  getStorageInfoSync: sync("info", () => ({ keys: [...store.keys()], currentSize: 0, limitSize })),
  getStorageSync: (key) => { settle(); return store.get(key) ?? ""; },
  setStorageSync: sync("setSync", (key, value) => {
    if (value.length > 1024 * 1024) throw new Error("data exceeds max size");
    store.set(key, value);
  }),
  removeStorageSync: sync("removeSync", (key) => { store.delete(key); }),
  clearStorageSync: sync("clearSync", () => { store.clear(); }),
  setStorage: later("set", ({ key, data }) => store.set(key, data)),
  removeStorage: later("remove", ({ key }) => store.delete(key)),
  clearStorage: later("clear", () => store.clear()),
};
const { localStorage, sendLocalStorage } = await import("../src/local-storage.js");
const turn = () => new Promise((resolve) => setTimeout(resolve, 2));
const reset = async () => { await turn(); settle(); await turn(); calls = []; };

// A turn's writes leave after it, one for each key.
for (let i = 0; i < 10; i++) localStorage.setItem("score", String(i));
localStorage.setItem("name", "x");
assert.equal(localStorage.getItem("score"), "9");
assert.equal(localStorage.length, 2);
assert.deepEqual([localStorage.key(0), localStorage.key(1), localStorage.key(2)], ["score", "name", null]);
assert.deepEqual(calls, ["info"], "nothing is written while the page runs");
await turn();
assert.deepEqual(calls, ["info", "set score", "set name"]);
assert.equal(store.size, 0, "and the platform has not done it yet");
assert.equal(localStorage.getItem("score"), "9", "what is on its way is answered from here");
assert.equal(localStorage.length, 2);
settle();
assert.equal(localStorage.getItem("score"), "9");
assert.deepEqual([...store], [["score", "9"], ["name", "x"]]);

// libGDX's preferences: every key deleted and stored again, by the index. What did not change is not written.
await reset();
for (let flush = 0; flush < 20; flush++) {
  for (let i = localStorage.length - 1; i >= 0; i--) localStorage.removeItem(localStorage.key(i));
  assert.equal(localStorage.length, 0);
  localStorage.setItem("score", "9");
  localStorage.setItem("name", flush === 19 ? "y" : "x");
}
await turn();
assert.deepEqual(calls, ["info", "set name"]);
settle();
assert.deepEqual(Object.fromEntries(store), { score: "9", name: "y" });

// A later write wins over one on its way; a removal and a clear are seen at once.
await reset();
localStorage.setItem("a", "1");
sendLocalStorage();
localStorage.setItem("a", "2");
line.shift()();
assert.equal(localStorage.getItem("a"), "2", "the first write's arrival does not end the second");
localStorage.removeItem("name");
assert.equal(localStorage.getItem("name"), null);
assert.equal("name" in localStorage, false);
await turn(); settle();
assert.deepEqual(Object.fromEntries(store), { score: "9", a: "2" });
localStorage.clear();
localStorage.setItem("b", "");
assert.deepEqual([localStorage.getItem("a"), localStorage.getItem("b"), localStorage.length], [null, "", 1]);
await turn();
assert.deepEqual([localStorage.getItem("a"), localStorage.getItem("b"), localStorage.length], [null, "", 1]);
settle();
assert.deepEqual(Object.fromEntries(store), { b: "" });
assert.equal(localStorage.getItem("b"), "");

// Once written, the store is the platform's again: what the game keeps there itself is seen.
await reset();
store.set("own", "7");
assert.equal(localStorage.getItem("own"), "7");
assert.equal(localStorage.length, 2);

// A value the store may refuse is written at once, after what waits, and refused as the interface says.
await reset();
localStorage.setItem("small", "1");
localStorage.setItem("large", "x".repeat(300 * 1024));
assert.deepEqual(calls.filter((call) => call !== "info"), ["set small", "setSync"]);
assert.equal(store.get("small"), "1");
assert.throws(() => localStorage.setItem("larger", "x".repeat(1024 * 1024 + 1)), { name: "QuotaExceededError" });
assert.equal(localStorage.getItem("larger"), null);
await reset();
limitSize = 1;
localStorage.setItem("last", "1");
assert.ok(calls.includes("setSync"), "with little left in the store, too");
limitSize = 10240;

// One the platform will not take in its queue is written by the sync call.
await reset();
const { setStorage } = migo;
migo.setStorage = (options) => options.fail({ errMsg: "setStorage:fail" });
localStorage.setItem("refused", "1");
await turn();
assert.equal(store.get("refused"), "1");
migo.setStorage = setStorage;

console.log("local-storage-behind: ok");
