// Image() — engines use `new Image(); img.src = '...';  img.onload = ...`. migo.createImage() already returns a host
// Image with a `src` setter and onload/onerror, so a constructor hands that back, with one addition: a `blob:` URL
// (made by URL.createObjectURL) is turned into the bytes the runtime's loader takes -- a data: URL -- when it is set, while
// `src` still reads back as the blob URL so the code that revokes it (Phaser does, after `load`) finds it.

import { noteAttribute } from "./mutation-observer.js";
import { classNameOf, setClass } from "./animated-values.js";
import { ownStyle } from "./css-animations.js";
import { attributeValue, keepAttributeMethods, setAttributeValue } from "./own-attributes.js";
import { resolveBlobURL, blobToDataURL } from "./blob-url.js";
import { noteImage } from "./document-load.js";
import { withinPackage } from "./origin.js";
import { kindOf, packagePath } from "./resource.js";
import { hostImages } from "./image-registry.js";
import { datasetOf } from "./dataset.js";
import { NamedNodeMap, forgetAttributeNode } from "./attributes.js";
import { compileHandler, isElementHandlerName } from "./element-event-handlers.js";
import { HTMLImageElement, childNodeMembers, selectorMembers, setTabIndex, tabIndexOf, treeAccessors } from "./element.js";
import { removeStyleAttribute, setStyleAttribute, styleAttribute, styleDeclaration } from "./css-style.js";
import { blurElement, focusElement } from "./focus.js";
import { declareHidden, setHidden } from "./hidden-fields.js";
import EventTarget from "./event-target.js";
import { Event } from "./events.js";
import { markTrusted } from "./event-state.js";
import { ClassList } from "./class-list.js";
import { hostHas, isJoined, joinInterface } from "./host-class.js";

const packageSource = (url) => {
  const within = withinPackage(url);
  return within !== "" && kindOf(within) === "file" ? packagePath(within) : within;
};

// `src` as a page sets and reads it, over the runtime's: `host` is its descriptor. What was set reads back where the runtime
// was given something else.
const shownSources = new WeakMap();
function pageSource(host) {
  return {
    configurable: true,
    enumerable: false,
    get: function src() { return shownSources.get(this) ?? host.get.call(this); },
    set: function src(value) {
      const url = String(value === undefined || value === null ? "" : value);
      let given = value;
      if (url.startsWith("blob:")) {
        // A revoked or foreign blob URL loads nothing: the runtime is given a source it cannot open, and says so as an error.
        const blob = resolveBlobURL(url);
        given = blob ? blobToDataURL(blob) : url;
      } else if (packageSource(url) !== url) {
        // The game's own origin (origin.js), a query, an escape: the runtime is given the package file it names. OpenFL
        // names its images with a query (`assets/images/48.png?47686`), and none of them loaded.
        given = packageSource(url);
      }
      if (given === value) shownSources.delete(this);
      else shownSources.set(this, url);
      host.set.call(this, given);
    },
  };
}

// The runtime's image tells of `load` and `error` and of nothing else: a listener for any other event was dropped, there is no
// dispatch, and `onclick` was a listener nothing kept. An image is told of a tap as any element is -- a page's buttons are
// often images -- so it has the page's EventTarget (event-target.js) and handlers (element-event-handlers.js) in their
// place, and what the runtime calls, once it is set on an image, sends that image the event.
const events = new WeakMap(); // the runtime's class -> how one of its images is made to send its events
const sending = new WeakSet(); // the images that do
function installEvents(host) {
  const own = (name) => Object.getOwnPropertyDescriptor(host, name);
  const handlers = [own("onload"), own("onerror")];
  if (!own("addEventListener") || !handlers.every((handler) => handler && handler.set && handler.get)) return;
  const senders = ["load", "error"].map((type) => function send(event) {
    const sent = markTrusted(new Event(type));
    if (event && event.error !== undefined) sent.error = event.error;
    this.dispatchEvent(sent);
  });
  for (const name of ["onload", "onerror", "addEventListener", "removeEventListener", "dispatchEvent"]) delete host[name];
  events.set(host, (image) => {
    if (sending.has(image)) return;
    sending.add(image);
    declareHidden(image, { _listeners: undefined });
    handlers.forEach((handler, i) => {
      const before = handler.get.call(image);
      handler.set.call(image, senders[i]);
      if (typeof before === "function") image[["onload", "onerror"][i]] = before;
    });
  });
  // An image the page made from the platform's API sends its events from its first listener.
  setHidden(host, "addEventListener", function addEventListener(...args) {
    events.get(host)(this);
    return EventTarget.prototype.addEventListener.apply(this, args);
  });
}

// The runtime's images are HTMLImageElements (host-class.js), with the interface's own members on its prototype.
const IMAGE_MEMBERS = ["width", "height", "naturalWidth", "naturalHeight", "decode"];
function joinImage(image) {
  if (isJoined(image)) return;
  const host = Object.getPrototypeOf(image);
  installEvents(host);
  const source = Object.getOwnPropertyDescriptor(host, "src");
  joinInterface(image, HTMLImageElement, IMAGE_MEMBERS);
  if (!source || typeof source.set !== "function") return;
  if (!isJoined(image)) {
    Object.defineProperty(image, "src", pageSource(source));
    return;
  }
  delete host.src;
  Object.defineProperty(HTMLImageElement.prototype, "src", { ...pageSource(source), enumerable: true });
}

// What a browser's <img> has and the runtime's host image does not, defined only where missing: it is an element, with
// attributes. Excalibur's ImageSource keeps an image's filtering and wrapping as attributes on it (`setAttribute`, read
// back with `getAttribute` when it makes the texture), and every image it loaded failed with "image.setAttribute is not
// a function". The attributes a browser reflects -- src, id, class, crossorigin, data-* -- are kept in step with their
// properties; no other attribute is written to the host image, whose width and height are its own.
function installElementMembers(image) {
  const define = (name, descriptor) => {
    if (!hostHas(image, name)) Object.defineProperty(image, name, { configurable: true, ...descriptor });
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
  define("className", classNameOf((element, old) => noteAttribute(element, "class", old === "" ? null : old)));
  define("classList", { get() { return this._classList || (this._classList = new ClassList(this)); } });
  // `style`, a CSSStyleDeclaration, and assigning a string to it sets its declarations (`[PutForwards=cssText]`), as an
  // element's does. Cesium's navigation help sizes the icons it puts in it with `img.style.width = "25px"`, which threw
  // on the host image and left the Viewer without its toolbar.
  define("style", {
    get() {
      if (!this._style) ownStyle(this, (this._style = styleDeclaration()));
      return this._style;
    },
    set(value) { this.style.cssText = value === null ? "" : String(value); },
  });
  // The `tabindex` attribute, -1 without one (element.js), and the attributes as Attr nodes (attributes.js).
  define("tabIndex", { get() { return tabIndexOf(this); }, set(value) { setTabIndex(this, value); } });
  define("attributes", { get() { return this._attributeMap || (this._attributeMap = new NamedNodeMap(this)); } });
  // What is made later, declared hidden now (hidden-fields.js), as the canvas's are.
  declareHidden(image, {
    id: "", parentNode: null, scrollLeft: 0, scrollTop: 0,
    _dataset: undefined, _classList: undefined, _style: undefined, _attributeMap: undefined,
  });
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
      else if (key === "class") setClass(this, text);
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
      // `src`, `id` and `className` are these attributes: what a script set one to since is what it says.
      if (key === "id" && this.id) return String(this.id);
      if (key === "class" && this.className) return String(this.className);
      if (key === "src" && this.src) return String(this.src);
      if (!attributes.has(key)) return null;
      return key === "id" || key === "class" || key === "src" ? "" : attributes.get(key);
    },
    writable: true,
  });
  define("removeAttribute", {
    value(name) {
      const key = String(name).toLowerCase();
      forgetAttributeNode(this, key, attributeValue(this, key));
      attributes.delete(key);
      if (key === "id") this.id = "";
      else if (key === "class") setClass(this, "");
      else if (key === "style") removeStyleAttribute(this);
      else if (isElementHandlerName(key)) this[key] = null;
    },
    writable: true,
  });
  keepAttributeMethods(image);
  define("hasAttribute", { value(name) { return attributeValue(this, name) !== null; }, writable: true });
  define("getAttributeNames", {
    value() {
      const names = [...attributes.keys()].filter((key) => key !== "style");
      for (const [name, value] of [["id", this.id], ["class", this.className]]) if (value && !attributes.has(name)) names.unshift(name);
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
      for (const [name, value] of attributes) if (name !== "src") setAttributeValue(copy, name, value);
      if (!attributes.has("id") && this.id) copy.id = this.id;
      if (!attributes.has("class") && this.className) copy.className = this.className;
      if (!attributes.has("crossorigin") && this.crossOrigin != null) copy.crossOrigin = this.crossOrigin;
      const css = styleAttribute(this);
      if (css !== null) setAttributeValue(copy, "style", css);
      const src = attributeValue(this, "src");
      if (src !== null) setAttributeValue(copy, "src", src);
      return copy;
    },
    writable: true,
  });
  return image;
}

/// Put the runtime's image class in its place before the page looks at the interface.
export function joinHostImages() {
  if (typeof migo.createImage === "function") joinImage(migo.createImage());
}

export default function Image(width, height) {
  if (typeof migo.createImage !== "function") {
    throw new Error("[migo-web-adapter] migo.createImage is not available");
  }
  const image = migo.createImage(width, height);
  joinImage(image);
  events.get(Object.getPrototypeOf(image))?.(image);
  installElementMembers(image);
  hostImages.add(image);
  noteImage(image);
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
