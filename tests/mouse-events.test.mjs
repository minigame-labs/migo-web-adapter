// The events a browser makes of a tap, of a mouse's buttons and of its wheel. Run with `node tests/mouse-events.test.mjs`.
//
// Contract, as Chromium has it:
//  - A tap of a finger is followed by mousemove, mousedown, mouseup and click; a cancelled touchstart or touchend, a drag,
//    a long press and a second finger make none; a cancelled pointerdown leaves the click alone.
//  - The main button makes click, and dblclick on the second of two; the others auxclick, and the right one contextmenu.
//  - A click goes to the nearest element that holds where the button went down and where it came up.
//  - mouseover/mouseenter and mouseout/mouseleave follow the mouse from element to element.
//  - `buttons` and the modifier keys are what is held. The wheel's deltas are pixels, where the mouse is, and a page that
//    knows only `mousewheel` hears it.

import assert from "node:assert/strict";

let touchStart, touchMove, touchEnd, mouseDown, mouseMove, mouseUp, wheel, keyDown, keyUp;
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ width: 400, height: 800, getContext: () => ({}) }),
  createInnerAudioContext: () => ({ onCanplay(){}, onPlay(){}, onPause(){}, onEnded(){}, onError(){}, play(){}, pause(){}, seek(){} }),
  getStorageInfoSync: () => ({ keys: [] }), getStorageSync: () => "", setStorageSync: () => {}, removeStorageSync: () => {}, clearStorageSync: () => {},
  request: () => ({ abort() {} }), connectSocket: () => ({ onOpen(){}, onMessage(){}, onClose(){}, onError(){}, send(){}, close(){} }),
  onTouchStart: (cb) => { touchStart = cb; }, onTouchMove: (cb) => { touchMove = cb; }, onTouchEnd: (cb) => { touchEnd = cb; }, onTouchCancel: () => {},
  onMouseDown: (cb) => { mouseDown = cb; }, onMouseMove: (cb) => { mouseMove = cb; }, onMouseUp: (cb) => { mouseUp = cb; },
  onWheel: (cb) => { wheel = cb; }, onKeyDown: (cb) => { keyDown = cb; }, onKeyUp: (cb) => { keyUp = cb; },
};
await import("../src/index.js");
const { document } = globalThis;

const MOUSE = ["mousemove", "mousedown", "mouseup", "click", "dblclick", "auxclick", "contextmenu"];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const undo = [];
function listen(target, type, fn) {
  target.addEventListener(type, fn);
  undo.push(() => target.removeEventListener(type, fn));
}
function record(types = MOUSE, target = document) {
  const seen = [];
  for (const type of types) listen(target, type, (event) => seen.push(event));
  return seen;
}
const names = (events) => events.map((event) => event.type);
let clock = 0;
const point = (x, y, identifier = 0) => ({ identifier, clientX: x, clientY: y });
const finger = {
  down: (...points) => touchStart({ touches: points, changedTouches: [points[points.length - 1]], timeStamp: clock }),
  move: (p) => touchMove({ touches: [p], changedTouches: [p], timeStamp: clock }),
  up: (p, rest = []) => touchEnd({ touches: rest, changedTouches: [p], timeStamp: clock }),
};
const mouse = {
  down: (x, y, button = 0) => mouseDown({ x, y, button, timeStamp: clock }),
  move: (x, y) => mouseMove({ x, y, button: 0, movementX: 0, movementY: 0, timeStamp: clock }),
  up: (x, y, button = 0) => mouseUp({ x, y, button, timeStamp: clock }),
};
const TAP = [["mousemove", 0], ["mousedown", 1], ["mouseup", 0], ["click", 0]];

let failures = 0;
async function check(name, fn) {
  for (const off of undo.splice(0)) off();
  clock += 10000;
  try { await fn(); console.log("ok -", name); } catch (error) { failures++; console.error("FAIL -", name, "\n   ", error.message); }
}

await check("the first tap makes its click once no mouse press has come with it, a later one at once", async () => {
  const seen = record();
  finger.down(point(10, 20));
  clock += 50;
  finger.up(point(10, 20));
  assert.deepEqual(names(seen), []);
  await wait(150);
  assert.deepEqual(seen.map((event) => [event.type, event.buttons]), TAP);
  seen.length = 0;
  finger.down(point(10, 20));
  finger.up(point(12, 21));
  assert.deepEqual(names(seen), ["mousemove", "mousedown", "mouseup", "click"]);
  const click = seen[3];
  assert.ok(click instanceof globalThis.PointerEvent);
  assert.deepEqual([click.pointerType, click.pointerId, click.clientX, click.clientY, click.detail, click.isTrusted, click.timeStamp],
    ["touch", 2, 12, 21, 1, true, clock]);
});

await check("a cancelled touchstart or touchend, a drag, a long press and a second finger make no click", async () => {
  const seen = record();
  let cancel = "touchstart";
  for (const type of ["touchstart", "touchend"]) listen(document, type, (event) => { if (type === cancel) event.preventDefault(); });
  finger.down(point(10, 20)); finger.up(point(10, 20));
  cancel = "touchend";
  finger.down(point(10, 20)); finger.up(point(10, 20));
  cancel = "";
  finger.down(point(10, 20)); finger.move(point(60, 20)); finger.up(point(60, 20));
  finger.down(point(10, 20)); clock += 700; finger.up(point(10, 20));
  finger.down(point(10, 20)); finger.down(point(10, 20), point(90, 20, 1)); finger.up(point(90, 20, 1), [point(10, 20)]); finger.up(point(10, 20));
  await wait(150);
  assert.deepEqual(names(seen), []);
});

await check("a cancelled pointerdown leaves a tap its click alone", async () => {
  const seen = record();
  listen(document, "pointerdown", (event) => event.preventDefault());
  finger.down(point(10, 20)); finger.up(point(10, 20));
  assert.deepEqual(names(seen), ["click"]);
});

await check("two clicks are a double click; two far apart in time are not", async () => {
  const seen = record();
  for (let i = 0; i < 2; i++) { mouse.down(10, 20); mouse.up(10, 20); clock += 100; }
  await wait(150);
  assert.deepEqual(seen.map((event) => [event.type, event.detail]),
    [["mousedown", 1], ["mouseup", 1], ["click", 1], ["mousedown", 2], ["mouseup", 2], ["click", 2], ["dblclick", 2]]);
  seen.length = 0;
  clock += 1000;
  mouse.down(10, 20); mouse.up(10, 20);
  await wait(1);
  assert.deepEqual(seen.map((event) => [event.type, event.detail]), [["mousedown", 1], ["mouseup", 1], ["click", 1]]);
});

await check("the right button makes auxclick and contextmenu, the middle one auxclick, and `buttons` says what is held", async () => {
  const seen = record();
  mouse.down(10, 20, 2); mouse.move(11, 20); mouse.up(11, 20, 2);
  mouse.down(10, 20, 1); mouse.up(10, 20, 1);
  await wait(1);
  assert.deepEqual(seen.map((event) => [event.type, event.button, event.buttons]), [
    ["mousedown", 2, 2], ["mousemove", 0, 2], ["mouseup", 2, 0], ["auxclick", 2, 0], ["contextmenu", 2, 0],
    ["mousedown", 1, 4], ["mouseup", 1, 0], ["auxclick", 1, 0],
  ]);
});

await check("a button pressed while another is held is a pointermove", async () => {
  const seen = record(["pointerdown", "pointermove", "pointerup"]);
  mouse.down(10, 20, 0); mouse.down(10, 20, 2); mouse.up(10, 20, 0); mouse.up(10, 20, 2);
  await wait(1);
  assert.deepEqual(seen.map((event) => [event.type, event.button, event.buttons]),
    [["pointerdown", 0, 1], ["pointermove", 2, 3], ["pointermove", 0, 2], ["pointerup", 2, 0]]);
});

// Two page canvases the screen composites, one above the other.
document._mainCanvasRouted = true;
const [upper, lower] = [100, 400].map((top) => {
  const element = document.createElement("canvas");
  element.width = element.height = 200;
  Object.assign(element.style, { position: "absolute", left: "100px", top: `${top}px` });
  document.body.appendChild(element);
  return element;
});
const nameOf = (node) => (node === upper ? "upper" : node === lower ? "lower" : node === document.body ? "body" : node && node.tagName);

await check("a click goes to what holds both ends of its press", async () => {
  const seen = record(["click"]);
  mouse.down(150, 150); mouse.up(150, 150);
  clock += 1000;
  mouse.down(150, 150); mouse.up(150, 450);
  await wait(1);
  assert.deepEqual(seen.map((event) => nameOf(event.target)), ["upper", "body"]);
});

await check("the mouse is told in and out of an element", async () => {
  mouse.move(5, 5);
  await wait(1);
  const seen = [];
  for (const [name, element] of [["upper", upper], ["lower", lower]]) {
    for (const type of ["mouseover", "mouseenter", "mouseout", "mouseleave"]) {
      listen(element, type, (event) => seen.push(`${name} ${type} ${nameOf(event.relatedTarget)}`));
    }
  }
  mouse.move(150, 150); mouse.move(160, 150); mouse.move(150, 450);
  await wait(1);
  assert.deepEqual(seen, ["upper mouseover body", "upper mouseenter body", "upper mouseout lower", "upper mouseleave lower",
    "lower mouseover upper", "lower mouseenter upper"]);
});

await check("the modifier keys held are on the mouse's events and the wheel's", async () => {
  const seen = record(["mousedown", "pointerdown", "wheel"]);
  const key = { key: "Control", code: "ControlLeft", shiftKey: false, altKey: false, metaKey: false, repeat: false, timeStamp: clock };
  keyDown({ ...key, ctrlKey: true });
  mouse.down(10, 20);
  wheel({ deltaX: 0, deltaY: 3, deltaZ: 0, deltaMode: 1, timeStamp: clock });
  mouse.up(10, 20);
  await wait(1);
  keyUp({ ...key, ctrlKey: false });
  mouse.down(10, 20); mouse.up(10, 20);
  await wait(1);
  assert.deepEqual(seen.map((event) => `${event.type} ${event.ctrlKey}`).sort(),
    ["mousedown false", "mousedown true", "pointerdown false", "pointerdown true", "wheel true"]);
});

await check("the wheel is in pixels, where the mouse is, and heard as mousewheel by a page that knows only that", async () => {
  mouse.move(150, 450);
  await wait(1);
  const seen = [];
  const note = (event) => seen.push([event.type, nameOf(event.target), event.clientX, event.clientY, Math.round(event.deltaY), event.deltaMode, event.wheelDelta]);
  listen(lower, "mousewheel", note);
  wheel({ deltaX: 0, deltaY: 3, deltaZ: 0, deltaMode: 1, timeStamp: clock });
  listen(lower, "wheel", note);
  wheel({ deltaX: 0, deltaY: -10, deltaZ: 0, deltaMode: 0, timeStamp: clock });
  assert.deepEqual(seen, [["mousewheel", "lower", 150, 450, 100, 0, -120], ["wheel", "lower", 150, 450, -10, 0, 12]]);
});

if (failures > 0) { console.error(`\n${failures} failing`); process.exit(1); }
console.log("\nmouse-events: ok");
