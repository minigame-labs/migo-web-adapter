// The backgrounds of the elements the document's canvases are in, and the canvases' own (src/display.js): painted over
// the page's, each over its border box, beneath the canvas and above the ones before it. A game's page gives its canvas's
// container the letterbox's colour (`#openfl-content { background: #000000; width: 100%; height: 100% }`, the page lime
// writes for every HaxeFlixel game), which showed white; and a canvas's transparent pixels show what is behind them.

import assert from "node:assert/strict";

const reported = [];
globalThis.reportError = (error) => reported.push(error.message);

const frames = [];
const calls = [];
let made = 0;
let layersSupported = true;

function hostCanvas() {
  const canvas = {
    n: made++, width: 0, height: 0, style: {},
    getContext(kind) {
      if (!this._context) { this._contextKind = kind; this._context = kind === "2d" ? recordingContext() : { kind }; }
      return this._contextKind === kind ? this._context : null;
    },
    toDataURL: () => "data:,",
    _withdrawLayer() { calls.push(["withdraw", this.n]); },
    _setBackdrop() {},
  };
  if (layersSupported) canvas._presentAsLayer = function () { calls.push(["present", this.n]); };
  return canvas;
}

function recordingContext() {
  return {
    // A context reads an opaque colour back as #rrggbb.
    fill: "#000000",
    get fillStyle() { return this.fill; },
    set fillStyle(value) {
      this.fill = String(value).replace(/^rgb\((\d+), (\d+), (\d+)\)$/, (_, ...rgb) => "#" + rgb.slice(0, 3).map((part) => Number(part).toString(16).padStart(2, "0")).join(""));
    },
    globalAlpha: 1, t: [1, 0, 0, 1, 0, 0],
    setTransform(...m) { this.t = m; },
    clearRect() { calls.push(["clear"]); },
    fillRect(...box) {
      const turned = this.t.join() === "1,0,0,1,0,0" ? [] : [this.t.map((v) => Math.round(v * 1000) / 1000)];
      calls.push(["fill", this.fillStyle, ...box, ...(this.globalAlpha === 1 ? [] : [this.globalAlpha]), ...turned]);
    },
    drawImage(source) { calls.push(["draw", source.n]); },
  };
}

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 2 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 400, screenHeight: 800, pixelRatio: 2 }),
  onWindowResize: () => {}, createImage: () => ({}), createCanvas: hostCanvas,
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
let ids = 0;
globalThis.requestAnimationFrame = (callback) => { frames.push(callback); return ++ids; };
globalThis.cancelAnimationFrame = () => {};
await import("../src/index.js");
const { document } = globalThis;
await new Promise((resolve) => setTimeout(resolve, 20));     // DOMContentLoaded has fired

const frame = () => {
  requestAnimationFrame(() => {});
  calls.length = 0;
  for (const callback of frames.splice(0)) callback(16);
  return calls.filter((call) => call[0] !== "clear");
};
const element = (tag, css, parent = document.body) => {
  const node = document.createElement(tag);
  node.style.cssText = css;
  parent.appendChild(node);
  return node;
};
const canvas = (css, parent) => {
  const node = element("canvas", css, parent);
  node.width = 100; node.height = 100;
  return node;
};

const screen = document.createElement("canvas");             // the first canvas made is the screen, here in no document
screen.width = 800; screen.height = 1600;
document.body.style.margin = "0";
const PAGE = ["fill", "#ffffff", 0, 0, 800, 1600];

// lime's page: the canvas letterboxed in a container that covers the window, whose rule is a style sheet's.
const sheet = document.createElement("style");
sheet.textContent = "#content { background: #000000; width: 100%; height: 600px; }";
document.head.appendChild(sheet);
const content = element("div", "");
content.id = "content";
const game = canvas("display: block; position: absolute; left: 0; top: 100px; width: 400px; height: 300px", content);
assert.deepEqual(frame(), [PAGE, ["fill", "#000000", 0, 0, 800, 1200], ["present", game.n]],
  "the container's background over its box, on the page's white, beneath the canvas's layer");
assert.deepEqual(frame(), [["present", game.n]], "and not painted again while nothing changes");
content.style.height = "500px";
assert.deepEqual(frame()[1], ["fill", "#000000", 0, 0, 800, 1000], "painted again when its box changes");
content.style.backgroundColor = "#102030";
assert.deepEqual(frame()[1], ["fill", "#102030", 0, 0, 800, 1000], "and when its colour does");
content.style.cssText = "";

// The canvas's own, over its padding and border too, at its opacity.
game.style.cssText += "; background: #ff0000; padding: 10px; border: 5px solid; opacity: 0.5";
assert.deepEqual(frame().slice(0, 3), [PAGE, ["fill", "#000000", 0, 0, 800, 1200],
  ["fill", "#ff0000", 0, 200, 860, 660, 0.5]], "the canvas's own background over its border box");
game.style.cssText = "display: block; position: absolute; left: 0; top: 100px; width: 400px; height: 300px";

// The body's background is the viewport's unless the root has one: then it is the body's own box's.
document.body.style.background = "#00ff00";
assert.deepEqual(frame().slice(0, 2), [["fill", "#00ff00", 0, 0, 800, 1600], ["fill", "#000000", 0, 0, 800, 1200]],
  "taken by the viewport, painted once");
document.documentElement.style.background = "#0000ff";
assert.deepEqual(frame().slice(0, 3), [["fill", "#0000ff", 0, 0, 800, 1600], ["fill", "#00ff00", 0, 0, 800, 1200],
  ["fill", "#000000", 0, 0, 800, 1200]], "the root's in the viewport, the body's over the body");
document.documentElement.style.background = "";
document.body.style.background = "";

// A colour given through a custom property, alone or in a shorthand with other parts.
document.body.style.setProperty("--back", "#445566 no-repeat");
content.style.cssText = "background: var(--back)";
assert.deepEqual(frame()[1], ["fill", "#445566", 0, 0, 800, 1200]);
sheet.textContent = "#content { background: var(--back); width: 100%; height: 600px; }";
content.style.cssText = "";
content.style.background = "";
assert.deepEqual(frame(), [["present", game.n]], "the style sheet's is the same colour");
sheet.textContent = "#content { background: #000000; width: 100%; height: 600px; }";
document.body.style.setProperty("--back", "");

// A second canvas in a container beside the first: two layers, both backgrounds on the screen, the shared one once.
const panel = element("div", "position: absolute; left: 0; top: 450px; width: 100px; height: 100px; background: #abcdef", content);
const map = canvas("display: block; width: 50px; height: 50px", panel);
assert.deepEqual(frame(), [PAGE, ["fill", "#000000", 0, 0, 800, 1200], ["fill", "#abcdef", 0, 900, 200, 200],
  ["present", game.n], ["present", map.n]], "one that covers no canvas below it stays on the screen");
// Moved over the first canvas, its background is above that canvas, which no layer shows: drawn into the screen in order.
panel.style.top = "150px";
assert.deepEqual(frame(), [["withdraw", game.n], ["withdraw", map.n], PAGE, ["fill", "#000000", 0, 0, 800, 1200], ["draw", game.n],
  ["fill", "#abcdef", 0, 300, 200, 200], ["draw", map.n]], "one that does is painted between them");
content.removeChild(panel);

// A container a transform turns is painted turned, through the matrix that puts its corners where it puts them.
content.style.cssText = "width: 200px; height: 100px; transform: rotate(90deg); transform-origin: 0 0";
assert.deepEqual(frame().filter((call) => call[0] === "fill"), [PAGE, ["fill", "#000000", 0, 0, 200, 100, [0, 2, -2, 0, 0, 0]]],
  "turned a quarter turn about its top left corner");
content.style.cssText = "";

// A runtime without layers draws them all into the screen, every frame.
document.body.removeChild(content);
layersSupported = false;
const box = element("div", "width: 300px; height: 300px; background: #00ffff");
const plain = canvas("display: block", box);
frame();
assert.deepEqual(frame(), [PAGE, ["fill", "#00ffff", 0, 0, 600, 600], ["draw", plain.n]]);
assert.deepEqual(reported, []);

console.log("display-backgrounds ok");
