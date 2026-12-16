// window.event and window.orientation. Run with `node tests/window-attributes.test.mjs [desktop]`.
//
// Contract:
//  - window.event is the event whose listeners are running -- on the window, the document, an element, the screen
//    canvas, in an on<type> handler that takes no argument -- the inner one during a dispatch made inside another, then
//    the outer one again, and undefined outside a dispatch, also after a listener throws. Assigning it replaces it.
//  - On a phone or tablet, window.orientation is screen.orientation.angle (-90 for 270), and the window fires
//    orientationchange (and runs onorientationchange) when it changes; a resize that keeps the orientation fires none.
//    Assigning it replaces it. On a desktop the window has no orientation.

import assert from "node:assert/strict";

// What a listener throws is reported through the runtime's reportError (report.js), taken when the adapter loads.
const reported = [];
globalThis.reportError = (error) => reported.push(error);

const desktop = process.argv[2] === "desktop";
let size = [400, 800];
let keyDown, touchStart;
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: size[0], windowHeight: size[1], screenWidth: size[0], screenHeight: size[1], pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: desktop ? "windows" : "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  onKeyDown: (cb) => { keyDown = cb; }, onKeyUp: () => {},
  onTouchStart: (cb) => { touchStart = cb; }, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};

await import("../src/index.js");

let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log("ok -", name); }
  catch (e) { failures++; console.error("FAIL -", name, "\n   ", e.message); }
}
// The runtime fires the window's resize after the window info changes.
const resize = (w, h) => { size = [w, h]; window.dispatchEvent(new Event("resize")); };

if (desktop) {
  await check("a desktop's window has no orientation", () => {
    assert.equal("orientation" in window, false);
    assert.equal(window.orientation, undefined);
    let fired = 0;
    window.addEventListener("orientationchange", () => fired++);
    resize(800, 400);
    assert.equal(fired, 0);
  });
} else {
  await check("window.event is undefined outside a dispatch, an accessor of the window", () => {
    assert.equal(window.event, undefined);
    assert.ok("event" in window);
    assert.equal(typeof Object.getOwnPropertyDescriptor(window, "event").get, "function");
  });

  await check("window.event is the event in listeners on the window, the document, an element and the screen", () => {
    const seen = [];
    const listen = (target, type) => target.addEventListener(type, (e) => seen.push([type, window.event === e]));
    listen(window, "keydown");
    listen(document, "keydown");
    listen(document.body, "custom");
    listen(window, "touchstart");
    listen(document.querySelector("canvas") || window.canvas, "touchstart");
    keyDown({ key: "a", code: "KeyA", timeStamp: 1 });
    const touch = { identifier: 1, clientX: 5, clientY: 5 };
    touchStart({ touches: [touch], changedTouches: [touch], timeStamp: 2 });
    document.body.dispatchEvent(new Event("custom", { bubbles: true }));
    assert.deepEqual(seen, [["keydown", true], ["keydown", true], ["touchstart", true], ["touchstart", true], ["custom", true]]);
    assert.equal(window.event, undefined);
  });

  await check("an on<type> handler that takes no argument reads it", () => {
    let code;
    window.onkeydown = function () { code = window.event.code; };
    keyDown({ key: "b", code: "KeyB", timeStamp: 3 });
    window.onkeydown = null;
    assert.equal(code, "KeyB");
  });

  await check("a dispatch inside another: the inner event, then the outer again; undefined after a throw", () => {
    const outer = new Event("outer");
    const inner = new Event("inner");
    const target = new EventTarget();
    const order = [];
    target.addEventListener("inner", () => { order.push(window.event === inner); throw new Error("thrown on purpose"); });
    target.addEventListener("outer", () => {
      order.push(window.event === outer);
      target.dispatchEvent(inner);
      order.push(window.event === outer);
    });
    target.dispatchEvent(outer);
    assert.deepEqual(order, [true, true, true]);
    assert.equal(reported.length, 1);
    assert.equal(window.event, undefined);
    // A host object runs its listeners its own way (the runtime's canvas); what that throws leaves no current event.
    const host = new EventTarget();
    host._runListeners = () => { throw new Error("the host's listeners threw"); };
    assert.throws(() => host.dispatchEvent(new Event("x")), /the host's listeners threw/);
    assert.equal(window.event, undefined, "after a host's own listeners threw");
  });

  await check("portrait: orientation 0; landscape: 90 and one orientationchange", () => {
    assert.equal(window.orientation, 0);
    const fired = [];
    window.addEventListener("orientationchange", (e) => fired.push([e.type, window.orientation, window.event === e]));
    let handler = 0;
    window.onorientationchange = () => { handler++; };
    resize(800, 400);
    assert.equal(window.orientation, 90);
    assert.deepEqual(fired, [["orientationchange", 90, true]]);
    resize(900, 500);
    assert.equal(fired.length, 1, "a resize that keeps the orientation fires none");
    resize(400, 800);
    assert.equal(window.orientation, 0);
    assert.equal(fired.length, 2);
    assert.equal(handler, 2);
    window.onorientationchange = null;
  });

  await check("270 is -90", () => {
    const orientation = window.screen.orientation;
    const angle = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(orientation), "angle");
    Object.defineProperty(orientation, "angle", { configurable: true, get: () => 270 });
    try { assert.equal(window.orientation, -90); } finally { delete orientation.angle; }
    assert.ok(angle);
  });

  await check("assigning either replaces it", () => {
    window.orientation = "mine";
    assert.equal(window.orientation, "mine");
    window.event = 5;
    assert.equal(window.event, 5);
    keyDown({ key: "c", code: "KeyC", timeStamp: 4 });
    assert.equal(window.event, 5);
  });
}

if (failures) { console.error(`${failures} failed`); process.exit(1); }
console.log(`window-attributes tests${desktop ? " (desktop)" : ""}: all passed`);
