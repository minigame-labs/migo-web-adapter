// The screen shown where the page's CSS puts it (src/display.js). A page that keeps its game's shape by leaving bars at
// the sides of the window sizes and places its canvas by CSS -- Construct 3's letterbox: a 720 x 540 buffer in a box of
// its own, `margin-top` centring it. The runtime showed the screen stretched over the window whatever the box, out of
// shape, and the page's touches, taken against the box, were not on its picture. Now the runtime is given the box, how
// the screen is sampled there and the colours around it, when they change; and a touch beside it is not the canvas's.

import assert from "node:assert/strict";

const boxes = [];
const frames = [];
const touch = {};
let made = 0;
function hostCanvas() {
  const canvas = {
    width: 0, height: 0, style: {},
    getContext(kind) {
      this._contextKind = kind;
      return this._context || (this._context = { kind });
    },
    toDataURL: () => "data:,",
  };
  if (made++ === 0) canvas._presentInBox = (...box) => { boxes.push(box); };
  return canvas;
}

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 1000, windowHeight: 500, screenWidth: 1000, screenHeight: 500, pixelRatio: 2 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 1000, screenHeight: 500, pixelRatio: 2 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: hostCanvas,
  onTouchStart: (listener) => { touch.start = listener; }, onTouchMove: () => {}, onTouchEnd: (listener) => { touch.end = listener; },
  onTouchCancel: () => {},
};
globalThis.requestAnimationFrame = (callback) => frames.push(callback);
globalThis.cancelAnimationFrame = () => {};
const frame = () => {
  requestAnimationFrame(() => {});
  boxes.length = 0;
  for (const callback of frames.splice(0)) callback(16);
};

await import("../src/index.js");
const { document } = globalThis;
await new Promise((resolve) => setTimeout(resolve, 20));     // DOMContentLoaded has fired

const holder = document.createElement("div");
document.body.appendChild(holder);
const screen = document.createElement("canvas");
assert.equal(screen, globalThis.canvas, "the first canvas made once the document is ready is the screen");
screen.width = 720; screen.height = 540;
holder.appendChild(screen);
document.body.style.margin = "0";

// Without a CSS size the screen is the window, as the platform has it.
frame();
assert.deepEqual(boxes, []);
screen.style.cssText = "width: auto; height: auto";
frame();
assert.deepEqual(boxes, [], "`auto` is no size");

// Sized to fill the window, by 100% or in pixels a fraction off.
for (const size of ["width: 100%; height: 500px", "width: 1000.3px; height: 499.8px", "position: absolute; left: -10px; top: -10px; width: 1100px; height: 600px"]) {
  screen.style.cssText = size;
  frame();
  assert.deepEqual(boxes, [], size);
}

// The letterbox: 600 x 450 in the middle of the window, in fractions of it, over what a browser shows behind a page.
screen.style.cssText = "position: absolute; left: 200px; width: 600px; height: 450px; margin-top: 25px";
frame();
assert.deepEqual(boxes, [[0.2, 0.05, 0.6, 0.9, true, "#ffffff"]]);
frame();
assert.deepEqual(boxes, [], "given again only when it changes");

// The colours around it: the page's, and those of what fills the window -- not the canvas's own, nor that of a holder
// that covers a part of the window, which the runtime's one colour cannot show.
document.body.style.backgroundColor = "#204060";
screen.style.backgroundColor = "red";
holder.style.cssText = "position: absolute; left: 0; top: 0; width: 1000px; height: 500px; background-color: black";
frame();
assert.deepEqual(boxes, [[0.2, 0.05, 0.6, 0.9, true, "#ffffff", "rgb(32, 64, 96)", "black"]]);
holder.style.width = "900px";
frame();
assert.deepEqual(boxes, [[0.2, 0.05, 0.6, 0.9, true, "#ffffff", "rgb(32, 64, 96)"]]);
// The body's own box alone has its background when the root has one: here it is no higher than what it holds, nothing.
document.documentElement.style.backgroundColor = "#101010";
frame();
assert.deepEqual(boxes, [[0.2, 0.05, 0.6, 0.9, true, "#ffffff", "rgb(16, 16, 16)"]]);
document.documentElement.style.backgroundColor = "";
document.body.style.backgroundColor = "";
holder.style.cssText = "";
screen.style.backgroundColor = "";
frame();
assert.deepEqual(boxes, [[0.2, 0.05, 0.6, 0.9, true, "#ffffff"]]);

// Where a touch lands: in the box, the canvas; beside it, the page.
const hits = [];
for (const [name, target] of [["canvas", screen], ["body", document.body]]) {
  target.addEventListener("touchstart", (event) => { if (event.target === target) hits.push(name); });
}
const tap = (x, y) => {
  const contact = { identifier: 0, clientX: x, clientY: y, pageX: x, pageY: y };
  touch.start({ touches: [contact], changedTouches: [contact], timeStamp: 1 });
  touch.end({ touches: [], changedTouches: [contact], timeStamp: 2 });
};
tap(210, 30);
tap(190, 30);
tap(790, 470);
tap(500, 480);
assert.deepEqual(hits, ["canvas", "body", "canvas", "body"]);
assert.equal(document.elementFromPoint(210, 30), screen);
assert.equal(document.elementFromPoint(190, 30), document.body);

// `image-rendering: pixelated`: by the nearest pixel, in the box and -- a buffer of other pixels than the window's --
// filling the window; one of the window's own pixels needs no sampling.
screen.style.imageRendering = "pixelated";
frame();
assert.deepEqual(boxes, [[0.2, 0.05, 0.6, 0.9, false, "#ffffff"]]);
screen.style.cssText = "width: 100%; height: 500px; image-rendering: pixelated";
frame();
assert.deepEqual(boxes, [[0, 0, 1, 1, false]]);
screen.width = 2000; screen.height = 1000;
frame();
assert.deepEqual(boxes, [[]], "no box");

// A timer that moves it, in a page that asks for no frames, has it moved when a timer task looks again.
frames.length = 0; boxes.length = 0;
screen.style.cssText = "position: absolute; left: 100px; width: 800px; height: 500px";
await new Promise((resolve) => setTimeout(resolve, 300));
assert.deepEqual(boxes, [[0.1, 0, 0.8, 1, true, "#ffffff"]]);

// Turned by a transform it is no box, and out of the document it is not where its CSS says.
screen.style.transform = "rotate(90deg)";
frame();
assert.deepEqual(boxes, [[]]);
screen.style.transform = "";
frame();
assert.deepEqual(boxes, [[0.1, 0, 0.8, 1, true, "#ffffff"]]);
holder.removeChild(screen);
frame();
assert.deepEqual(boxes, [[]]);
holder.appendChild(screen);

// A runtime without boxes shows the screen over the whole window, and it is hit all over it.
delete screen._presentInBox;
hits.length = 0;
frame();
tap(50, 30);
assert.deepEqual(hits, ["canvas"]);

console.log("display-box ok");
