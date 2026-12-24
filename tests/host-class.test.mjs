// The runtime's images and canvases are of the page's interfaces (src/host-class.js): what every element has is there, and
// what a page puts on HTMLCanvasElement.prototype or HTMLImageElement.prototype is what its canvases and images run.
import assert from "node:assert/strict";

// Classes of a runtime's, as migo-engine's are: members on the prototype, fields made by the constructor.
let engineReads = 0;
class HostCanvas {
  #context = null;
  constructor() { this._width = 720; this._height = 1280; this.style = {}; this._listeners = undefined; }
  get width() { return this._width; }
  set width(v) { this._width = v; }
  get height() { return this._height; }
  set height(v) { this._height = v; }
  getContext(type, options) { return (this.#context ??= { type, options, canvas: this }); }
  toDataURL() { return "data:,"; }
  setAttribute() {} getAttribute() { return null; } removeAttribute() {}
  addEventListener() {} removeEventListener() {} dispatchEvent() {}
  toTempFilePathSync() { return "/tmp/x"; }
  _read() { engineReads++; }
}
class HostImage {
  constructor() { this._src = ""; this.complete = true; this._onload = null; this._onerror = null; }
  get src() { return this._src; }
  set src(v) { this._src = String(v); }
  get width() { return 3; }
  set width(_) {}
  get height() { return 4; }
  get naturalWidth() { return 3; }
  get naturalHeight() { return 4; }
  get onload() { return this._onload; }
  set onload(f) { this._onload = f; }
  get onerror() { return this._onerror; }
  set onerror(f) { this._onerror = f; }
  addEventListener(type) { if (type !== "load" && type !== "error") return; assert.fail("the page's listeners are the page's"); }
  removeEventListener() {}
  decode() { return Promise.resolve(); }
}
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {}, createImage: () => new HostImage(), createCanvas: () => new HostCanvas(),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
const { document, Image, HTMLImageElement, HTMLCanvasElement, HTMLElement, Node, EventTarget } = globalThis;

for (const image of [new Image(), document.createElement("img")]) {
  // `Image.loadFromFile` of lime: an XMLHttpRequest instead of `image.src` when an image has no progress events.
  assert.ok("onprogress" in image, "every element has the global event handlers");
  assert.ok(image instanceof HTMLImageElement && image instanceof HTMLElement && image instanceof Node && image instanceof EventTarget);
  assert.ok(HTMLImageElement.prototype.isPrototypeOf(image));
  assert.equal(image.constructor, HTMLImageElement);
  assert.deepEqual([image.width, image.naturalHeight, image.tagName, image.complete], [3, 4, "IMG", true]);
  image.src = "a.png?1";
  assert.deepEqual([image._src, image.src], ["a.png", "a.png?1"]);
  image.src = "b.png";
  assert.deepEqual([image._src, image.src], ["b.png", "b.png"]);

  // Its events are an element's: the runtime's two reach the page's handlers and listeners, and the rest are its too.
  const heard = [];
  image.onload = function (event) { heard.push(["onload", this === image, event.target === image, event.isTrusted]); };
  image.addEventListener("load", (event) => heard.push(["load", event instanceof Event]), { once: true });
  image.addEventListener("error", (event) => heard.push(["error", event.error]));
  image._onload.call(image, { type: "load" });
  image._onload.call(image, { type: "load" });
  image._onerror.call(image, { type: "error", error: "gone" });
  assert.deepEqual(heard, [["onload", true, true, true], ["load", true], ["onload", true, true, true], ["error", "gone"]]);
  heard.length = 0;
  document.body.appendChild(image);
  image.onclick = () => heard.push("onclick");
  const above = (event) => heard.push(event.target === image);
  document.body.addEventListener("click", above);
  image.click();
  image.dispatchEvent(new Event("click", { bubbles: true }));
  assert.deepEqual(heard, ["onclick", true, "onclick", true], "an image is told of a tap, and what it is in after it");
  document.body.removeEventListener("click", above);
  image.id = "life";
  image.classList.add("on", "red");
  assert.equal(image.classList.toggle("on"), false);
  assert.equal(document.querySelector("img#life.red"), image);
  assert.deepEqual(image.getAttributeNames().sort(), ["class", "id", "src"].filter((name) => image.hasAttribute(name) && name !== "src"));
  image.remove();
  assert.deepEqual(Object.keys(image).filter((key) => !key.startsWith("_") && key !== "complete"), []);
}
// One the page made from the platform's API sends its events from its first listener, and keeps a handler it had.
{
  const image = migo.createImage();
  const heard = [];
  image._onerror = () => heard.push("before");
  image.addEventListener("load", () => heard.push("load"));
  image.onerror ??= () => assert.fail("its handler reads back");
  image._onload.call(image, {});
  image._onerror.call(image, {});
  assert.deepEqual(heard, ["load", "before"]);
}
for (const name of ["src", "width", "height", "naturalWidth", "decode"]) {
  assert.ok(Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, name).enumerable, `HTMLImageElement.prototype.${name}`);
}
// A page's own subclass by hand, the way it was done before classes.
const Wrapped = function (w, h) { return new Image(w, h); };
Wrapped.prototype = Image.prototype;
assert.ok(new Wrapped() instanceof Wrapped);

const canvas = document.createElement("canvas");
assert.ok(HTMLCanvasElement.prototype.isPrototypeOf(canvas) && canvas instanceof HTMLElement);
assert.deepEqual([canvas.width, canvas.height, canvas.tagName], [300, 150, "CANVAS"]);
assert.equal(canvas.toTempFilePathSync(), "/tmp/x", "what is only the runtime's is still there");
canvas._read();
assert.equal(engineReads, 1);
for (const name of ["width", "height", "getContext", "toDataURL", "toBlob"]) {
  assert.ok(Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, name).enumerable, `HTMLCanvasElement.prototype.${name}`);
  assert.ok(!Object.getOwnPropertyDescriptor(canvas, name), `a canvas has no ${name} of its own`);
}
canvas.style.width = "20px";
assert.equal(canvas.getAttribute("style"), "width: 20px;", "the style the runtime's constructor makes becomes the element's");

// What a page puts on the prototype is what its canvases run, and it reaches the runtime's.
const native = HTMLCanvasElement.prototype.getContext;
const asked = [];
HTMLCanvasElement.prototype.getContext = function (type, options) {
  asked.push(type);
  return native.call(this, type, { ...options, preserveDrawingBuffer: true });
};
const gl = canvas.getContext("webgl", { depth: false });
assert.deepEqual(asked, ["webgl"]);
assert.deepEqual(gl.options, { depth: false, preserveDrawingBuffer: true, alpha: true, antialias: true }, "with a page's defaults");
HTMLCanvasElement.prototype.getContext = native;

// An event handler property is run once, for each event.
let clicks = 0;
canvas.onclick = () => { clicks++; };
canvas.dispatchEvent(new Event("click"));
assert.equal(clicks, 1);
canvas.onclick = null;
canvas.dispatchEvent(new Event("click"));
assert.equal(clicks, 1);

console.log("host-class: ok");
