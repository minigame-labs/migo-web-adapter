// The images a page paints as backgrounds behind its canvases (src/css-background.js, src/display.js): gradients and
// addresses, sized, placed and repeated in their boxes. The pictures themselves were compared with Chromium 159's, 55 of
// them; here is what is drawn, and when.
import assert from "node:assert/strict";
import { test } from "node:test";

const frames = [];
const calls = [];
const asked = [];
let made = 0;

function recordingContext(owner) {
  let t = [1, 0, 0, 1, 0, 0];
  const saved = [];
  const put = (...call) => calls.push([owner.n, ...call]);
  const number = (v) => Math.round(v * 1000) / 1000 + 0;
  const paint = (kind, args) => ({ kind, args: args.map(number), stops: [], addColorStop(at, colour) { this.stops.push([number(at), colour]); } });
  return {
    canvas: owner,
    fill: "#000000", globalAlpha: 1,
    get fillStyle() { return this.fill; },
    set fillStyle(value) {
      if (typeof value !== "string") { this.fill = value; return; }
      if (/^(?:none|auto)$/.test(value)) return;
      this.fill = value === "transparent" ? "rgba(0, 0, 0, 0)" : value.replace(/^rgb\((\d+), (\d+), (\d+)\)$/, (_, ...rgb) => "#" + rgb.slice(0, 3).map((part) => Number(part).toString(16).padStart(2, "0")).join(""));
    },
    save() { saved.push(t.slice()); }, restore() { t = saved.pop(); },
    setTransform(...m) { t = m; },
    translate(x, y) { t[4] += t[0] * x + t[2] * y; t[5] += t[1] * x + t[3] * y; },
    scale(x, y) { t[0] *= x; t[1] *= x; t[2] *= y; t[3] *= y; },
    beginPath() {}, rect(...box) { put("clip", ...box.map(number)); }, clip() {}, clearRect() {},
    fillRect(x, y, w, h) {
      const fill = typeof this.fill === "string" ? this.fill : { [this.fill.kind]: this.fill.args, stops: this.fill.stops };
      put("fill", fill, [t[0] * x + t[4], t[3] * y + t[5], t[0] * w, t[3] * h].map(number));
    },
    drawImage(image, x, y, w, h) { put("image", image.src ?? image.n, [t[0] * x + t[4], t[3] * y + t[5], t[0] * w, t[3] * h].map(number)); },
    createLinearGradient: (...args) => paint("linear", args),
    createRadialGradient: (...args) => paint("radial", args),
    createConicGradient: (...args) => paint("conic", args),
    createPattern: (source) => paint(`pattern of ${source.src ?? source.n}`, []),
  };
}
function hostCanvas() {
  return {
    n: made++, width: 300, height: 150, style: {},
    getContext(kind) {
      if (!this._context) { this._contextKind = kind; this._context = kind === "2d" ? recordingContext(this) : { kind, getContextAttributes: () => ({ alpha: this.opaque !== true }) }; }
      return this._contextKind === kind ? this._context : null;
    },
    toDataURL: () => "data:,",
    _setBackdrop() {}, _presentInBox() {},
    _presentAsLayer(...args) { calls.push(["over", this.n, ...args]); },
    _presentUnderFrame(...args) { calls.push(["under", this.n, ...args]); },
    _withdrawLayer() { calls.push(["withdraw", this.n]); },
  };
}
class HostImage {
  width = 0; height = 0; onload = null; onerror = null;
  get src() { return this.given ?? ""; }
  set src(value) { this.given = value; asked.push(this); }
}
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {}, createCanvas: hostCanvas,
  createImage: () => new HostImage(),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
let ids = 0;
globalThis.requestAnimationFrame = (callback) => { frames.push(callback); return ++ids; };
globalThis.cancelAnimationFrame = () => {};
await import("../src/index.js");
const { document } = globalThis;
await new Promise((resolve) => setTimeout(resolve, 20));

const run = () => { calls.length = 0; for (const callback of frames.splice(0)) callback(16); return calls.slice(); };
const frame = () => { requestAnimationFrame(() => {}); return run(); };
const sheet = document.createElement("style");
document.head.appendChild(sheet);
document.body.style.margin = "0";
const holder = document.createElement("div");
holder.id = "holder";
const screen = document.createElement("canvas");             // the first canvas made is the screen
screen.width = 400; screen.height = 800;
screen.style.cssText = "display: block; width: 400px; height: 800px";
holder.appendChild(screen);
document.body.appendChild(holder);
screen.getContext("2d");
const show = (css, screenCss = "") => { sheet.textContent = `${css} #holder { width: 400px; height: 800px } ${screenCss && `canvas { ${screenCss} }`}`; return frame(); };
const fills = (list) => list.filter((call) => call[1] === "fill").map((call) => call.slice(2));
const under = (list) => list.filter((call) => call[0] === "under");

test("a page with colours alone has no canvas of ours under the screen", () => {
  assert.deepEqual(show("body { background: #123456 }"), []);
});

test("a gradient of the body's is painted over the window, under the screen", () => {
  const did = show("body { background: linear-gradient(red, blue 75%) }");
  assert.deepEqual(fills(did), [
    ["#ffffff", [0, 0, 400, 800]],
    [{ linear: [200, 0, 200, 600], stops: [[0, "rgba(255, 0, 0, 1)"], [1, "rgba(0, 0, 255, 1)"]] }, [0, 0, 400, 800]],
  ]);
  const [[, cloth, ...place]] = under(did);
  assert.notEqual(cloth, screen.n);
  assert.deepEqual(place, [0, 0, 0, 400, 800, 1, true]);
  assert.deepEqual(fills(frame()), [], "what has not changed is not painted again");
  assert.deepEqual(show("body { background: #123456 }").filter((call) => call[0] === "withdraw"), [["withdraw", cloth]]);
});

test("a background is painted again when anything it is made of changes", () => {
  show("#holder { background-image: linear-gradient(red, blue) } .other { background-image: linear-gradient(lime, blue) }");
  const again = (change) => { change(); const drawn = fills(frame()); assert.deepEqual(fills(frame()), [], `${change}: once`); return drawn; };
  const stops = (drawn) => drawn.at(-1)?.[0].stops.map(([, colour]) => colour);
  assert.deepEqual(stops(again(() => { holder.style.backgroundImage = "linear-gradient(blue, red)"; })), ["rgba(0, 0, 255, 1)", "rgba(255, 0, 0, 1)"]);
  assert.deepEqual(stops(again(() => { holder.style.backgroundImage = ""; })), ["rgba(255, 0, 0, 1)", "rgba(0, 0, 255, 1)"]);
  assert.deepEqual(stops(again(() => { holder.className = "other"; holder.id = ""; holder.style.cssText = "width: 400px; height: 800px"; })), ["rgba(0, 255, 0, 1)", "rgba(0, 0, 255, 1)"]);
  assert.deepEqual(again(() => { holder.style.height = "700px"; }).at(-1)?.[1], [0, 0, 400, 700]);
  assert.equal(again(() => { document.body.style.backgroundColor = "#123456"; })[0][0], "#123456");
  document.body.style.backgroundColor = ""; holder.className = ""; holder.id = "holder"; holder.style.cssText = "";
});

test("a screen that is opaque and covers the window has nothing painted under it", () => {
  const { _context: before, _contextKind: kind } = screen;
  screen._context = { getContextAttributes: () => ({ alpha: false }) };
  screen._contextKind = "webgl";
  try {
    assert.deepEqual(under(show("body { background: linear-gradient(red, blue) }")), []);
    assert.equal(under(show("body { background: linear-gradient(red, blue) }", "height: 400px !important")).length, 1, "one in a box has");
  } finally { screen._context = before; screen._contextKind = kind; }
});

test("a colour over a part of the window, more than the screen's, is painted", () => {
  show("");
  sheet.textContent = "#holder { width: 400px; height: 600px; background: #ff0000 } canvas { height: 300px !important }";
  assert.deepEqual(fills(frame()), [["#ffffff", [0, 0, 400, 800]], ["#ff0000", [0, 0, 400, 600]]]);
});

test("an address in a style sheet's file is the file's, and its image is painted once it has come", () => {
  const link = document.createElement("link");
  link.rel = "stylesheet"; link.href = "css/deep/page.css";
  asked.length = 0;
  show("");
  document.head.appendChild(link);
  link._styleSheetText = "#holder { background: url('../sky.png') no-repeat right 10px bottom 25% / 50% auto }";
  link._styleSheetHref = "css/deep/page.css";
  let did = frame();
  assert.deepEqual(asked.map((image) => image.given.replace(/^\//, "")), ["css/sky.png"]);
  assert.deepEqual(did.filter((call) => call[1] === "image"), []);
  const [image] = asked;
  image.naturalWidth = image.width = 100; image.naturalHeight = image.height = 50;
  frames.length = 0;
  image.onload();
  assert.ok(frames.length > 0, "its coming asks for a frame");
  did = run();
  assert.deepEqual(did.filter((call) => call[1] === "image").map((call) => call[3]), [[190, 525, 200, 100]]);
  link.remove();
});

test("a root of no height still has the body's image over the window", () => {
  sheet.textContent = "body { background: url(css/sky.png) 50% 50% } #holder { position: absolute; width: 400px; height: 800px }";
  const [pattern, box] = fills(frame()).at(-1);
  assert.deepEqual(Object.keys(pattern), ["pattern of https://game/css/sky.png", "stops"]);
  assert.deepEqual([box[0], box[1] % 50 + 0], [-50, -25]);
});

test("a fixed background is placed by the window, and seen in the element's box", () => {
  const did = (attachment) => show(`#holder { margin-top: 100px; background: linear-gradient(red, blue) ${attachment} }`);
  const placed = (list) => [list.filter((call) => call[1] === "clip").at(-1).slice(2), fills(list).filter(([fill]) => fill.linear).map(([, box]) => box)];
  assert.deepEqual(placed(did("scroll")), [[0, 100, 400, 800], [[0, 100, 400, 800]]]);
  assert.deepEqual(placed(did("fixed")), [[0, 100, 400, 800], [[0, 0, 400, 800], [0, 800, 400, 800]]], "the window's, and the next one down");
});

test("many copies are one pattern", () => {
  const did = show("#holder { background: linear-gradient(red 1px, transparent 1px) 0 0 / 20px 10px }");
  const pattern = fills(did).at(-1);
  assert.match(Object.keys(pattern[0])[0], /^pattern of \d+$/);
  assert.deepEqual(pattern[1], [0, 0, 400, 800]);
});

// Of each value, the gradient a 400 x 800 box is filled with.
for (const [css, want] of Object.entries({
  "linear-gradient(90deg, red, blue)": { linear: [0, 400, 400, 400] },
  "linear-gradient(to right, red, blue)": { linear: [0, 400, 400, 400] },
  "linear-gradient(to top right, red, blue)": { linear: [-120, 560, 520, 240] },
  "-webkit-linear-gradient(left, red, blue)": { linear: [0, 400, 400, 400] },
  "-webkit-linear-gradient(0deg, red, blue)": { linear: [0, 400, 400, 400] },
  "-webkit-linear-gradient(left top, red, blue)": { linear: [0, 0, 400, 800] },
  "-webkit-gradient(linear, left top, right top, from(red), to(blue))": { linear: [0, 0, 400, 0] },
  "radial-gradient(circle closest-side, red, blue)": { radial: [200, 400, 0, 200, 400, 200] },
  "radial-gradient(circle at 0 0, red, blue)": { radial: [0, 0, 0, 0, 0, 894.427] },
  "radial-gradient(100px 50px at 25% 50%, red, blue)": { radial: [100, 800, 0, 100, 800, 100] },
  "conic-gradient(from 90deg at 25% 25%, red, blue)": { conic: [0, 100, 200] },
})) {
  test(css, () => {
    const [fill] = fills(show(`#holder { background: ${css} }`)).at(-1);
    const { stops, ...line } = fill;
    assert.deepEqual(line, want);
    assert.deepEqual([stops[0][1], stops.at(-1)[1]], ["rgba(255, 0, 0, 1)", "rgba(0, 0, 255, 1)"]);
  });
}

test("colours of two opacities mix premultiplied: red to transparent is red all the way", () => {
  const [{ stops }] = fills(show("#holder { background: linear-gradient(red, transparent) }")).at(-1);
  assert.ok(stops.length > 8);
  for (const [, colour] of stops.slice(0, -1)) assert.match(colour, /^rgba\(255, 0, 0, /);
  assert.deepEqual(stops[8], [0.5, "rgba(255, 0, 0, 0.5)"]);
});

test("a repeating gradient's stops go on to the end", () => {
  const [{ linear, stops }] = fills(show("#holder { background: repeating-linear-gradient(red 0 200px, blue 200px 400px) }")).at(-1);
  assert.deepEqual(linear, [200, 0, 200, 800]);
  assert.deepEqual(stops.map(([at]) => at), [0, 0.25, 0.25, 0.5, 0.5, 0.75, 0.75, 1]);
});

test("the parts of a background cascade as Chromium's do", () => {
  const ask = (css, inline, key = "backgroundImage") => { sheet.textContent = css; holder.style.cssText = ""; inline?.(holder.style); return getComputedStyle(holder)[key]; };
  const RED_BLUE = "linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))";
  const g = "linear-gradient(red, blue)";
  assert.equal(ask(`div { background-image: ${g} } #holder { background: red }`), "none");
  assert.equal(ask(`div { background: red } #holder { background-image: ${g} }`), RED_BLUE);
  assert.equal(ask(`div { background-image: ${g} }`, (style) => { style.background = "red"; }), "none");
  assert.equal(ask(`div { background-image: ${g} !important }`, (style) => { style.background = "red"; }), RED_BLUE);
  assert.equal(ask("", (style) => { style.backgroundImage = g; style.background = "red"; }), "none");
  assert.equal(ask("", (style) => { style.background = "red"; style.backgroundImage = g; }), RED_BLUE);
  assert.equal(ask(`div { background-size: 10px } #holder { background: ${g} }`, null, "backgroundSize"), "auto");
  assert.equal(ask(`div { background: ${g} } #holder { background-size: 10px 5px }`, null, "backgroundSize"), "10px 5px");
  assert.equal(ask(`div { background: ${g} content-box }`, null, "backgroundOrigin"), "content-box");
  assert.equal(ask(`div { background: ${g} content-box border-box }`, null, "backgroundClip"), "border-box");
  assert.equal(ask(`div { background: ${g} fixed }`, null, "backgroundAttachment"), "fixed");
  assert.equal(ask(`div { background: ${g} right 10px bottom 20% }`, null, "backgroundPosition"), "calc(100% - 10px) 80%");
  assert.equal(ask(`div { background: ${g}; background: -moz-linear-gradient(top, red, blue) }`), RED_BLUE, "what only another browser draws is no declaration");
  assert.equal(ask("div { margin-top: 5px }", (style) => { style.marginTop = "7px"; style.margin = "2px"; }, "marginTop"), "2px");
  holder.style.cssText = "";
});
