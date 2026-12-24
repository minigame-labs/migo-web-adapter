// Element.getClientRects (CSSOM View 7.1): the element's border boxes, a DOMRectList (tests/dom-rect.test.mjs) -- one box here, none for an element
// that generates none: not in the page's document, or itself or an ancestor `display: none` (or `hidden`). jQuery's `:visible`,
// `.show()`, `.hide()` and `.toggle()` ask `elem.offsetWidth || elem.offsetHeight || elem.getClientRects().length`, and a page
// that loaded jQuery 3 and showed a control threw "getClientRects is not a function" (Spine's spine-webgl demos).
// Run with `node tests/client-rects.test.mjs`.
import assert from "node:assert/strict";

const hostCanvas = () => ({
  _w: 300, _h: 150, _sizedByContent: false, style: {}, getContext: () => ({}), toDataURL: () => "data:,",
  get width() { return this._w; }, set width(v) { this._w = v; this._sizedByContent = true; },
  get height() { return this._h; }, set height(v) { this._h = v; this._sizedByContent = true; },
  setAttribute(name, value) { this["_attr_" + String(name).toLowerCase()] = String(value); },
  getAttribute(name) { const v = this["_attr_" + String(name).toLowerCase()]; return v === undefined ? null : v; },
  removeAttribute(name) { delete this["_attr_" + String(name).toLowerCase()]; },
});
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "zh-CN", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: hostCanvas,
  createInnerAudioContext: () => ({ onCanplay() {}, onPlay() {}, onPause() {}, onEnded() {}, onError() {}, play() {}, pause() {}, seek() {} }),
  getStorageInfoSync: () => ({ keys: [] }), getStorageSync: () => "", setStorageSync: () => {}, removeStorageSync: () => {}, clearStorageSync: () => {},
  request: () => ({ abort() {} }), connectSocket: () => ({ onOpen() {}, onMessage() {}, onClose() {}, onError() {}, send() {}, close() {} }),
  onShow: () => {}, onHide: () => {},
};
await import("../src/index.js");

// jQuery's own test of visibility.
const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);

// An element in no document has no box; in the document it has one, the bounding box, in a list with item().
const div = document.createElement("div");
assert.equal(div.getClientRects().length, 0, "a detached element generates no box");
document.body.appendChild(div);
const rects = div.getClientRects();
assert.equal(rects.length, 1);
assert.deepEqual(rects[0], div.getBoundingClientRect());
assert.equal(rects.item(0), rects[0]);
assert.equal(rects.item(1), null);
assert.equal(rects.item(-1), null);
assert.ok(visible(div));

// display: none -- its own, an ancestor's -- and `hidden` take the box away; showing it again gives it back.
div.style.display = "none";
assert.equal(div.getClientRects().length, 0);
assert.equal(visible(div), false, "and it has no width or height");
assert.deepEqual([div.offsetWidth, div.offsetHeight, div.clientWidth, div.getBoundingClientRect().width], [0, 0, 0, 0]);
div.style.display = "";
assert.equal(div.getClientRects().length, 1);
const outer = document.createElement("section");
const inner = document.createElement("span");
outer.appendChild(inner);
document.body.appendChild(outer);
assert.equal(inner.getClientRects().length, 1);
outer.style.display = "none";
assert.equal(inner.getClientRects().length, 0, "an element under a display: none ancestor has no box");
outer.style.display = "block";
assert.equal(inner.getClientRects().length, 1);
outer.setAttribute("hidden", "");
assert.equal(inner.getClientRects().length, 1, "a display its author gives it is over the user agent's");
outer.style.display = "";
assert.equal(inner.getClientRects().length, 0, "hidden is display: none in the user agent's style sheet");
outer.removeAttribute("hidden");
assert.equal(inner.getClientRects().length, 1);

// A style sheet's rule does the same.
const sheet = document.createElement("style");
sheet.textContent = ".gone { display: none }";
document.head.appendChild(sheet);
div.className = "gone";
assert.equal(div.getClientRects().length, 0, "a rule of the page's style sheet");
div.className = "";
assert.equal(div.getClientRects().length, 1);

// Taken out of the document, it has none again.
document.body.removeChild(outer);
assert.equal(inner.getClientRects().length, 0);

// A canvas answers too, as one of the page's.
const canvas = document.createElement("canvas");
assert.equal(canvas.getClientRects().length, 0, "a canvas in no document has no box");
document.body.appendChild(canvas);
assert.equal(canvas.getClientRects().length, 1);
assert.deepEqual(canvas.getClientRects()[0], canvas.getBoundingClientRect());
const canvasRects = canvas.getClientRects();
assert.equal(canvasRects.item(0), canvasRects[0]);
canvas.style.display = "none";
assert.equal(canvas.getClientRects().length, 0);

console.log("client-rects: ok");
