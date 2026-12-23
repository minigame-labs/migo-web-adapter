// Where the composite lays a canvas out: one CSS dimension keeps the canvas's shape, as a replaced element's auto size
// does, and a transform moves the box -- a percentage of its own size, the `left: 50%; top: 50%;
// transform: translate(-50%, -50%)` that LittleJS (and many pages) centre a canvas with, which drew it from the
// screen's centre to the right and down.

import assert from "node:assert/strict";
import { boxOf, placementOf } from "../src/layout.js";

const canvas = (width, height, style) => ({ width, height, style, getContext() {} });

// LittleJS's layers, on a 390 x 844 window.
assert.deepEqual(
  boxOf(canvas(720, 1280, { position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)", height: "100%" }), 390, 844),
  { left: 195 - 844 * 720 / 1280 / 2, top: 0, width: 844 * 720 / 1280, height: 844 },
  "centred, as tall as the window and as wide as its shape makes it");

// One dimension keeps the shape; both, or neither, are what they say.
assert.deepEqual(boxOf(canvas(200, 100, { width: "300px" }), 390, 844), { left: 0, top: 0, width: 300, height: 150 });
assert.deepEqual(boxOf(canvas(200, 100, { width: "300px", height: "50px" }), 390, 844), { left: 0, top: 0, width: 300, height: 50 });
assert.deepEqual(boxOf(canvas(200, 100, {}), 390, 844), { left: 0, top: 0, width: 200, height: 100 });

// A transform's functions, applied right to left about the box's centre, as Chromium 159 lays them out; `left` places a
// positioned box only.
assert.deepEqual(boxOf(canvas(100, 100, { left: "10px", transform: "translateX(5px) scale(2) translateY(-20%)" }), 390, 844),
  { left: -45, top: -90, width: 200, height: 200 });
assert.deepEqual(boxOf(canvas(100, 100, { position: "absolute", left: "10px", transform: "translateX(5px) scale(2) translateY(-20%)" }), 390, 844),
  { left: -35, top: -90, width: 200, height: 200 });
assert.deepEqual(boxOf(canvas(100, 100, { transform: "none" }), 390, 844), { left: 0, top: 0, width: 100, height: 100 });

// A turn, a skew or a mirror: the box is what holds the four corners the transform puts the canvas's at, as Chromium
// 159's getBoundingClientRect() reads on a 720 x 1280 window, and the canvas is not upright. LayaAir's landscape stage on
// a portrait screen, `transform: matrix(0, 1, -1, 0, 720, 0)` about its top left corner, covers the window; the
// adapter read the matrix's a and d alone, scaled the box to nothing, and the window showed none of the game.
const laya = canvas(1280, 720, { position: "absolute", left: "0px", top: "0px", width: "1280px", height: "720px",
  transform: "matrix(0,1,-1,0,720,0)", transformOrigin: "0px 0px 0px" });
assert.deepEqual(boxOf(laya, 720, 1280), { left: 0, top: 0, width: 720, height: 1280 });
assert.deepEqual(placementOf(laya, 720, 1280), { left: 0, top: 0, width: 720, height: 1280, upright: false,
  corners: { x0: 720, y0: 0, x1: 720, y1: 1280, x2: 0, y2: 0 }, contentWidth: 1280, contentHeight: 720 },
  "its top left corner at the window's top right, its top edge down the window's right side");
const box = (style, width, height) => boxOf(canvas(width, height, style), 720, 1280);
for (const style of [{ transform: "rotate(90deg)" }, { rotate: "90deg" }, { rotate: "z 90deg" }, { rotate: "0 0 1 0.25turn" }]) {
  assert.deepEqual(box(style, 200, 100), { left: 50, top: -50, width: 100, height: 200 }, JSON.stringify(style));
}
// Near what Chromium reads: tan(45deg) is 0.9999999999999999 in double precision.
const near = (got, want, what) => {
  for (const [key, value] of Object.entries(want)) assert.ok(Math.abs(got[key] - value) < 1e-4, `${what}: ${key} ${got[key]}`);
};
near(box({ transform: "skewX(45deg)" }, 100, 100), { left: -50, top: 0, width: 200, height: 100 }, "skewX");
assert.deepEqual(box({ position: "absolute", left: "10px", top: "20px", transform: "scaleX(-1)" }, 100, 50),
  { left: 10, top: 20, width: 100, height: 50 });
assert.equal(placementOf(canvas(100, 50, { transform: "scaleX(-1)" }), 720, 1280).upright, false, "mirrored");
assert.deepEqual(box({ position: "absolute", left: "100px", top: "100px", transform: "rotate(0.5turn)" }, 100, 50),
  { left: 100, top: 100, width: 100, height: 50 });
assert.deepEqual(box({ position: "absolute", left: "0", top: "0", transformOrigin: "0 0",
  transform: "matrix3d(0,1,0,0,-1,0,0,0,0,0,1,0,300,0,0,1)" }, 200, 100), { left: 200, top: 0, width: 100, height: 200 });
// `translate`, then `rotate`, then `scale`, then `transform`.
assert.deepEqual(box({ position: "absolute", left: "100px", top: "100px", translate: "10px 20px", rotate: "90deg",
  scale: "2 1", transform: "translateX(5px)" }, 100, 50), { left: 135, top: 55, width: 50, height: 200 });
// Any angle: Chromium's [94.19873046875, 78.349365234375, 111.6025390625, 93.30126953125], in single precision.
near(box({ position: "absolute", left: "100px", top: "100px", transform: "rotate(30deg)" }, 100, 50),
  { left: 94.19873046875, top: 78.349365234375, width: 111.6025390625, height: 93.30126953125 }, "rotate(30deg)");
assert.equal(placementOf(canvas(100, 50, { transform: "translate(5px) scale(2)" }), 720, 1280).upright, true,
  "a box moved and scaled is upright");

console.log("layout-box tests: all passed");
