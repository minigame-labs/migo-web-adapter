// window.postMessage (src/window-post-message.js). Run with `node tests/window-post-message.test.mjs`.
//
// Contract:
//  - `window.postMessage(message, targetOrigin, transfer)` and `(message, { targetOrigin, transfer })` deliver a MessageEvent at the
//    window as a task of its own: not before the call returns, not in the microtask that follows, one per message, in order.
//  - The event: `data` a structured clone, `origin` the page's (https://game), `source` the window, `ports` empty; the window's
//    listeners hear it, capturing or not, and so does `onmessage`.
//  - `targetOrigin` "*", "/" and the page's own origin deliver; another origin delivers nothing (and says nothing); a string that is
//    no URL is a SyntaxError DOMException; `undefined` and `null` as the second argument are the options form.
//  - No argument is a TypeError; what cannot be cloned is a DataCloneError, thrown by the call; a transferred ArrayBuffer is moved.
//  - The pattern David Baron's setZeroTimeout (the Khronos WebGL suite's dispatchPromise) is made of -- a capturing "message" listener
//    that acts when `event.source == window && event.data == name` -- runs the functions it was given, in order.

import assert from "node:assert/strict";

// The runtime's reportError, which the adapter takes when it loads (report.js): what a listener threw lands here.
const reported = [];
globalThis.reportError = (error) => reported.push(error);

// The engine's own global of that name: the open data context's postMessage, the one `migo.postMessage` is (the adapter replaces it).
const openDataPostMessage = function postMessage(message) { openDataPosts.push(message); };
const openDataPosts = [];
globalThis.postMessage = openDataPostMessage;

globalThis.migo = {
  postMessage: openDataPostMessage,
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => {
    const canvas = { width: 300, height: 150, getContext() { return { canvas }; }, toDataURL: () => "data:image/png;base64,iVBORw0K" };
    return canvas;
  },
  createInnerAudioContext: () => ({ onCanplay(){}, onPlay(){}, onPause(){}, onEnded(){}, onError(){}, play(){}, pause(){}, seek(){} }),
  getStorageInfoSync: () => ({ keys: [] }), getStorageSync: () => "", setStorageSync: () => {}, removeStorageSync: () => {}, clearStorageSync: () => {},
  request: () => ({ abort() {} }), connectSocket: () => ({ onOpen(){}, onMessage(){}, onClose(){}, onError(){}, send(){}, close(){} }),
  getFileSystemManager: () => ({ readFileSync: () => "" }),
};

await import("../src/index.js");
// The adapter's own: Node has its own MessageEvent and DOMException, which the adapter leaves in place.
const { MessageEvent } = await import("../src/message-channel.js");
const { default: DOMException } = await import("../src/dom-exception.js");

let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log("ok -", name); } catch (e) { failures++; console.error("FAIL -", name, "\n   ", e.stack || e.message); }
}
const task = () => new Promise((resolve) => setTimeout(resolve, 5));

/// What the window hears while `body` runs, once the tasks it made have run.
async function heard(body, { capture = false } = {}) {
  const events = [];
  const listener = (event) => events.push(event);
  window.addEventListener("message", listener, capture);
  try {
    body();
    await task();
  } finally {
    window.removeEventListener("message", listener, capture);
  }
  return events;
}

await check("the window has a postMessage", () => {
  assert.equal(typeof window.postMessage, "function");
  assert.equal(typeof postMessage, "function", "and the global scope's own name for it");
});

await check("the engine's open data postMessage is replaced as the window's, and stays migo's", async () => {
  assert.notEqual(window.postMessage, openDataPostMessage);
  assert.equal(migo.postMessage, openDataPostMessage);
  window.postMessage("for the window", "*");
  await task();
  assert.deepEqual(openDataPosts, [], "the window's message did not go to the open data context");
  migo.postMessage("for the open data context");
  assert.deepEqual(openDataPosts, ["for the open data context"]);
});

await check("a message arrives in a task of its own, with the page's origin and the window as its source", async () => {
  const events = [];
  const listener = (event) => events.push(event);
  window.addEventListener("message", listener);
  const message = { a: 1, list: [1, 2] };
  window.postMessage(message, "*");
  assert.equal(events.length, 0, "not before the call returns");
  await Promise.resolve();
  assert.equal(events.length, 0, "not in the microtask after it");
  await task();
  window.removeEventListener("message", listener);
  assert.equal(events.length, 1);
  const [event] = events;
  assert.equal(event.type, "message");
  assert.deepEqual(event.data, message);
  assert.notEqual(event.data, message, "a clone, not the object itself");
  assert.equal(event.origin, "https://game");
  assert.equal(event.source, window);
  assert.equal(event.target, window);
  assert.deepEqual([...event.ports], []);
  assert.ok(event instanceof MessageEvent);
});

await check("a capturing listener and onmessage hear it too", async () => {
  const events = await heard(() => window.postMessage("hello", "*"), { capture: true });
  assert.equal(events.length, 1);
  assert.equal(events[0].data, "hello");
  const seen = [];
  window.onmessage = (event) => seen.push(event.data);
  window.postMessage("to the handler", "*");
  await task();
  window.onmessage = null;
  assert.deepEqual(seen, ["to the handler"]);
});

await check("one task per message, in the order they were posted", async () => {
  const order = [];
  const listener = (event) => order.push(event.data);
  window.addEventListener("message", listener);
  for (let i = 0; i < 4; i++) window.postMessage(i, "*");
  await task();
  window.removeEventListener("message", listener);
  assert.deepEqual(order, [0, 1, 2, 3]);
});

await check("targetOrigin: *, /, and the page's own deliver; another origin does not", async () => {
  for (const target of ["*", "/", "https://game", "https://game/some/path?x=1"]) {
    assert.equal((await heard(() => window.postMessage(1, target))).length, 1, `${target} delivers`);
  }
  for (const target of ["https://other", "http://game", "https://game:8443", "data:text/plain,hi"]) {
    assert.equal((await heard(() => window.postMessage(1, target))).length, 0, `${target} does not`);
  }
});

await check("the options form: targetOrigin and transfer; undefined and null as the second argument", async () => {
  assert.equal((await heard(() => window.postMessage(1))).length, 1, "no second argument: the page's own origin");
  assert.equal((await heard(() => window.postMessage(1, undefined))).length, 1);
  assert.equal((await heard(() => window.postMessage(1, null))).length, 1);
  assert.equal((await heard(() => window.postMessage(1, {}))).length, 1);
  assert.equal((await heard(() => window.postMessage(1, { targetOrigin: "*" }))).length, 1);
  assert.equal((await heard(() => window.postMessage(1, { targetOrigin: "https://other" }))).length, 0);
  const buffer = new ArrayBuffer(8);
  const events = await heard(() => window.postMessage(buffer, { transfer: [buffer] }));
  assert.equal(events.length, 1);
  assert.equal(events[0].data.byteLength, 8);
  assert.equal(buffer.byteLength, 0, "the transferred buffer was moved");
  const moved = new ArrayBuffer(4);
  const third = await heard(() => window.postMessage(moved, "*", [moved]));
  assert.equal(third[0].data.byteLength, 4);
  assert.equal(moved.byteLength, 0, "the string form's third argument is the transfer list");
});

await check("what is wrong with the call is thrown by it", () => {
  assert.throws(() => window.postMessage(), TypeError);
  assert.throws(() => window.postMessage(1, "not a url"), (e) => e instanceof DOMException && e.name === "SyntaxError" && e.code === 12);
  assert.throws(() => window.postMessage(() => {}, "*"), (e) => e.name === "DataCloneError");
});

await check("a listener that throws is reported, and does not stop the next one or the messages after", async () => {
  const heardBy = [];
  const bad = () => { throw new Error("listener failed"); };
  const good = (event) => heardBy.push(event.data);
  window.addEventListener("message", bad);
  window.addEventListener("message", good);
  window.postMessage("a", "*");
  window.postMessage("b", "*");
  await task();
  window.removeEventListener("message", bad);
  window.removeEventListener("message", good);
  assert.deepEqual(heardBy, ["a", "b"]);
  assert.deepEqual(reported.map((e) => e.message), ["listener failed", "listener failed"]);
});

await check("setZeroTimeout, as the Khronos suite's webgl-test-utils.js writes it, runs what it is given in order", async () => {
  const timeouts = [];
  const messageName = "zero-timeout-message";
  function setZeroTimeout(fn) {
    timeouts.push(fn);
    window.postMessage(messageName, "*");
  }
  function handleMessage(event) {
    if (event.source == window && event.data == messageName) {
      event.stopPropagation();
      if (timeouts.length > 0) {
        const fn = timeouts.shift();
        fn();
      }
    }
  }
  window.addEventListener("message", handleMessage, true);
  const order = [];
  // dispatchPromise: a Promise resolved from the function the message ran.
  const dispatchPromise = (fn) => new Promise((resolve) => setZeroTimeout(() => resolve(fn())));
  const first = dispatchPromise(() => { order.push("first"); return 1; });
  const second = dispatchPromise(() => { order.push("second"); return 2; });
  // A message that was never heard would leave these unsettled: fail at once, not by the process running out of work.
  const never = new Promise((_, reject) => setTimeout(() => reject(new Error("a posted message was never heard")), 500));
  const values = await Promise.race([Promise.all([first, second]), never]);
  window.removeEventListener("message", handleMessage, true);
  assert.deepEqual(values, [1, 2]);
  assert.deepEqual(order, ["first", "second"]);
});

if (failures) {
  console.error(`${failures} failed`);
  process.exit(1);
}
console.log("window-post-message: ok");
