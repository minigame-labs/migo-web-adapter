// A page whose first script is inline (its text, no src) is in a browser's global scope from it on, as with one from a file
// (page-scope.test.mjs). Run with `node tests/page-scope-inline.test.mjs`. A file of its own: the scope is entered once.

import assert from "node:assert/strict";
import vm from "node:vm";

for (const name of ["require", "define"]) {
  Object.defineProperty(globalThis, name, { value: function platform() { throw new Error("not in the package"); }, writable: true, enumerable: false, configurable: true });
}
globalThis.reportError = (error) => { throw error; };
globalThis[Symbol.for("migo.evaluateScript")] = (code, url) => vm.runInThisContext(code, { filename: url });
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  getFileSystemManager: () => ({ readFileSync: () => { throw new Error("no file is read"); } }),
  onError: () => {},
};

await import("../src/index.js");

assert.equal(typeof require, "function", "the entry still has the platform's require once the adapter is in");
const script = document.createElement("script");
script.textContent = "globalThis.__seen = [typeof require, typeof define];";
document.body.appendChild(script);
assert.deepEqual(globalThis.__seen, ["undefined", "undefined"], "the page's first script sees no require or define");
console.log("page-scope-inline tests: all passed");
