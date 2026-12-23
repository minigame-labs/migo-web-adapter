// OffscreenCanvas's getContext takes an `OffscreenRenderingContextId` (HTML). Run with
// `node tests/offscreen-canvas-context-id.test.mjs`.
//
// Contract:
//  - A name outside the enumeration ("2D", "", "experimental-webgl", "webgl ") is a TypeError, and the host canvas
//    is not asked (web-platform-tests' 2d.canvas.context.casesensitive and emptystring, offscreen).
//  - No name at all is a TypeError (2d.canvas.context.arguments.missing, offscreen).
//  - A name in it reaches the host canvas as a string, with its options, WebGL's with a page's defaults.

import assert from "node:assert/strict";

const asked = [];
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => {
    const proto = {
      get width() { return this._w; },
      set width(value) { this._w = value; },
      get height() { return this._h; },
      set height(value) { this._h = value; },
      getContext(type, options) { asked.push([type, options]); return { type }; },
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

check("a name outside the enumeration throws and asks the host nothing", () => {
  const canvas = new OffscreenCanvas(10, 10);
  asked.length = 0;
  for (const name of ["2D", "", "experimental-webgl", "webgl ", "WebGL", "null", null, undefined]) {
    assert.throws(() => canvas.getContext(name), TypeError, `getContext(${JSON.stringify(name)})`);
  }
  assert.throws(() => canvas.getContext(Symbol("2d")), TypeError, "a Symbol");
  assert.deepEqual(asked, []);
});

check("no name at all throws", () => {
  const canvas = new OffscreenCanvas(10, 10);
  assert.throws(() => canvas.getContext(), /1 argument required/);
});

check("a name in the enumeration reaches the host canvas", () => {
  const canvas = new OffscreenCanvas(10, 10);
  asked.length = 0;
  assert.deepEqual(canvas.getContext("2d", { alpha: false }), { type: "2d" });
  assert.deepEqual(canvas.getContext({ toString: () => "webgl2" }), { type: "webgl2" });
  assert.deepEqual(asked[0], ["2d", { alpha: false }]);
  assert.equal(asked[1][0], "webgl2", "the name as the enumeration's string");
  assert.equal(asked[1][1].antialias, true, "WebGL's options carry a page's defaults");
  assert.equal(Object.keys(canvas).includes("getContext"), false, "getContext is not enumerable");
  assert.equal(canvas.getContext.length, 1);
});

if (failed) {
  console.log(`${failed} check(s) failed`);
  process.exit(1);
}
