// What browser libraries ask of the window and its elements before they use them: the window's and its elements'
// `Object.prototype.toString` tags (Konva builds its DOM only for "[object Window]"; Two.js takes a canvas or an image
// as a texture only as "[object HTMLCanvasElement]" / "[object HTMLImageElement]"), and the document's window
// (`document.defaultView`, through which Paper.js reads a canvas's computed style).

import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ width: 0, height: 0, getContext() { return {}; }, toDataURL: () => "data:," }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};

await import("../src/index.js");
const tag = (value) => Object.prototype.toString.call(value);

assert.equal(tag(globalThis), "[object Window]", "the window");
assert.equal(tag(window), "[object Window]");
assert.equal(tag(document.createElement("canvas")), "[object HTMLCanvasElement]", "a canvas");
assert.equal(tag(globalThis.canvas), "[object HTMLCanvasElement]", "the screen");
assert.equal(tag(new Image()), "[object HTMLImageElement]", "an image");
assert.equal(tag(document.createElement("img")), "[object HTMLImageElement]");
assert.equal(document.defaultView, globalThis, "the document's window");
const canvas = document.createElement("canvas");
assert.equal(canvas.ownerDocument.defaultView.getComputedStyle(canvas, "").paddingLeft, "0px", "Paper.js's way to a style");

console.log("dom-identity tests: all passed");
