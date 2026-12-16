// What this adapter gives the runtime's canvas and image to make them elements is not enumerable (src/hidden-fields.js):
// a canvas or an image a page made, named, appended and asked for its dataset, class list, attributes and style shows
// no property of its own, and a record holding one is `{}` to JSON.stringify -- as in a browser. The runtime hides its
// own fields; the mocks here hold theirs as it does, non-enumerable.
import assert from "node:assert/strict";

const hidden = (object, fields) => {
  for (const [key, value] of Object.entries(fields)) {
    Object.defineProperty(object, key, { value, writable: true, configurable: true, enumerable: false });
  }
  return object;
};
class HostCanvas {
  constructor(rid) { hidden(this, { _rid: rid, _width: 300, _height: 150, _sizedByContent: false, _context: undefined, _attributes: undefined, style: {} }); }
  get width() { return this._width; }
  set width(v) { this._width = v; this._sizedByContent = true; }
  get height() { return this._height; }
  set height(v) { this._height = v; this._sizedByContent = true; }
  getContext() { return this._context || (this._context = hidden({}, { _canvas: this })); }
  setAttribute(name, value) { (this._attributes || (this._attributes = {}))[name] = String(value); }
  getAttribute(name) { return this._attributes && name in this._attributes ? this._attributes[name] : null; }
  removeAttribute(name) { if (this._attributes) delete this._attributes[name]; }
  toDataURL() { return "data:,"; }
}
class HostImage {
  constructor() { hidden(this, { _src: "", _rid: 7 }); }
  get src() { return this._src; }
  set src(value) { this._src = String(value); }
}
let rid = 1;
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => new HostImage(),
  createCanvas: () => new HostCanvas(rid++),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};

await import("../src/index.js");

const shown = (value) => ({ keys: Object.keys(value), json: JSON.stringify(value) });

const canvas = document.createElement("canvas");
canvas.getContext("webgl");
canvas.id = "game";
canvas.setAttribute("class", "full");
canvas.dataset.level = "3";
canvas.classList.add("wide");
void canvas.attributes;
document.body.appendChild(canvas);
assert.equal(canvas.parentNode, document.body, "appended");
assert.equal(document.getElementById("game"), canvas, "found by its id");
assert.deepEqual(shown(canvas), { keys: [], json: "{}" }, "a canvas shows no field of its own");

const image = new Image();
image.src = "a.png";
image.id = "sprite";
image.dataset.frame = "2";
image.style.width = "25px";
void image.attributes;
document.body.appendChild(image);
assert.equal(image.parentNode, document.body);
assert.equal(image.getAttribute("id"), "sprite");
assert.ok(String(image.src).endsWith("a.png"), "src reads back");
assert.deepEqual(shown(image), { keys: [], json: "{}" }, "an image shows no field of its own");

// The screen, which the adapter makes an element too, shows none either.
assert.deepEqual(shown(globalThis.canvas), { keys: [], json: "{}" }, "the screen shows no field of its own");

// A record holding them copies as a browser copies it, and what the page assigns is its own.
assert.equal(JSON.stringify({ canvas, image }), '{"canvas":{},"image":{}}');
canvas.loaded = true;
assert.deepEqual(Object.keys(canvas), ["loaded"], "an expando is enumerable");

console.log("hidden-fields: ok");
