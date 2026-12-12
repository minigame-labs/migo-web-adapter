// `document.createEvent(interface)` and the init methods that go with it (DOM 2's way to make an event), and UIEvent, which
// the input events extend. Cesium's timeline makes its `setzoom` event with `document.createEvent("Event")` and
// `evt.initEvent("setzoom", true, true)`; the Viewer's constructor threw on the missing method.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  getFileSystemManager: () => ({ readFileSync() { throw new Error("none"); } }),
};
await import("../src/index.js");
// The adapter's own classes: Node has a CustomEvent and a DOMException of its own, which the adapter leaves in place.
const { Event, CustomEvent, UIEvent, MouseEvent, KeyboardEvent, FocusEvent, CompositionEvent, TouchEvent, InputEvent, PointerEvent, WheelEvent } =
  await import("../src/events.js");
const { default: DOMException } = await import("../src/dom-exception.js");

let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n  " + ((e && e.stack) || e)); }
};

test("createEvent('Event') is an uninitialised Event; initEvent names its type and flags, and it dispatches", () => {
  const evt = document.createEvent("Event");
  assert.ok(evt instanceof Event);
  assert.equal(evt.type, "");
  assert.equal(evt.bubbles, false);
  assert.equal(evt.cancelable, false);
  evt.initEvent("setzoom", true, true);
  assert.equal(evt.type, "setzoom");
  assert.equal(evt.bubbles, true);
  assert.equal(evt.cancelable, true);
  evt.startJulian = 1;
  const seen = [];
  const target = document.createElement("div");
  target.addEventListener("setzoom", (e) => { seen.push(e); e.preventDefault(); });
  assert.equal(target.dispatchEvent(evt), false, "a cancelled event says so");
  assert.equal(seen.length, 1);
  assert.equal(seen[0], evt);
  assert.equal(seen[0].startJulian, 1, "the fields a page put on it are there");
  assert.equal(seen[0].target, target);
});

test("initEvent makes it a fresh event again: not cancelled, not stopped, no target", () => {
  const evt = document.createEvent("Event");
  evt.initEvent("a", false, true);
  const target = document.createElement("div");
  target.addEventListener("a", (e) => { e.preventDefault(); e.stopImmediatePropagation(); });
  target.dispatchEvent(evt);
  assert.equal(evt.defaultPrevented, true);
  evt.initEvent("b", false, false);
  assert.equal(evt.defaultPrevented, false);
  assert.equal(evt.target, null);
  const second = [];
  target.addEventListener("b", () => second.push(1));
  target.addEventListener("b", () => second.push(2));
  target.dispatchEvent(evt);
  assert.deepEqual(second, [1, 2], "the stop flag is cleared too");
});

test("the interface name is matched without regard to case, and the legacy names map to their classes", () => {
  assert.ok(document.createEvent("events") instanceof Event);
  assert.ok(document.createEvent("HTMLEvents") instanceof Event);
  assert.ok(document.createEvent("SVGEvents") instanceof Event);
  assert.ok(document.createEvent("customevent") instanceof CustomEvent);
  assert.ok(document.createEvent("UIEvent") instanceof UIEvent);
  assert.ok(document.createEvent("UIEvents") instanceof UIEvent);
  assert.ok(document.createEvent("MouseEvent") instanceof MouseEvent);
  assert.ok(document.createEvent("MouseEvents") instanceof MouseEvent);
  assert.ok(document.createEvent("KeyboardEvent") instanceof KeyboardEvent);
  assert.ok(document.createEvent("FocusEvent") instanceof FocusEvent);
});

test("an interface that is none is a NotSupportedError", () => {
  assert.throws(() => document.createEvent("Nonsense"), (e) => e.name === "NotSupportedError" && e instanceof DOMException);
  assert.throws(() => document.createEvent(""), (e) => e.name === "NotSupportedError");
});

test("CustomEvent: initCustomEvent sets the detail", () => {
  const evt = document.createEvent("CustomEvent");
  evt.initCustomEvent("x", true, false, { a: 1 });
  assert.equal(evt.type, "x");
  assert.deepEqual(evt.detail, { a: 1 });
});

test("initMouseEvent sets the point, the modifiers, the button and the click count", () => {
  const evt = document.createEvent("MouseEvents");
  evt.initMouseEvent("click", true, true, window, 1, 10, 20, 30, 40, true, false, true, false, 2, null);
  assert.equal(evt.type, "click");
  assert.equal(evt.detail, 1);
  assert.equal(evt.view, window);
  assert.equal(evt.screenX, 10);
  assert.equal(evt.screenY, 20);
  assert.equal(evt.clientX, 30);
  assert.equal(evt.clientY, 40);
  assert.equal(evt.ctrlKey, true);
  assert.equal(evt.altKey, false);
  assert.equal(evt.shiftKey, true);
  assert.equal(evt.metaKey, false);
  assert.equal(evt.button, 2);
  assert.equal(evt.getModifierState("Control"), true);
});

test("initKeyboardEvent sets the key and the modifiers", () => {
  const evt = document.createEvent("KeyboardEvent");
  evt.initKeyboardEvent("keydown", true, true, window, "a", 0, false, true, false, false);
  assert.equal(evt.type, "keydown");
  assert.equal(evt.key, "a");
  assert.equal(evt.altKey, true);
  assert.equal(evt.ctrlKey, false);
});

test("UIEvent: view and detail, and the input events are UIEvents", () => {
  const ui = new UIEvent("x", { detail: 3 });
  assert.equal(ui.detail, 3);
  assert.equal(ui.view, window);
  assert.equal(new UIEvent("x", { view: null }).view, null);
  assert.equal(new UIEvent("x").detail, 0);
  for (const Class of [MouseEvent, KeyboardEvent, TouchEvent, FocusEvent, CompositionEvent, InputEvent, PointerEvent, WheelEvent]) {
    assert.ok(new Class("x") instanceof UIEvent, Class.name);
  }
  assert.equal(new MouseEvent("click").detail, 1, "a click is the first click");
  assert.equal(new MouseEvent("dblclick").detail, 2);
  assert.equal(new MouseEvent("mousemove").detail, 0);
  assert.equal(new MouseEvent("click", { detail: 5 }).detail, 5);
  assert.equal(new KeyboardEvent("keydown").detail, 0);
  const evt = new UIEvent("");
  evt.initUIEvent("scroll", true, false, window, 4);
  assert.equal(evt.type, "scroll");
  assert.equal(evt.detail, 4);
  assert.equal(Object.prototype.toString.call(ui) !== "", true);
  assert.equal(typeof globalThis.UIEvent, "function", "UIEvent is a global");
});

if (failed) {
  console.log(`create-event tests: ${failed} failed`);
  process.exit(1);
}
console.log("create-event tests: all passed");
