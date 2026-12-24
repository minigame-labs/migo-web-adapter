// Canvas — engines either call `document.createElement('canvas')` or
// `new Canvas()`. Both must return a host canvas (with getContext, width,
// height, toDataURL). migo.createCanvas() already does that, so we just
// expose a constructor wrapper for the `new Canvas()` form.

import { noteAttribute } from "./mutation-observer.js";
import { classNameOf, setClass } from "./animated-values.js";
import { ownStyle } from "./css-animations.js";
import { attributeValue, keepAttributeMethods, setAttributeValue } from "./own-attributes.js";
import { domRect } from "./dom-rect.js";
import EventTarget, { runEventHandler } from "./event-target.js";
import { requestFullscreen } from "./fullscreen.js";
import { installPointerCapture } from "./pointer.js";
import { ClassList } from "./class-list.js";
import { removeStyleAttribute, setStyleAttribute, styleAttribute, styleDeclaration } from "./css-style.js";
import { HTMLCanvasElement, childNodeMembers, clientRects, insertAdjacentMembers, parentNodeAccessors, parentNodeMembers, selectorMembers, setTabIndex, tabIndexOf, treeAccessors } from "./element.js";
import { pointerLockMembers } from "./pointer-lock.js";
import { borderBoxesOf, boxOf, screenPlacement, zoomOf } from "./layout.js";
import { blurElement, focusElement } from "./focus.js";
import { datasetOf } from "./dataset.js";
import { NamedNodeMap, forgetAttributeNode } from "./attributes.js";
import { theScreen } from "./screen.js";
import { compileHandler, isElementHandlerName } from "./element-event-handlers.js";
import { cascadedValue, styleSheetsChanged } from "./style-sheets.js";
import { installPageWebGLDefaults } from "./webgl-defaults.js";
import { declareHidden } from "./hidden-fields.js";
import { hostHas, isJoined, joinInterface } from "./host-class.js";
import { canvasBlob } from "./canvas-blob.js";
import { rootOfTree } from "./node-members.js";
import { offsetAccessors } from "./offsets.js";
import { parentThroughShadow } from "./shadow-tree.js";

export default function Canvas() {
  if (typeof migo.createCanvas !== "function") {
    throw new Error("[migo-web-adapter] migo.createCanvas is not available");
  }
  const c = migo.createCanvas();
  joinCanvas(c);
  // A canvas element is 300 x 150 until the page sizes it (HTML). The runtime makes every canvas after the screen at
  // the screen's size, the mini-game platform's default; the screen itself -- the first, made by index.js before
  // there is a screen -- keeps the size the runtime gave it, which follows the surface until the page sizes it.
  if (theScreen() !== null) {
    c.width = 300;
    c.height = 150;
  }
  // A canvas is an EventTarget a page adds listeners to (touch, pointer, keyboard input) and dispatches events at.
  installEventTarget(c);
  if (!isJoined(c)) installPageWebGLDefaults(c);
  // Pointer capture is bookkeeping here (every event goes to the one canvas) but engines call it.
  installPointerCapture(c);
  installElementMembers(c);
  // The runtime's canvas has a plain object for a style (Phaser's scale manager writes margins to it); make it a
  // CSSStyleDeclaration holding the same, so setProperty and cssText work on a canvas as on any element.
  // And assigning a string to it sets its declarations, as `[PutForwards=cssText]` does on any element (element.js).
  try {
    const declaration = styleDeclaration(c.style);
    ownStyle(c, declaration);
    Object.defineProperty(c, "style", {
      configurable: true,
      enumerable: false,
      get() { return declaration; },
      set(value) { declaration.cssText = value === null ? "" : String(value); },
    });
  } catch (_) {
    // a style the runtime made read-only stays as it is
  }
  return c;
}

// What a browser's <canvas> has and the runtime's host canvas does not, defined only where missing. Engines call these
// without feature detection because a DOM element always has them: Babylon.js's pointer-down handler ends with
// `canvas.focus()`, and the TypeError it threw there stopped every pointer observable of a Babylon scene. Things Migo
// cannot do (fullscreen) are left absent so `'requestFullscreen' in canvas` stays honest; a pointer lock is the host's to
// take, and refused by a host that cannot (pointer-lock.js).
// The id, class and style attributes are the canvas's `id`, `className` and `style`, as an element's are. The runtime's
// canvas sizes itself by width and height and keeps any other attribute as a string of its own, so a canvas made from
// markup -- `<canvas id="game" class="full">` through innerHTML or insertAdjacentHTML -- had no id to be found by and no
// class for a selector or a style sheet to match. What the runtime keeps is kept too, for getAttribute.
function reflectAttributes(c) {
  const set = c.setAttribute;
  const get = c.getAttribute;
  const remove = c.removeAttribute;
  if (typeof set !== "function" || typeof get !== "function") return;
  // The names it was given, in order, for getAttributeNames and a copy (cloneNode): the runtime keeps their values only.
  const names = new Set();
  Object.defineProperty(c, "setAttribute", {
    configurable: true,
    writable: true,
    value(name, value) {
      const key = String(name).toLowerCase();
      const text = String(value);
      if (key === "id") this.id = text;
      else if (key === "class") setClass(this, text);
      else if (key === "style") setStyleAttribute(this, text);
      else if (isElementHandlerName(key)) this[key] = compileHandler(text);
      set.call(this, name, value);
      names.add(key);
      styleSheetsChanged();
    },
  });
  Object.defineProperty(c, "getAttribute", {
    configurable: true,
    writable: true,
    value(name) {
      const key = String(name).toLowerCase();
      if (key === "id" && this.id) return String(this.id);
      if (key === "class" && this.className) return String(this.className);
      if (key === "id" || key === "class") return names.has(key) ? "" : null;
      // The declarations' serialization once they were changed through `style` (css-style.js).
      if (key === "style") return styleAttribute(this);
      return get.call(this, name);
    },
  });
  if (typeof remove === "function") {
    Object.defineProperty(c, "removeAttribute", {
      configurable: true,
      writable: true,
      value(name) {
        const key = String(name).toLowerCase();
        forgetAttributeNode(this, key, attributeValue(this, key));
        if (key === "id") this.id = "";
        else if (key === "class") setClass(this, "");
        else if (key === "style") removeStyleAttribute(this);
        else if (isElementHandlerName(key)) this[key] = null;
        remove.call(this, name);
        names.delete(key);
        styleSheetsChanged();
      },
    });
  }
  keepAttributeMethods(c);
  Object.defineProperty(c, "getAttributeNames", {
    configurable: true,
    writable: true,
    value() {
      const listed = [...names];
      for (const [name, present] of [["id", this.id], ["class", this.className]]) {
        if (present && !names.has(name)) listed.unshift(name);
      }
      // Last when only a change through `style` made it, as for an element (attributes.js).
      if (!names.has("style") && styleAttribute(this) !== null) listed.push("style");
      return listed;
    },
  });
  // Node.cloneNode (DOM 4.4): a new canvas, blank, with its attributes; its width and height are attributes in a
  // browser once the page sized it. The screen the page never sized has the size of the surface, not of an attribute, so
  // its copy is a canvas's default 300 x 150. A canvas holds no nodes, so a deep copy is the same.
  Object.defineProperty(c, "cloneNode", {
    configurable: true,
    writable: true,
    value() {
      const copy = Canvas();
      for (const name of this.getAttributeNames()) {
        if (name !== "width" && name !== "height") setAttributeValue(copy, name, attributeValue(this, name));
      }
      if (this !== theScreen() || this._sizedByContent) {
        copy.width = this.width;
        copy.height = this.height;
      }
      return copy;
    },
  });
}

// The runtime's canvas has an EventTarget of its own -- one flat list of listeners, no options -- that cannot take part in a
// dispatch through the page: no capture or bubble pass, `once`, `passive` or `signal`, and an event at it goes no further than it.
// The canvas gets the adapter's in its place, with what it kept (a listener added before) moved over, and its `on<type>`
// property, which the runtime calls after its listeners, run in the same place in the canvas's turn. A screen no page attached
// has <body> for a parent, where the page's hit test lands.
function installEventTarget(c) {
  const kept = c._listeners;
  const define = (name, value) => Object.defineProperty(c, name, { value, writable: true, configurable: true, enumerable: false });
  define("_listeners", Object.create(null));
  for (const name of ["addEventListener", "removeEventListener", "dispatchEvent", "_runListeners", "_callListeners", "_reportException"]) define(name, EventTarget.prototype[name]);
  define("_eventParent", function _eventParent() {
    if (this.parentNode) return this.parentNode;
    const document = globalThis.document;
    return this === theScreen() && document ? document.body || null : null;
  });
  // An `on<type>` of a joined canvas is every element's: a listener (element-event-handlers.js).
  if (!isJoined(c)) define("_runHandler", function _runHandler(event) { runEventHandler(this, event); });
  define("requestFullscreen", requestFullscreen);
  if (kept) {
    for (const type of Object.keys(kept)) for (const listener of kept[type]) c.addEventListener(type, listener);
  }
}

// toBlob(callback, type, quality) (HTML): the pixels as they are now, encoded as toDataURL's are, handed to the callback as
// a Blob in a task of its own -- null for a canvas with no pixels. An encoding that throws throws here, and the callback is
// never called. Babylon.js's DumpTools encodes through it the textures a glTF export writes as images: without it an
// export with a texture of raw pixels threw.
function toBlob(callback, type, quality) {
  if (arguments.length < 1) {
    throw new TypeError("Failed to execute 'toBlob' on 'HTMLCanvasElement': 1 argument required, but only 0 present.");
  }
  if (typeof callback !== "function") {
    throw new TypeError("Failed to execute 'toBlob' on 'HTMLCanvasElement': parameter 1 is not of type 'BlobCallback'.");
  }
  const blob = canvasBlob(this, type === undefined ? "image/png" : String(type), quality);
  setTimeout(() => callback(blob), 0);
}

// The runtime's canvases are HTMLCanvasElements (host-class.js), with the interface's own members on its prototype.
function joinCanvas(c) {
  if (isJoined(c)) return;
  joinInterface(c, HTMLCanvasElement, ["width", "height", "getContext", "toDataURL"], ["style"]);
  if (!isJoined(c)) return;
  // A page's WebGL contexts are antialiased unless it says otherwise (webgl-defaults.js).
  installPageWebGLDefaults(HTMLCanvasElement.prototype);
  for (const [name, value] of [["getContext", HTMLCanvasElement.prototype.getContext], ["toBlob", toBlob]]) {
    Object.defineProperty(HTMLCanvasElement.prototype, name, { value, writable: true, configurable: true, enumerable: true });
  }
}

function installElementMembers(c) {
  const define = (name, descriptor) => {
    if (!hostHas(c, name)) Object.defineProperty(c, name, { configurable: true, ...descriptor });
  };
  define("nodeType", { value: 1, writable: true });
  // What `Object.prototype.toString` calls it: Two.js takes a canvas as a texture's image only when it is an
  // "[object HTMLCanvasElement]", and drew its sprites black.
  define(Symbol.toStringTag, { value: "HTMLCanvasElement" });
  define("tagName", { value: "CANVAS", writable: true });
  define("nodeName", { value: "CANVAS", writable: true });
  define("namespaceURI", { value: "http://www.w3.org/1999/xhtml", writable: true });
  define("prefix", { value: null, writable: true });
  define("localName", { value: "canvas", writable: true });
  // The `tabindex` attribute, -1 without one (element.js): Babylon.js gives the canvas its own unless it has one.
  define("tabIndex", { get() { return tabIndexOf(this); }, set(value) { setTabIndex(this, value); } });
  // Its attributes as Attr nodes (attributes.js), as any element's.
  define("attributes", { get() { return this._attributeMap || (this._attributeMap = new NamedNodeMap(this)); } });
  for (const [name, { get }] of Object.entries(offsetAccessors)) define(name, { get });
  define("ownerDocument", { get() { return globalThis.document; } });
  define("parentElement", { get() { return this.parentNode || null; } });
  define("isConnected", {
    get() {
      const root = globalThis.document;
      for (let node = this.parentNode; node; node = parentThroughShadow(node)) {
        if (node === root || node === root.body || node === root.documentElement) return true;
      }
      return false;
    },
  });
  define("getRootNode", {
    value(options) { return rootOfTree(this, options); },
    writable: true,
  });
  define("dataset", { get() { return this._dataset || (this._dataset = datasetOf(this)); } });
  define("className", classNameOf((element, old) => noteAttribute(element, "class", old === "" ? null : old)));
  define("classList", { get() { return this._classList || (this._classList = new ClassList(this)); } });
  define("contains", { value(other) { return other === this; }, writable: true });
  define("toBlob", { value: toBlob, writable: true });
  for (const [name, value] of Object.entries({ ...insertAdjacentMembers, ...parentNodeMembers, ...childNodeMembers, ...selectorMembers, ...pointerLockMembers() })) {
    define(name, { value, writable: true });
  }
  for (const [name, descriptor] of Object.entries(treeAccessors)) define(name, descriptor);
  for (const [name, descriptor] of Object.entries(parentNodeAccessors)) define(name, descriptor);
  define("hasAttribute", { value(name) { return typeof this.getAttribute === "function" && attributeValue(this, name) != null; }, writable: true });
  // What is made later -- its parent when it is appended, its id when it is named (the screen's "GameCanvas" too), the
  // lazily made dataset, class list and attribute nodes -- declared hidden now (hidden-fields.js).
  declareHidden(c, { id: "", parentNode: null, scrollLeft: 0, scrollTop: 0, _dataset: undefined, _classList: undefined, _attributeMap: undefined });
  reflectAttributes(c);
  // Its layout: the CSS box a browser lays it out in, not its drawing buffer. The runtime's getters answered the buffer's
  // size, which a page that sizes its buffer from its box then multiplies by devicePixelRatio -- a Unity WebGL build
  // does each frame (its canvas's getBoundingClientRect() times the ratio), and on a phone at a ratio of 3 the buffer
  // grew threefold a frame until the runtime refused it. And the box is what pointer positions are mapped through: an
  // engine that draws at a resolution of its own (Pixi's autoDensity: a buffer of the CSS size times the resolution)
  // divides by box / buffer, which the buffer's size made 1. The box is the canvas's `style` size as the composite lays
  // it out (layout.js) when it has one; the screen without one may fill the window (`screenPlacement`); any other canvas is
  // its intrinsic size, its buffer's in CSS pixels. Any other canvas in no document has no box at all (CSSOM View: a zero
  // rect, zero client sizes), as its getClientRects() says -- the screen has one wherever the page put it, since Migo
  // shows it; one under `display: none` has none either, which the layout's chain answers. Its intrinsic size was answered: Babylon.js sizes its buffer from clientWidth and falls back to
  // width * hardwareScalingLevel only for a zero, so a canvas it was never given to the page with grew to 667 x 444 at
  // a scaling of 0.9 and stayed that size for every engine made on it after.
  const box = (canvas) => {
    if (canvas !== theScreen() && !canvas.isConnected) return { left: 0, top: 0, width: 0, height: 0 };
    const innerWidth = +globalThis.innerWidth || canvas.width;
    const innerHeight = +globalThis.innerHeight || canvas.height;
    if (canvas === theScreen()) return screenPlacement(canvas, innerWidth, innerHeight) ?? { left: 0, top: 0, width: innerWidth, height: innerHeight, window: true };
    return boxOf(canvas, innerWidth, innerHeight);
  };
  // Its border box, before any transform and as drawn (CSSOM View 7): `getBoundingClientRect` and `offsetWidth` are its
  // content box with the padding and the border a page gives it, `clientWidth` has the padding. A `border: 1px solid` round
  // a game's canvas was in neither, and EaselJS, which takes both off the rectangle to place a touch, was out by them.
  // As it is drawn it is `zoom` times as large as the canvas is told its own sizes are.
  const borderBox = (canvas) => {
    const content = box(canvas);
    const none = { left: 0, top: 0, right: 0, bottom: 0 };
    // The screen that fills the window is all content.
    if (!canvas.isConnected || content.window) return { ...content, own: content, border: none, zoom: 1 };
    const own = borderBoxesOf(canvas, +globalThis.innerWidth || canvas.width, +globalThis.innerHeight || canvas.height).at(-1);
    if (!own || own.element !== canvas) return { ...content, own: content, border: none, zoom: 1 };
    return { left: own.left, top: own.top, width: own.width, height: own.height, own: { width: own.contentWidth, height: own.contentHeight }, border: own.border, zoom: own.zoom };
  };
  const layout = (name, descriptor) => Object.defineProperty(c, name, { configurable: true, ...descriptor });
  layout("clientWidth", { get() { const { own, border, zoom } = borderBox(this); return Math.round((own.width - border.left - border.right) / zoom); } });
  layout("clientHeight", { get() { const { own, border, zoom } = borderBox(this); return Math.round((own.height - border.top - border.bottom) / zoom); } });
  layout("clientLeft", { get() { const { border, zoom } = borderBox(this); return Math.round(border.left / zoom); } });
  layout("clientTop", { get() { const { border, zoom } = borderBox(this); return Math.round(border.top / zoom); } });
  layout("offsetWidth", { get() { const { own, zoom } = borderBox(this); return Math.round(own.width / zoom); } });
  layout("offsetHeight", { get() { const { own, zoom } = borderBox(this); return Math.round(own.height / zoom); } });
  layout("currentCSSZoom", { get() { return zoomOf(this); } });
  layout("getBoundingClientRect", {
    value() {
      const { left, top, width, height } = borderBox(this);
      return domRect(left, top, width, height);
    },
    writable: true,
  });
  define("getClientRects", { value() { return clientRects(this); }, writable: true });
  define("focus", { value() { focusElement(this); }, writable: true });
  define("blur", { value() { blurElement(this); }, writable: true });
}
