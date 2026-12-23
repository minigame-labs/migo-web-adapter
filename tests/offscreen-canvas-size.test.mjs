// OffscreenCanvas's `width` and `height` are `[EnforceRange] unsigned long long` (HTML). Run with
// `node tests/offscreen-canvas-size.test.mjs`.
//
// Contract:
//  - A value that is not a finite number, or that is negative or past 2^53 - 1 once its fraction is dropped, is a
//    TypeError, and the size is left as it was (web-platform-tests' 2d.canvas.host.size.attributes.parse.* and
//    size.invalid.attributes.idl, offscreen).
//  - Any other value is truncated and handed to the host canvas's own member, which sizes the canvas.
//  - The members are not enumerable, as an interface's are not.

import assert from "node:assert/strict";

const sizes = [];
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  // A host canvas sizes itself through accessors on its prototype, as the runtime's does.
  createCanvas: () => {
    const proto = {
      get width() { return this._w; },
      set width(value) { sizes.push(["width", value]); this._w = value; },
      get height() { return this._h; },
      set height(value) { sizes.push(["height", value]); this._h = value; },
      getContext() { return null; },
    };
    const canvas = Object.create(proto);
    canvas._w = 300;
    canvas._h = 150;
    return canvas;
  },
};

const { OffscreenCanvas } = await import("../src/offscreen-canvas.js");

let failed = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    failed++;
    console.log(`not ok - ${name}\n${error.stack}`);
  }
}

check("a value outside the range, or not a number, throws and leaves the size", () => {
  const canvas = new OffscreenCanvas(100, 50);
  for (const value of ["100em", "#!?", "-100", "100%", "100#!?", 200 - 2 ** 32, -1, NaN, Infinity, 2 ** 53]) {
    assert.throws(() => { canvas.width = value; }, TypeError, `width = ${String(value)}`);
    assert.throws(() => { canvas.height = value; }, TypeError, `height = ${String(value)}`);
  }
  assert.equal(canvas.width, 100);
  assert.equal(canvas.height, 50);
});

check("any other value is truncated and sizes the host canvas", () => {
  const canvas = new OffscreenCanvas(100, 50);
  sizes.length = 0;
  canvas.width = "120";
  canvas.height = 7.9;
  assert.equal(canvas.width, 120);
  assert.equal(canvas.height, 7);
  canvas.width = -0.5;
  assert.ok(Object.is(canvas.width, 0), "-0.5 is 0, not -0");
  assert.deepEqual(sizes, [["width", 120], ["height", 7], ["width", 0]]);
});

check("the members are not enumerable", () => {
  const canvas = new OffscreenCanvas(1, 1);
  assert.ok(!Object.keys(canvas).includes("width"));
  assert.ok(!Object.keys(canvas).includes("height"));
  assert.ok("width" in canvas && "height" in canvas);
});

if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
