// `new Image()` is an element with attributes (src/image.js): Excalibur's ImageSource sets an image's filtering and wrapping
// as attributes and reads them back, and every image it loaded failed with "image.setAttribute is not a function". It is
// also an HTMLImageElement to `instanceof`.
import assert from "node:assert/strict";

class HostImage {
  constructor() { this._src = ""; this._w = 0; }
  get src() { return this._src; }
  set src(v) { this._src = String(v); }
  get width() { return this._w; }   // the host's own: no setter
}
globalThis.migo = { createImage: () => new HostImage() };
const { default: Image } = await import("../src/image.js");
const { HTMLImageElement, HTMLCanvasElement } = await import("../src/element.js");

const image = new Image();
assert.equal(image.tagName, "IMG");
assert.equal(image.nodeType, 1);
assert.ok(image instanceof HTMLImageElement, "a host image is an HTMLImageElement");
assert.ok(!(image instanceof HTMLCanvasElement));
assert.ok(!({} instanceof HTMLImageElement));
// `Image` is that interface's named constructor. OpenFL asks `value instanceof Image` of a bitmap's source.
assert.ok(image instanceof Image && !({} instanceof Image));
assert.equal(Image.prototype, HTMLImageElement.prototype);

image.setAttribute("data-original-src", "assets/a.png");
image.setAttribute("filtering", "Pixel");
assert.equal(image.getAttribute("filtering"), "Pixel", "an attribute reads back as it was set");
assert.equal(image.getAttribute("FILTERING"), "Pixel", "names are case-insensitive");
assert.equal(image.dataset.originalSrc, "assets/a.png", "data-* attributes are the dataset");
assert.equal(image.getAttribute("wrapping"), null);
assert.equal(image.hasAttribute("filtering"), true);
assert.deepEqual(image.getAttributeNames(), ["data-original-src", "filtering"]);

image.setAttribute("src", "assets/b.png");
assert.equal(image.src, "assets/b.png", "src is reflected");
image.src = "assets/c.png";
assert.equal(image.getAttribute("src"), "assets/b.png", "the attribute keeps what setAttribute wrote");
const other = new Image();
other.src = "assets/d.png";
assert.equal(other.getAttribute("src"), "assets/d.png", "a src set as a property reads as the attribute");
image.setAttribute("width", "64");
assert.equal(image.width, 0, "width is the host's own and not written");
assert.equal(image.getAttribute("width"), "64");

// A URL names a package file by its path, without its query, its escapes read; `src` reads back as set. OpenFL names every
// image with a query (`assets/images/48.png?47686`), and the runtime was given the name with it.
{
  const cases = [["assets/48.png?47686", "assets/48.png"], ["a%20b.png", "a b.png"], ["https://game/x/y.png?v=2#z", "x/y.png"],
    ["https://cdn.example/x.png?v=2", "https://cdn.example/x.png?v=2"], ["data:image/png;base64,AA==", "data:image/png;base64,AA=="]];
  for (const [url, file] of cases) {
    const named = new Image();
    named.src = url;
    assert.equal(named._src, file, `the runtime is given ${file}`);
    assert.equal(named.src, url);
  }
}

image.removeAttribute("filtering");
image.removeAttribute("data-original-src");
assert.equal(image.getAttribute("filtering"), null);
assert.equal(image.dataset.originalSrc, undefined);
image.setAttribute("id", "logo");
assert.equal(image.id, "logo");
image.removeAttribute("id");
assert.equal(image.id, "");

// `style` is a CSSStyleDeclaration, as an element's is, and the style attribute is its text. Cesium's navigation help
// sets `img.style.width = "25px"` on the icons it makes; the host image had no style and the Viewer's constructor threw.
{
  const icon = new Image();
  assert.ok(icon.style, "an image has a style");
  icon.style.width = "25px";
  icon.style.height = "25px";
  assert.equal(icon.style.width, "25px");
  assert.equal(icon.style.getPropertyValue("height"), "25px");
  assert.equal(icon.getAttribute("style"), "width: 25px; height: 25px;", "the style attribute is the declarations' text");
  assert.ok(icon.getAttributeNames().includes("style"));
  icon.style = "opacity: 0.5";
  assert.equal(icon.style.opacity, "0.5", "assigning a string sets the declarations (PutForwards=cssText)");
  assert.equal(icon.style.width, "", "and replaces them");
  icon.setAttribute("style", "left: 3px");
  assert.equal(icon.style.left, "3px", "setAttribute('style') sets them");
  assert.equal(icon.getAttribute("style"), "left: 3px", "the text as it was set");
  const copy = icon.cloneNode(true);
  assert.equal(copy.style.left, "3px", "a copy keeps the style");
  assert.notEqual(copy.style, icon.style);
  icon.removeAttribute("style");
  assert.equal(icon.getAttribute("style"), null);
  assert.equal(icon.style.left, "", "removing the attribute empties the declarations");
  assert.ok(!icon.getAttributeNames().includes("style"));
  const fresh = new Image();
  assert.equal(fresh.getAttribute("style"), null, "an image nothing styled has no style attribute");
  assert.equal(fresh.style, fresh.style, "the declaration is the same object each time");
}

console.log("image-element: ok");
