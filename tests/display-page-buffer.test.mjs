// A page's picture is the page's, the screen though it is. The first canvas a page makes once it is ready is handed the
// screen, and p5.js makes that one for a picture: `loadImage` in `preload` makes a canvas, draws the picture in it, and the
// sketch's own canvas is made and put in the document afterwards. The page's background, painted into the screen beneath the
// document's canvases, was painted over the picture, and the sketch drew a white one.

import assert from "node:assert/strict";

const made = [];
const frames = [];
const painted = [];
const layers = [];
const contextOf = (canvas, kind) => ({
  kind, canvas, fillStyle: "#000000", globalAlpha: 1,
  setTransform() {}, clearRect() { painted.push(["clear", canvas.n]); }, fillRect() { painted.push(["fill", canvas.n, this.fillStyle]); },
  drawImage(source) { painted.push(["draw", canvas.n, source.n]); },
});
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 2 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 400, screenHeight: 800, pixelRatio: 2 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => {
    const canvas = {
      n: made.length, width: made.length === 0 ? 800 : 300, height: made.length === 0 ? 1600 : 150, style: {}, toDataURL: () => "data:,",
      getContext(kind) {
        if (this._context) return this._contextKind === kind ? this._context : null;
        this._contextKind = kind;
        this._context = contextOf(this, kind);
        return this._context;
      },
      _presentAsLayer(order, left, top, width, height) { layers.push([this.n, order, left, top, width, height]); },
      _withdrawLayer() { layers.push(["withdraw", this.n]); },
    };
    made.push(canvas);
    return canvas;
  },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
globalThis.requestAnimationFrame = (callback) => { frames.push(callback); return frames.length; };
globalThis.cancelAnimationFrame = () => {};

await import("../src/index.js");
const { document } = globalThis;
const screen = globalThis.canvas;
const frame = () => {
  painted.length = 0;
  layers.length = 0;
  globalThis.requestAnimationFrame(() => {});
  for (const callback of frames.splice(0)) callback(0);
};
await new Promise((resolve) => setTimeout(resolve, 20));
assert.equal(document.readyState, "complete");

const picture = document.createElement("canvas");
assert.equal(picture, screen, "the first canvas made once the document is ready is handed the screen");
picture.width = 200;
picture.height = 100;
picture.getContext("2d");
const sketch = document.createElement("canvas");
sketch.width = 400;
sketch.height = 800;
sketch.getContext("2d");
document.body.appendChild(sketch);

frame();
const stage = made[made.length - 1];
assert.ok(stage !== screen && stage !== sketch, "a canvas of the adapter's own is made");
assert.deepEqual([stage.width, stage.height], [800, 1600], "over the whole window, in its pixels");
assert.deepEqual(painted, [["clear", stage.n], ["fill", stage.n, "#ffffff"]], "the page's background is painted there, not into the picture");
// Placed in the screen's pixels, which are the picture's now: the stage over the window, the sketch over the stage.
assert.deepEqual(layers, [[stage.n, 0, 0, 0, 200, 100], [sketch.n, 1, 4, 1, 200, 100]]); // <body>'s 8 px margin
assert.deepEqual([picture.width, picture.height], [200, 100]);

frame();
assert.deepEqual(painted, [], "and painted once");
assert.equal(made.length, stage.n + 1, "on the one stage");

// The picture put in the document is a canvas the page shows, and the screen it is: no stage then.
document.body.insertBefore(picture, sketch);
frame();
assert.ok(layers.some(([what, n]) => what === "withdraw" && n === stage.n), "the stage is withdrawn");
assert.deepEqual(painted, []);

console.log("display-page-buffer tests: all passed");
