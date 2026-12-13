// The canvases the window shows are stacked as CSS stacks them: a positioned canvas's z-index puts it above or below the
// others, document order decides among equals, and a canvas that is not positioned has no z-index. LittleJS's 2D overlay
// (z-index 1, appended first) is drawn over its WebGL canvas, so the title text on it is seen.
import assert from "node:assert/strict";

const made = [];
const hostCanvas = () => {
  const canvas = { n: made.length, width: 0, height: 0, style: {}, getContext: () => ({}), toDataURL: () => "data:," };
  made.push(canvas);
  return canvas;
};
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: hostCanvas,
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
await import("../src/index.js");
const { shownCanvases } = await import("../src/display.js");
const { document } = globalThis;

const make = (css, id) => {
  const canvas = document.createElement("canvas");
  canvas.id = id;
  canvas.width = 10; canvas.height = 10;
  canvas.style.cssText = css;
  document.body.appendChild(canvas);
  return canvas;
};
const order = () => shownCanvases(document.documentElement).map((canvas) => canvas.id);

// Document order when nothing sets a z-index.
make("", "a"); make("", "b"); make("", "c");
assert.deepEqual(order(), ["a", "b", "c"]);

// An overlay appended first, z-index 1, is above the canvas appended after it; a positioned z-index 0 stays in order.
for (const canvas of shownCanvases(document.documentElement)) document.body.removeChild(canvas);
make("position:absolute;top:50%;left:50%;z-index:1", "overlay");
make("position:absolute;top:50%;left:50%", "scene");
assert.deepEqual(order(), ["scene", "overlay"], "z-index 1 is above an auto one that comes after it");

// Negative goes below everything, a larger z-index above a smaller; equals keep document order.
make("position:relative;z-index:-1", "under");
make("position:absolute;z-index:5", "top");
make("position:absolute;z-index:1", "second");
assert.deepEqual(order(), ["under", "scene", "overlay", "second", "top"]);

// A canvas that is not positioned has no z-index: it stays where the document puts it.
for (const canvas of shownCanvases(document.documentElement)) document.body.removeChild(canvas);
make("z-index:9", "plain");
make("", "next");
assert.deepEqual(order(), ["plain", "next"], "z-index does not apply to a static element");
console.log("display-stacking ok");
