// The canvases a page stacks above the screen are presented by the runtime as layers over the screen's frame
// (src/display.js). The page's first canvas made once the document is ready is the screen; a second one, positioned
// over it by CSS (a title, an interface), is presented over its CSS box, at its opacity, smoothly or by the nearest
// pixel (`image-rendering`), in stacking order -- and nothing is drawn into the screen, whose pixels are the page's.
// A canvas under the screen is presented under its frame, and the colours the page paints beneath the screen are
// given to the runtime; one hidden or removed is withdrawn; when the screen is no longer among the page's canvases they
// are composited into it as before, each smoothed as its `image-rendering` says.

import assert from "node:assert/strict";

const reported = [];
globalThis.reportError = (error) => reported.push(error.message);

const made = [];
const frames = [];
const draws = [];
const layers = [];
const backdrops = [];
let hostIds = 0;
let layersSupported = true;

function hostCanvas() {
  const canvas = {
    n: made.length, width: 0, height: 0, style: {},
    getContext(kind) {
      if (this._context) return this._contextKind === kind ? this._context : null;
      this._contextKind = kind;
      this._context = kind === "2d" ? recordingContext(this) : { kind };
      return this._context;
    },
    toDataURL: () => "data:,",
  };
  // The runtime's layer hooks (runtime-v8's Canvas), recorded; the window canvas refuses them, as the runtime does.
  if (layersSupported) {
    canvas._presentAsLayer = function (order, left, top, width, height, opacity, smooth) {
      if (this.n === 0) throw new TypeError("The window canvas is not presented as a layer");
      layers.push(["present", this.n, order, left, top, width, height, opacity, smooth]);
    };
    canvas._withdrawLayer = function () { layers.push(["withdraw", this.n]); };
    canvas._presentUnderFrame = function (order, left, top, width, height, opacity, smooth) {
      if (this.n === 0) throw new TypeError("The window canvas is not presented as a layer");
      layers.push(["under", this.n, order, left, top, width, height, opacity, smooth]);
    };
    canvas._setBackdrop = function (...colors) {
      if (this.n !== 0) throw new TypeError("Only the window canvas has a backdrop.");
      backdrops.push(colors);
    };
  }
  made.push(canvas);
  return canvas;
}

function recordingContext(canvas) {
  return {
    canvas,
    // A context reads an opaque colour back as #rrggbb.
    fill: "#000000",
    get fillStyle() { return this.fill; },
    set fillStyle(value) {
      this.fill = String(value).replace(/^rgb\((\d+), (\d+), (\d+)\)$/, (_, ...rgb) => "#" + rgb.slice(0, 3).map((part) => Number(part).toString(16).padStart(2, "0")).join(""));
    },
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    globalCompositeOperation: "source-over",
    t: [1, 0, 0, 1, 0, 0],
    setTransform(...m) { this.t = m; },
    clearRect(x, y, w, h) { draws.push(["clear", x, y, w, h]); },
    fillRect(x, y, w, h) { draws.push(["fill", x, y, w, h]); },
    drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh) {
      if (this.t.join() === "1,0,0,1,0,0") draws.push(["draw", source.n, dx, dy, dw, dh, this.globalAlpha, this.imageSmoothingEnabled]);
      else draws.push(["drawTurned", source.n, ...this.t, dx, dy, dw, dh]);
    },
  };
}

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: hostCanvas,
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
globalThis.requestAnimationFrame = (callback) => { frames.push(callback); return ++hostIds; };
globalThis.cancelAnimationFrame = () => {};
const runHostFrame = (time = 16) => {
  const due = frames.splice(0);
  for (const callback of due) callback(time);
  return due.length;
};
const frame = () => {
  requestAnimationFrame(() => {});
  layers.length = 0;
  draws.length = 0;
  runHostFrame();
};

await import("../src/index.js");
const { document } = globalThis;
await new Promise((resolve) => setTimeout(resolve, 20));     // DOMContentLoaded has fired

// The game's scene: the screen, 3 screen pixels to a CSS pixel across and 2 down (a game that sizes its canvas to a
// shape of its own), so the two axes are scaled apart.
const scene = document.createElement("canvas");
assert.equal(scene, globalThis.canvas, "the first canvas made once the document is ready is the screen");
scene.width = 1170; scene.height = 1688;
scene.getContext("2d");
document.body.appendChild(scene);
frame();
assert.deepEqual(layers, [], "the screen alone: no layers");
assert.deepEqual(draws, [], "and nothing drawn into it");
assert.deepEqual(backdrops, [["#ffffff"]], "beneath it, what a browser shows behind a page without a background");
frame();
assert.equal(backdrops.length, 1, "given again only when it changes");

// The backgrounds of what the screen is in, outermost first, and its own, as the cascade gives them; the root's
// `color-scheme: dark` darkens what the browser shows behind the page. A page that runs from a timer alone has them
// given when a timer task looks again, with what the task drew, without a frame.
document.body.style.backgroundColor = "#204060";
scene.style.backgroundColor = "rgba(255, 0, 0, 0.5)";
frames.length = 0;
await new Promise((resolve) => setTimeout(resolve, 300));
assert.deepEqual(backdrops.at(-1), ["#ffffff", "rgb(32, 64, 96)", "rgba(255, 0, 0, 0.5)"]);
assert.equal(frames.length, 0, "a page with its screen alone asks for no frame for it");
document.documentElement.style.colorScheme = "dark";
frame();
assert.deepEqual(backdrops.at(-1), ["#121212", "rgb(32, 64, 96)", "rgba(255, 0, 0, 0.5)"]);
document.documentElement.style.colorScheme = "";
document.body.style.backgroundColor = "";
scene.style.backgroundColor = "";
frame();
assert.deepEqual(backdrops.at(-1), ["#ffffff"]);

// Its title, positioned over it: presented over its CSS box, in the screen's pixels, at its opacity, by the nearest
// pixel as `image-rendering: pixelated` asks. A game that runs from a timer alone, with no frame callback, has it found
// by a timer task once the quarter second since the last look has passed, and a rendering update asked for.
const title = document.createElement("canvas");
assert.notEqual(title, scene);
title.width = 130; title.height = 50;
title.style.cssText = "position: absolute; left: 0; top: 100px; width: 390px; height: 150px; opacity: 0.5; image-rendering: pixelated";
document.body.appendChild(title);
frames.length = 0;
await new Promise((resolve) => setTimeout(resolve, 300));
assert.ok(frames.length > 0, "a timer task finds the layer and asks for a rendering update");
layers.length = 0;
draws.length = 0;
runHostFrame();
assert.deepEqual(layers, [["present", title.n, 0, 0, 200, 1170, 300, 0.5, false]], "which presents it");
assert.deepEqual(draws, [], "nothing is drawn into the screen: its pixels are the page's");

// An interface above both, smoothed; the title stays the lowest.
const hud = document.createElement("canvas");
hud.width = 100; hud.height = 100;
hud.style.cssText = "position: absolute; left: 30px; top: 40px; width: 100px; height: 100px; z-index: 5";
document.body.appendChild(hud);
frame();
assert.deepEqual(layers, [
  ["present", title.n, 0, 0, 200, 1170, 300, 0.5, false],
  ["present", hud.n, 1, 90, 80, 300, 200, 1, true],
], "lowest first, each with its order");

// One stacked under the screen is presented under its frame, over its box, lowest first.
const under = document.createElement("canvas");
under.width = 10; under.height = 10;
under.style.cssText = "position: absolute; left: 10px; top: 20px; width: 50px; height: 60px; z-index: -1";
document.body.appendChild(under);
frame();
assert.deepEqual(layers, [
  ["under", under.n, 0, 30, 40, 150, 120, 1, true],
  ["present", title.n, 0, 0, 200, 1170, 300, 0.5, false],
  ["present", hud.n, 1, 90, 80, 300, 200, 1, true],
], "a canvas under the screen is a layer under its frame");

// What a canvas is in fades it with it, and hides it when it is wholly transparent; one that says it is visible is shown in
// what is not.
{
  const wrap = document.createElement("div");
  const inner = document.createElement("canvas");
  inner.width = inner.height = 10;
  inner.style.cssText = "position: absolute; left: 0; top: 0; width: 10px; height: 10px; z-index: 9; opacity: 0.5";
  const shown = () => { frame(); return layers.filter(([, n]) => n === inner.n).map(([what, , , , , , , opacity]) => [what, opacity]); };
  document.body.appendChild(wrap);
  frame();
  wrap.appendChild(inner);
  assert.deepEqual(shown(), [["present", 0.5]], "a canvas put in since the last frame");
  wrap.style.opacity = "0.5";
  assert.deepEqual(shown(), [["present", 0.25]]);
  wrap.style.opacity = "0";
  assert.deepEqual(shown(), [["withdraw", undefined]]);
  wrap.style.cssText = "visibility: hidden";
  assert.deepEqual(shown(), []);
  inner.style.visibility = "visible";
  assert.deepEqual(shown(), [["present", 0.5]]);
  wrap.remove();
  assert.deepEqual(shown(), [["withdraw", undefined]]);
}

// Hidden, a layer is withdrawn and the others close up.
title.style.display = "none";
frame();
assert.deepEqual(layers, [
  ["under", under.n, 0, 30, 40, 150, 120, 1, true],
  ["present", hud.n, 0, 90, 80, 300, 200, 1, true],
  ["withdraw", title.n],
]);
title.style.display = "";

// The screen alone with one under it: a timer task asks for a rendering update, for the one under it is presented.
hud.style.display = "none";
title.style.display = "none";
frame();
assert.deepEqual(layers, [
  ["under", under.n, 0, 30, 40, 150, 120, 1, true],
  ["withdraw", hud.n],
], "the title was withdrawn already");
frames.length = 0;
await new Promise((resolve) => setTimeout(resolve, 0));
assert.ok(frames.length > 0, "a timer task is followed by a rendering update while a layer is under the frame");
runHostFrame();
hud.style.display = "";
title.style.display = "";
// Removed, it is withdrawn.
document.body.removeChild(under);
frame();
assert.deepEqual(layers.filter((call) => call[1] === under.n), [["withdraw", under.n]], "removed, withdrawn");

// A timer's callback asks for a rendering update while there are layers: a game that draws its interface from
// setInterval has it presented.
frames.length = 0;
await new Promise((resolve) => setTimeout(resolve, 0));
assert.ok(frames.length > 0, "a timer task is followed by a rendering update while layers are presented");
runHostFrame();

// A screen the page sized by CSS -- The Cursed Mirror's shape: both canvases 1920 x 1080 with the same box, 16:9 and
// centred, wider than the window -- is shown over the whole window, and a layer is placed as it stands to the screen's
// box: one with the same box covers the screen exactly, one 10 CSS pixels in is 10 of the box's pixels in.
title.style.display = "none";
frame();
for (const canvas of [scene, hud]) {
  canvas.width = 1920; canvas.height = 1080;
  canvas.style.cssText = "position: absolute; top: 0; left: -360px; width: 1110px; height: 624px";
}
hud.style.zIndex = "1";
frame();
assert.deepEqual(layers, [["present", hud.n, 0, 0, 0, 1920, 1080, 1, true]], "the same box as the screen's covers it");
hud.style.left = "-350px"; hud.style.top = "10px";
frame();
const k = 1920 / 1110;
assert.deepEqual(layers, [["present", hud.n, 0, 10 * k, 10 * (1080 / 624), 1920, 1080, 1, true]],
  "an offset in the screen's box, in the screen's pixels");
// Back to the window's frame: a screen with no CSS size -- `auto` is none -- is the window.
scene.width = 1170; scene.height = 1688;
scene.style.cssText = "width: auto; height: auto";
hud.width = 100; hud.height = 100;
hud.style.cssText = "position: absolute; left: 30px; top: 40px; width: 100px; height: 100px; z-index: 5";
title.style.display = "";
frame();
assert.deepEqual(layers, [
  ["present", title.n, 0, 0, 200, 1170, 300, 0.5, false],
  ["present", hud.n, 1, 90, 80, 300, 200, 1, true],
]);

// The screen taken out of the document: the document's canvases are what the window shows. With the runtime's layers
// they are presented over the screen -- placed in the window, whatever box the screen had -- and the screen holds the
// page's background, painted when it changes and not drawn into each frame.
document.body.removeChild(scene);
// A screen the page asked for and keeps is not painted into (display-page-buffer.test.mjs): from here on this one is the
// screen of a page that made its canvases while its scripts loaded, which has none of it.
document._screenHanded = false;
frame();
assert.deepEqual(backdrops.at(-1), [], "the screen out of the document has nothing beneath it: it holds the background");
assert.deepEqual(layers, [
  ["present", title.n, 0, 0, 200, 1170, 300, 0.5, false],
  ["present", hud.n, 1, 90, 80, 300, 200, 1, true],
], "every shown canvas a layer, lowest first");
assert.deepEqual(draws, [["clear", 0, 0, 1170, 1688], ["fill", 0, 0, 1170, 1688]],
  "the screen painted with what a browser shows behind a page without a background, nothing drawn into it");
frame();
assert.deepEqual(draws, [], "and not again while its background and size are the same");
document.documentElement.style.backgroundColor = "#000080";
frame();
assert.deepEqual(draws, [["clear", 0, 0, 1170, 1688], ["fill", 0, 0, 1170, 1688]], "a new background painted once");
scene.width = 780;
frame();
assert.deepEqual(draws.map((call) => call[0]), ["clear", "fill"], "as is a screen of a new size");
scene.width = 1170;
// The screen out of the document has no box: one it was given by CSS does not move the layers.
scene.style.cssText = "width: 780px; height: 422px; left: 100px";
frame();
assert.deepEqual(layers, [
  ["present", title.n, 0, 0, 200, 1170, 300, 0.5, false],
  ["present", hud.n, 1, 90, 80, 300, 200, 1, true],
], "placed in the window");
scene.style.cssText = "width: auto; height: auto";
title.style.display = "none";
frame();
assert.deepEqual(layers, [["present", hud.n, 0, 90, 80, 300, 200, 1, true], ["withdraw", title.n]], "hidden, withdrawn");

// A canvas a transform turns, skews or mirrors is no box, and a layer is one: the document's canvases are drawn into
// the screen instead, the turned one through the matrix that puts its corners where the transform puts them, and the
// layers withdrawn. LayaAir turns its stage a quarter turn so for a landscape game on a portrait screen, and was
// presented as the box that matrix's zeros made, nothing: the window showed only the page's background.
hud.style.transform = "matrix(0, 1, -1, 0, 0, 0)";
hud.style.transformOrigin = "0 0";
frame();
assert.deepEqual(layers, [["withdraw", hud.n]], "a turned canvas is not a layer");
assert.deepEqual(draws, [["clear", 0, 0, 1170, 1688], ["fill", 0, 0, 1170, 1688],
  ["drawTurned", hud.n, 0, 2, -3, 0, 90, 80, 0, 0, 100, 100]],
  "drawn into the screen turned a quarter turn about its top left corner, in the screen's pixels");
hud.style.transform = "scaleX(-1)";
hud.style.transformOrigin = "";
frame();
assert.deepEqual(draws.filter((call) => call[0] !== "clear" && call[0] !== "fill"),
  [["drawTurned", hud.n, -3, 0, 0, 2, 390, 80, 0, 0, 100, 100]], "and one mirrored, mirrored about its centre");
hud.style.transform = "";
frame();
assert.deepEqual(layers, [["present", hud.n, 0, 90, 80, 300, 200, 1, true]], "upright again, a layer again");

// A canvas the runtime cannot present as a layer: the document's canvases are drawn into the screen instead, at the end
// of the frame, each over its box, at its opacity, smoothed or by the nearest pixel as `image-rendering` says -- and
// the layers there were withdrawn.
layersSupported = false;
document.body.removeChild(title);
document.body.removeChild(hud);
const a = document.createElement("canvas"); a.width = 10; a.height = 10;
a.style.cssText = "position: absolute; left: 0; top: 0; width: 100px; height: 100px; image-rendering: pixelated";
const b = document.createElement("canvas"); b.width = 10; b.height = 10;
b.style.cssText = "position: absolute; left: 10px; top: 0; width: 100px; height: 100px; opacity: 0.5";
document.body.appendChild(a);
document.body.appendChild(b);
frame();
assert.deepEqual(layers, [["withdraw", hud.n]]);
assert.deepEqual(draws.filter((call) => call[0] === "draw"), [
  ["draw", a.n, 0, 0, 300, 200, 1, false],
  ["draw", b.n, 30, 0, 300, 200, 0.5, true],
], "drawn into the screen, the pixelated one by the nearest pixel");
frame();
assert.equal(draws.filter((call) => call[0] === "draw").length, 2, "every frame");
document.body.removeChild(a);
document.body.removeChild(b);

// A runtime without layers: the screen alone, nothing thrown.
layersSupported = false;
const plain = hostCanvas();
plain.width = 10; plain.height = 10;
document.body.removeChild(title);
document.body.removeChild(hud);
document.body.appendChild(scene);
plain.style.cssText = "position: absolute";
document.body.appendChild(plain);
reported.length = 0;
frame();
assert.deepEqual(layers, [], "no hooks, no layers");
assert.deepEqual(reported, [], "and nothing reported");

console.log("display-layers ok");
