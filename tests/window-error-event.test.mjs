// An exception nothing caught is the window's `error` event (src/uncaught-errors.js, index.js): a cancelable ErrorEvent
// with the message, where it was thrown and the thrown value, at the window's listeners and then its `onerror`, called
// with (message, filename, lineno, colno, error). A rejection is not an `error` event; an exception a handler throws is
// reported but not told to the window again.
import assert from "node:assert/strict";

const reported = [];
let uncaught = null;
// As the runtime's reportError is: the exception goes to the game's onError listeners, which the adapter is one of.
globalThis.reportError = (error) => {
  reported.push(error);
  if (uncaught) uncaught({ message: String(error), error });
};
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ width: 390, height: 844, getContext() { return {}; } }),
  // As the runtime reports one (event/01_event.js): the message, and for a thrown value the value itself.
  onError(listener) { uncaught = listener; },
};
await import("../src/index.js");
const { errorEventOf } = await import("../src/uncaught-errors.js");

assert.equal(typeof uncaught, "function", "the adapter listens for the runtime's uncaught exceptions");
assert.equal(globalThis.onerror, null);

// The event: a browser's message is "Uncaught " and the error as a string; its frame is where it was thrown.
{
  const error = new RangeError("out of range");
  error.stack = "RangeError: out of range\n    at inner (file:///game/main.js:12:7)\n    at file:///game/boot.js:3:1";
  const event = errorEventOf(error);
  assert.ok(event instanceof ErrorEvent);
  assert.equal(event.type, "error");
  assert.equal(event.cancelable, true);
  assert.equal(event.message, "Uncaught RangeError: out of range");
  assert.equal(event.error, error);
  assert.deepEqual([event.filename, event.lineno, event.colno], ["file:///game/main.js", 12, 7]);
  const bare = new Error("x");
  bare.stack = "Error: x\n    at file:///a.js:4:9";
  assert.deepEqual([errorEventOf(bare).filename, errorEventOf(bare).lineno, errorEventOf(bare).colno], ["file:///a.js", 4, 9]);
  const noStack = errorEventOf("a string");
  assert.equal(noStack.message, "Uncaught a string");
  assert.equal(noStack.error, "a string");
  assert.deepEqual([noStack.filename, noStack.lineno, noStack.colno], ["", 0, 0]);
  assert.equal(errorEventOf(undefined).message, "Uncaught undefined");
  assert.equal(errorEventOf(Object.create(null)).message.startsWith("Uncaught "), true, "a value that cannot be a string is still reported");
}

// The runtime's report is the window's event, then its handler attribute.
{
  const seen = [];
  addEventListener("error", (event) => seen.push(["listener", event]));
  globalThis.onerror = (...args) => { seen.push(["handler", args]); return true; };
  const error = new Error("from a timer");
  uncaught({ message: "Error: from a timer\n    at x", error });
  assert.deepEqual(seen.map(([who]) => who), ["listener", "handler"]);
  const [, event] = seen[0];
  assert.equal(event.target, globalThis);
  assert.equal(event.error, error);
  assert.equal(event.defaultPrevented, true, "the handler's true cancels it");
  const [message, filename, lineno, colno, thrown] = seen[1][1];
  assert.equal(message, "Uncaught Error: from a timer");
  assert.equal(typeof filename, "string");
  assert.equal(typeof lineno, "number");
  assert.equal(typeof colno, "number");
  assert.equal(thrown, error);

  // Only `true` cancels: a handler that returns nothing (or false) leaves the event as it was.
  globalThis.onerror = () => false;
  const events = [];
  addEventListener("error", (event) => events.push(event));
  uncaught({ message: "1", error: 1 });
  assert.equal(events.at(-1).defaultPrevented, false);
  assert.equal(events.at(-1).error, 1, "a thrown number is handed over as it is");
  uncaught({ message: "undefined", error: undefined });
  assert.equal("error" in events.at(-1), true);
  assert.equal(events.at(-1).error === null || events.at(-1).error === undefined, true);
  globalThis.onerror = null;
}

// A rejection is the runtime's report without an `error`: no `error` event for it.
{
  let heard = 0;
  addEventListener("error", () => { heard++; });
  uncaught({ message: "Unhandled: nope" });
  assert.equal(heard, 0);
}

// What a handler or listener throws is reported, and is not told to the window again.
{
  reported.length = 0;
  let calls = 0;
  const thrower = () => { calls++; throw new Error("handler threw"); };
  globalThis.onerror = thrower;
  const before = calls;
  uncaught({ message: "m", error: new Error("first") });
  assert.equal(calls - before, 1, "called once for the exception, not again for its own failure");
  assert.equal(reported.length, 1);
  assert.equal(reported[0].message, "handler threw");

  // A listener that throws is reported through the runtime, which calls this adapter back while the event is still
  // being dispatched: that report is not an `error` event of its own.
  globalThis.onerror = null;
  let listenerCalls = 0;
  const failing = () => {
    listenerCalls++;
    throw new Error("listener threw");
  };
  addEventListener("error", failing);
  uncaught({ message: "m", error: new Error("second") });
  assert.equal(listenerCalls, 1, "the failing listener is not called for its own failure");
  removeEventListener("error", failing);
}

console.log("window error event ok");
