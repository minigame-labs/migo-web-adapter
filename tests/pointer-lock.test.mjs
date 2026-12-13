// Pointer Lock: requestPointerLock() asks the host and resolves once it holds the lock; document.pointerLockElement,
// pointerlockchange and pointerlockerror follow it; the player's Esc and an element leaving the document release it;
// and while it holds, mouse events go to the locked element.
import assert from "node:assert/strict";

let hostLocked = false;
let hostAnswers = true; // whether a request is taken
const calls = [];
let _mouseMove;
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "windows", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  createInnerAudioContext: () => ({ onCanplay(){}, onPlay(){}, onPause(){}, onEnded(){}, onError(){}, play(){}, pause(){}, seek(){} }),
  getStorageInfoSync: () => ({ keys: [] }), getStorageSync: () => "", setStorageSync: () => {}, removeStorageSync: () => {}, clearStorageSync: () => {},
  request: () => ({ abort() {} }), connectSocket: () => ({ onOpen(){}, onMessage(){}, onClose(){}, onError(){}, send(){}, close(){} }),
  onMouseMove: (cb) => { _mouseMove = cb; }, onMouseDown: () => {}, onMouseUp: () => {},
  requestPointerLock: () => { calls.push("request"); if (hostAnswers) setTimeout(() => { hostLocked = true; }, 20); },
  exitPointerLock: () => { calls.push("exit"); hostLocked = false; },
  isPointerLocked: () => hostLocked,
};
await import("../src/index.js");

const events = [];
document.addEventListener("pointerlockchange", () => events.push("change:" + (document.pointerLockElement ? document.pointerLockElement.id : "none")));
document.addEventListener("pointerlockerror", () => events.push("error"));
const handled = [];
document.onpointerlockchange = () => handled.push("onpointerlockchange");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const div = document.createElement("div");
div.id = "stage";
document.body.appendChild(div);

assert.equal(document.pointerLockElement, null);
assert.equal(typeof document.exitPointerLock, "function");
assert.ok("onpointerlockerror" in document);
assert.equal(typeof div.requestPointerLock, "function");

// A request the host takes: the promise resolves, the element is locked, the change is told once.
await div.requestPointerLock();
assert.equal(document.pointerLockElement, div);
assert.deepEqual(events, ["change:stage"]);
assert.deepEqual(handled, ["onpointerlockchange"], "the handler attribute hears it too");
assert.deepEqual(calls, ["request"]);

// Mouse events go to the locked element while it holds.
const moves = [];
div.addEventListener("mousemove", (e) => moves.push([e.movementX, e.movementY, e.target === div]));
_mouseMove({ x: 5, y: 6, button: 0, timeStamp: 1, movementX: 3, movementY: -2 });
await wait(10);
assert.deepEqual(moves, [[3, -2, true]]);

// The player lets go (Esc): the host drops it, and the document is told.
hostLocked = false;
await wait(60);
assert.equal(document.pointerLockElement, null);
assert.deepEqual(events, ["change:stage", "change:none"]);

// exitPointerLock asks the host and the change follows.
await div.requestPointerLock();
events.length = 0;
document.exitPointerLock();
await wait(60);
assert.equal(document.pointerLockElement, null);
assert.deepEqual(events, ["change:none"]);
assert.equal(calls.at(-1), "exit");
document.exitPointerLock(); // with no lock, nothing happens
assert.equal(calls.filter((c) => c === "exit").length, 1);

// The element leaving the document releases it.
await div.requestPointerLock();
events.length = 0;
document.body.removeChild(div);
await wait(60);
assert.equal(document.pointerLockElement, null);
assert.deepEqual(events, ["change:none"]);
assert.equal(hostLocked, false, "and the host is told to let go");

// A host that does not take the lock: the promise rejects, pointerlockerror fires, nothing is locked.
document.body.appendChild(div);
hostAnswers = false;
events.length = 0;
await assert.rejects(div.requestPointerLock(), { name: "NotSupportedError" });
assert.deepEqual(events, ["error"]);
assert.equal(document.pointerLockElement, null);

// An element that is not in the document cannot be locked.
hostAnswers = true;
const loose = document.createElement("div");
events.length = 0;
await assert.rejects(loose.requestPointerLock(), { name: "InvalidStateError" });
assert.deepEqual(events, ["error"]);

// A host with no pointer lock at all answers the same way, and exitPointerLock is harmless.
const saved = [migo.requestPointerLock, migo.isPointerLocked];
migo.requestPointerLock = undefined;
events.length = 0;
await assert.rejects(div.requestPointerLock(), { name: "NotSupportedError" });
document.exitPointerLock();
[migo.requestPointerLock, migo.isPointerLocked] = saved;
console.log("pointer-lock ok");
