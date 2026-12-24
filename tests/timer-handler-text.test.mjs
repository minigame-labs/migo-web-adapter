// A timer handler that is not a function is text run as a script of the page (HTML 8.7, TimerHandler): `setTimeout("next()")`,
// and `setTimeout(spawn(), 100)`, whose handler is what spawn returned. Undefined, the browser runs the script `undefined`;
// here the timer called it, and the TypeError was an uncaught error of the game's (Web Ninja, an enchant.js game).

import assert from "node:assert/strict";

globalThis.migo = {
  createCanvas: () => ({ width: 0, height: 0, getContext: () => ({}), toDataURL: () => "data:," }),
  createImage: () => ({}),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667, pixelRatio: 2, platform: "devtools", system: "test" }),
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 667, pixelRatio: 2 }),
  onWindowResize() {}, onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
};
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
// The runtime's timers, which take a function and pass it what follows the delay.
const due = [];
for (const name of ["setTimeout", "setInterval"]) {
  globalThis[name] = (handler, delay, ...args) => {
    assert.equal(typeof handler, "function", "the runtime is given a function");
    return due.push(() => handler(...args));
  };
}
const elapse = () => { for (const run of due.splice(0)) run(); };

await import("../src/index.js");
elapse();

setTimeout("globalThis.ran = (globalThis.ran || 0) + 1; var declaredByATimer = this === globalThis;", 10);
assert.equal(globalThis.ran, undefined, "not before its time");
elapse();
assert.equal(globalThis.ran, 1);
assert.equal(globalThis.declaredByATimer, true, "a script of the page: its declarations are the window's");

setInterval("ran += 10", 10);
elapse();
assert.equal(globalThis.ran, 11);

for (const handler of [undefined, null, 5, { toString: () => "ran = 'text of an object'" }]) setTimeout(handler, 0);
elapse();
assert.equal(globalThis.ran, "text of an object");
setTimeout("throw new RangeError('its own')", 0);
assert.throws(elapse, /its own/, "what the script throws is the task's");

let given;
setTimeout((...args) => { given = args; }, 0, 1, 2);
elapse();
assert.deepEqual(given, [1, 2], "a function has its arguments");

console.log("timer-handler-text ok");
