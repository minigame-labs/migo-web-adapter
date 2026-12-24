// Image() — engines use `new Image(); img.src = '...';  img.onload = ...`. migo.createImage() already returns a host
// Image with a `src` setter and onload/onerror, so a constructor hands that back, with one addition: a `blob:` URL
// (made by URL.createObjectURL) is turned into the bytes the runtime's loader takes -- a data: URL -- when it is set, while
// `src` still reads back as the blob URL so the code that revokes it (Phaser does, after `load`) finds it.

import { resolveBlobURL, blobToDataURL } from "./blob-url.js";
import { withinPackage } from "./origin.js";
import { kindOf, packagePath } from "./resource.js";
import { hostImages } from "./image-registry.js";
import { datasetOf } from "./dataset.js";
import { NamedNodeMap, forgetAttributeNode } from "./attributes.js";
import { compileHandler, isElementHandlerName } from "./element-event-handlers.js";
import { HTMLImageElement, childNodeMembers, selectorMembers, setTabIndex, tabIndexOf, treeAccessors } from "./element.js";
import { removeStyleAttribute, setStyleAttribute, styleAttribute, styleDeclaration } from "./css-style.js";
import { blurElement, focusElement } from "./focus.js";
import { declareHidden } from "./hidden-fields.js";

const packageSource = (url) => {
  const within = withinPackage(url);
  return within !== "" && kindOf(within) === "file" ? packagePath(within) : within;
};

function interceptBlobSources(image) {
  const proto = Object.getPrototypeOf(image);
  const descriptor = proto && Object.getOwnPropertyDescriptor(proto, "src");
  if (!descriptor || typeof descriptor.set !== "function") return image;
  let shown = null;
  Object.defineProperty(image, "src", {
    configurable: true,
    enumerable: false,
    get() { return shown !== null ? shown : descriptor.get.call(this); },
    set(value) {
      const url = String(value === undefined || value === null ? "" : value);
      if (url.startsWith("blob:")) {
        shown = url;
        const blob = resolveBlobURL(url);
        // A revoked or foreign blob URL loads nothing: the runtime is given a source it cannot open, and says so as an error.
        descriptor.set.call(this, blob ? blobToDataURL(blob) : url);
      } else if (packageSource(url) !== url) {
        // The game's own origin (origin.js), a query, an escape: the runtime is given the package file it names, and `src`
        // reads back as set. OpenFL names its images with one (`assets/images/48.png?47686`), and none of them loaded.
        shown = url;
        descriptor.set.call(this, packageSource(url));
      } else {
        shown = null;
        descriptor.set.call(this, value);
      }
    },
  });
  return image;
}

// What a browser's <img> has and the runtime's host image does not, defined only where missing: it is an element, with
// attributes. Excalibur's ImageSource keeps an image's filtering and wrapping as attributes on it (`setAttribute`, read
// back with `getAttribute` when it makes the texture), and every image it loaded failed with "image.setAttribute is not
// a function". The attributes a browser reflects -- src, id, class, crossorigin, data-* -- are kept in step with their
// properties; no other attribute is written to the host image, whose width and height are its own.
function installElementMembers(image) {
  const define = (name, descriptor) => {
    if (!(name in image)) Object.defineProperty(image, name, { configurable: true, ...descriptor });
  };
  const attributes = new Map();
  define("nodeType", { value: 1, writable: true });
  // "[object HTMLImageElement]", as Two.js and others ask before they take an image.
  define(Symbol.toStringTag, { value: "HTMLImageElement" });
  define("tagName", { value: "IMG", writable: true });
  define("nodeName", { value: "IMG", writable: true });
  define("namespaceURI", { value: "http://www.w3.org/1999/xhtml", writable: true });
  define("prefix", { value: null, writable: true });
  define("localName", { value: "img", writable: true });
  define("ownerDocument", { get() { return globalThis.document; } });
  define("parentElement", { get() { return this.parentNode || null; } });
  define("dataset", { get() { return this._dataset || (this._dataset = datasetOf(this)); } });
  define("className", { value: "", writable: true });
  // `style`, a CSSStyleDeclaration, and assigning a string to it sets its declarations (`[PutForwards=cssText]`), as an
  // element's does. Cesium's navigation help sizes the icons it puts in it with `img.style.width = "25px"`, which threw
  // on the host image and left the Viewer without its toolbar.
  define("style", {
    get() { return this._style || (this._style = styleDeclaration()); },
    set(value) { this.style.cssText = value === null ? "" : String(value); },
  });
  // The `tabindex` attribute, -1 without one (element.js), and the attributes as Attr nodes (attributes.js).
  define("tabIndex", { get() { return tabIndexOf(this); }, set(value) { setTabIndex(this, value); } });
  define("attributes", { get() { return this._attributeMap || (this._attributeMap = new NamedNodeMap(this)); } });
  // What is made later, declared hidden now (hidden-fields.js), as the canvas's are.
  declareHidden(image, { id: "", parentNode: null, _dataset: undefined, _style: undefined, _attributeMap: undefined });
  for (const [name, value] of Object.entries(selectorMembers)) define(name, { value, writable: true });
  // A child in the tree, as the canvas is (element.js): remove(), before(), after(), replaceWith(), its siblings. A page
  // took an <img> it had shown out of the document with img.remove(), which threw.
  for (const [name, value] of Object.entries(childNodeMembers)) define(name, { value, writable: true });
  for (const [name, descriptor] of Object.entries(treeAccessors)) define(name, descriptor);
  define("contains", { value(other) { return other === this; }, writable: true });
  // Focusable with a tabindex, as any element (focus.js).
  define("focus", { value() { focusElement(this); }, writable: true });
  define("blur", { value() { blurElement(this); }, writable: true });
  define("setAttribute", {
    value(name, value) {
      const key = String(name).toLowerCase();
      const text = String(value);
      attributes.set(key, text);
      if (key === "src") this.src = text;
      else if (key === "id") this.id = text;
      else if (key === "class") this.className = text;
      else if (key === "crossorigin") this.crossOrigin = text;
      else if (key === "style") setStyleAttribute(this, text);
      // `<img onload="start()">`: the host image runs its own `on<event>` property (the runtime calls it as the image
      // decodes), so the attribute's text is compiled into that.
      else if (isElementHandlerName(key)) this[key] = compileHandler(text);
    },
    writable: true,
  });
  define("getAttribute", {
    value(name) {
      const key = String(name).toLowerCase();
      // The declarations' own text, which a change through `style` moves (css-style.js).
      if (key === "style") return styleAttribute(this);
      if (attributes.has(key)) return attributes.get(key);
      if (key === "src" && this.src) return String(this.src);
      if (key === "id" && this.id) return String(this.id);
      if (key === "class" && this.className) return String(this.className);
      if (key === "style") return styleAttribute(this);
      return null;
    },
    writable: true,
  });
  define("removeAttribute", {
    value(name) {
      const key = String(name).toLowerCase();
      forgetAttributeNode(this, key, this.getAttribute(key));
      attributes.delete(key);
      if (key === "id") this.id = "";
      else if (key === "class") this.className = "";
      else if (key === "style") removeStyleAttribute(this);
      else if (isElementHandlerName(key)) this[key] = null;
    },
    writable: true,
  });
  define("hasAttribute", { value(name) { return this.getAttribute(name) !== null; }, writable: true });
  define("getAttributeNames", {
    value() {
      const names = [...attributes.keys()].filter((key) => key !== "style");
      // Where it stood when it was set, else last, as a change through `style` makes it (attributes.js).
      return styleAttribute(this) === null ? names : [...names, "style"];
    },
    writable: true,
  });
  // Node.cloneNode (DOM 4.4): a new image with its attributes -- the src, id, class and crossOrigin a page set as
  // properties are attributes in a browser -- which loads its source as any image does. An image has no children, so
  // a deep copy is the same; element.js copies one inside a subtree this way.
  define("cloneNode", {
    value() {
      const copy = Image();
      for (const [name, value] of attributes) if (name !== "src") copy.setAttribute(name, value);
      if (!attributes.has("id") && this.id) copy.id = this.id;
      if (!attributes.has("class") && this.className) copy.className = this.className;
      if (!attributes.has("crossorigin") && this.crossOrigin != null) copy.crossOrigin = this.crossOrigin;
      const css = styleAttribute(this);
      if (css !== null) copy.setAttribute("style", css);
      const src = this.getAttribute("src");
      if (src !== null) copy.setAttribute("src", src);
      return copy;
    },
    writable: true,
  });
  return image;
}

export default function Image(width, height) {
  if (typeof migo.createImage !== "function") {
    throw new Error("[migo-web-adapter] migo.createImage is not available");
  }
  const image = installElementMembers(interceptBlobSources(migo.createImage(width, height)));
  hostImages.add(image);
  return image;
}

// `Image` is the named constructor of HTMLImageElement: they have one prototype, and what one makes is an instance of the
// other's. OpenFL takes a bitmap's source for an image by `value instanceof Image`, and drew `undefined`.
Object.defineProperty(Image, "prototype", { value: HTMLImageElement.prototype, writable: false });
Object.defineProperty(Image, Symbol.hasInstance, { value: (value) => value instanceof HTMLImageElement });

/// `createImageBitmap` that also takes a Blob (Pixi loads textures as `fetch -> blob -> createImageBitmap`): the Blob
/// becomes an Image the runtime's own `createImageBitmap` takes.
export function wrapCreateImageBitmap(original) {
  return function createImageBitmap(source, ...args) {
    if (!(source && source._bytes instanceof Uint8Array && typeof source.slice === "function" && typeof source.type === "string")) {
      return original.call(this, source, ...args);
    }
    return new Promise((resolve, reject) => {
      const image = Image();
      image.onload = () => original.call(globalThis, image, ...args).then(resolve, reject);
      image.onerror = (event) => reject(new (globalThis.DOMException || Error)("The source image could not be decoded.", "InvalidStateError"));
      image.src = blobToDataURL(source);
    });
  };
}
