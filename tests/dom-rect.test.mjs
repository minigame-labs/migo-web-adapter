// The rectangles the page is handed (src/dom-rect.js): an element's and a canvas's box a DOMRect, getClientRects a
// DOMRectList, an observer entry's rectangles DOMRectReadOnly -- the runtime's Geometry Interfaces classes, where it has
// them; a plain object with the same members and toJSON on a runtime without them.
// Run with `node tests/dom-rect.test.mjs`.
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
const { ResizeObserverEntry } = await import("../src/resize-observer.js");
const { updateIntersectionObservations } = await import("../src/intersection-observer.js");
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const members = ["x", "y", "width", "height", "top", "right", "bottom", "left"];
const sides = (r) => members.map((name) => r[name]);

// ---- a runtime without DOMRect: plain rectangles, as before --------------------------------------------------------

assert.equal(typeof globalThis.DOMRect, "undefined", "node has no DOMRect: the plain answer is what is tested first");
const div = document.createElement("div");
document.body.appendChild(div);
const box = div.getBoundingClientRect();
assert.deepEqual(Object.keys(box), members, "the eight members, and toJSON not among them");
assert.deepEqual(JSON.parse(JSON.stringify(box)), Object.fromEntries(members.map((name) => [name, box[name]])), "toJSON");
assert.ok(Object.isFrozen(new ResizeObserverEntry(div, { width: 3, height: 4 }).contentRect), "an observer's is read-only");
assert.deepEqual(sides(new ResizeObserverEntry(div, { width: 3, height: 4 }).contentRect), [0, 0, 3, 4, 0, 3, 4, 0]);
const placed = document.createElement("canvas");
placed.style.cssText = "position: absolute; left: 10px; top: 20px; width: 100px; height: 50px";
document.body.appendChild(placed);
assert.deepEqual(sides(placed.getBoundingClientRect()), [10, 20, 100, 50, 20, 110, 70, 10], "a box away from the origin");
document.body.removeChild(placed);

// ---- DOMRectList ---------------------------------------------------------------------------------------------------

const list = div.getClientRects();
assert.ok(list instanceof DOMRectList, "getClientRects answers a DOMRectList");
assert.equal(Array.isArray(list), false, "not an array");
assert.equal(Object.prototype.toString.call(list), "[object DOMRectList]");
assert.equal(list.length, 1);
assert.equal(list[0], list.item(0), "an indexed property is item()'s answer");
assert.equal(list.item(1), null);
assert.equal(list.item(-1), null, "the index is an unsigned long: -1 is 4294967295");
assert.equal(list.item(4294967296), list[0], "and 2^32 is 0");
assert.deepEqual(Object.keys(list), ["0"], "its own properties are the indices");
assert.deepEqual([...list], [list[0]], "iterable, as an array is (WebIDL: an indexed getter and a length)");
assert.equal(DOMRectList.prototype[Symbol.iterator], Array.prototype.values);
assert.throws(() => { list[0] = null; }, TypeError, "an index is read-only");
assert.throws(() => list.item(), TypeError, "item() takes its argument");
assert.throws(() => new DOMRectList(), TypeError, "no constructor");
assert.throws(() => new DOMRectList(0, []), TypeError, "whatever it is given");
assert.throws(() => DOMRectList.prototype.item.call({}, 0), /Illegal invocation/, "illegal invocation");
assert.throws(() => Object.getOwnPropertyDescriptor(DOMRectList.prototype, "length").get.call([]), TypeError);
document.body.removeChild(div);
assert.equal(div.getClientRects().length, 0, "an element with no box: an empty list");
assert.ok(div.getClientRects() instanceof DOMRectList);
document.body.appendChild(div);

// ---- a runtime with DOMRect: the runtime's classes -------------------------------------------------------------------

// As the runtime's geometry module has them, for what the adapter asks of them.
class DOMRectReadOnly {
  #r;
  constructor(x = 0, y = 0, width = 0, height = 0) { this.#r = [+x, +y, +width, +height]; }
  get x() { return this.#r[0]; }
  get y() { return this.#r[1]; }
  get width() { return this.#r[2]; }
  get height() { return this.#r[3]; }
  get top() { return Math.min(this.#r[1], this.#r[1] + this.#r[3]); }
  get right() { return Math.max(this.#r[0], this.#r[0] + this.#r[2]); }
  get bottom() { return Math.max(this.#r[1], this.#r[1] + this.#r[3]); }
  get left() { return Math.min(this.#r[0], this.#r[0] + this.#r[2]); }
}
class DOMRect extends DOMRectReadOnly {}
globalThis.DOMRectReadOnly = DOMRectReadOnly;
globalThis.DOMRect = DOMRect;

const rect = div.getBoundingClientRect();
assert.ok(rect instanceof DOMRect, "an element's box is a DOMRect");
assert.deepEqual(sides(rect), sides(box), "with the same sides");
assert.ok(div.getClientRects()[0] instanceof DOMRect, "and so is each of getClientRects'");

const canvas = document.createElement("canvas");
document.body.appendChild(canvas);
canvas.style.width = "100px";
canvas.style.height = "50px";
const canvasBox = canvas.getBoundingClientRect();
assert.ok(canvasBox instanceof DOMRect, "a canvas's box is a DOMRect");
assert.deepEqual([canvasBox.width, canvasBox.height, canvasBox.right, canvasBox.bottom], [100, 50, canvasBox.x + 100, canvasBox.y + 50]);

const contentRect = new ResizeObserverEntry(div, { width: 3, height: 4 }).contentRect;
assert.ok(contentRect instanceof DOMRectReadOnly && !(contentRect instanceof DOMRect), "a contentRect is a DOMRectReadOnly");
assert.deepEqual(sides(contentRect), [0, 0, 3, 4, 0, 3, 4, 0]);

const entries = [];
new IntersectionObserver((seen) => entries.push(...seen)).observe(canvas);
updateIntersectionObservations(1);
await tick();
assert.equal(entries.length, 1, "the canvas is reported");
for (const name of ["boundingClientRect", "intersectionRect", "rootBounds"]) {
  const value = entries[0][name];
  assert.ok(value instanceof DOMRectReadOnly && !(value instanceof DOMRect), `an IntersectionObserverEntry's ${name} is a DOMRectReadOnly`);
}
assert.deepEqual([entries[0].boundingClientRect.width, entries[0].boundingClientRect.height], [100, 50]);

console.log("dom-rect: ok");
