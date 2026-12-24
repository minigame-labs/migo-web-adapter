// `canvas` on the window is the page's, as a browser has it. Run with `node tests/window-canvas-named.test.mjs`.
//
// Migo presents one canvas, the screen, which the adapter also publishes as `window.canvas` for the engines that look for it
// there. A page that writes `canvas.width` over its own `<canvas id="canvas">`, never declaring `canvas`, means that element (HTML:
// an element with an id is a property of the window): the Khronos suite's rendering/canvas-alpha-bug sized a 128 x 128 canvas's
// texture by it and got the screen's 720, a texture that is not a power of two, which WebGL 1 samples as black.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 720, windowHeight: 1280, screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  onWindowResize: () => {},
  onError: () => {},
  createImage: () => ({}),
  // A native canvas converts what is assigned to its size, as a browser's does.
  createCanvas: () => {
    const size = { width: 300, height: 150 };
    return {
      getContext: () => ({}),
      get width() { return size.width; },
      set width(value) { size.width = Number(value); },
      get height() { return size.height; },
      set height(value) { size.height = Number(value); },
    };
  },
};

await import("../src/index.js");
const { theScreen } = await import("../src/screen.js");
const screen = theScreen();
assert.ok(screen, "the screen is held");

// With no element named "canvas" it is the screen.
assert.equal(globalThis.canvas, screen);
assert.equal(typeof canvas, "object");
assert.equal(canvas, screen, "the bare identifier");

// The first canvas a page makes after the load is the screen's; the page's own is the second.
document.createElement("canvas");
const holder = document.createElement("div");
holder.innerHTML = '<canvas id="canvas" width="128" height="128"></canvas>';
document.body.appendChild(holder);
const element = document.getElementById("canvas");
assert.ok(element && element !== screen, "a canvas of the page's own");
assert.equal(element.width, 128);

// An element with the id is the identifier, wherever it is made or removed.
assert.equal(globalThis.canvas, element);
assert.equal(canvas.width, 128, "what a page that sizes a texture by canvas.width reads");
assert.equal(window.canvas, element);
holder.remove();
assert.equal(globalThis.canvas, screen, "gone with its element");

// Only a canvas is `canvas`: a <div id=canvas> leaves the screen.
const div = document.createElement("div");
div.id = "canvas";
document.body.appendChild(div);
assert.equal(globalThis.canvas, screen);
div.remove();

// The adapter's own hold of the screen does not depend on it.
assert.equal(theScreen(), screen);
assert.equal(document.getElementById("GameCanvas"), screen);
assert.equal(typeof GameCanvas, "undefined", "which no page has in its document");

// The page's own <canvas id="GameCanvas"> is what the id finds, as every Cocos Creator page has one: a page that shows it
// once its scene has loaded showed the screen instead, and its canvas stayed `display: none`.
const cocos = document.createElement("div");
cocos.innerHTML = '<canvas id="GameCanvas" style="display: none"></canvas>';
document.body.appendChild(cocos);
assert.equal(document.getElementById("GameCanvas"), cocos.firstChild);
assert.equal(document.getElementById("GameCanvas"), document.querySelector("#GameCanvas"));
assert.equal(GameCanvas, cocos.firstChild);
cocos.remove();
assert.equal(document.getElementById("GameCanvas"), screen, "and the screen again without it");

// An assignment replaces it, as a classic script's `var canvas = ...` does, element or not.
document.body.appendChild(holder);
assert.equal(globalThis.canvas, element);
const own = document.createElement("canvas");
globalThis.canvas = own;
assert.equal(globalThis.canvas, own, "the page's replacement, though its element is in the document");
assert.equal(canvas, own);
assert.equal(theScreen(), screen, "the screen is still the adapter's");
const descriptor = Object.getOwnPropertyDescriptor(globalThis, "canvas");
assert.equal(descriptor.value, own);
assert.equal(descriptor.writable, true);
assert.equal(descriptor.configurable, true);

console.log("window-canvas-named ok");
