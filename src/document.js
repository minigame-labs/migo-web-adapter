// document — minimal surface that engines initialise against.
// createElement(canvas|img|audio) returns a real host object via the wrappers;
// other tags return a plain HTMLElement. getElementById/querySelector return
// null for what the page has not, but for the global canvas (engines do `getElementById('GameCanvas')`).

import { CSSStyleDeclaration } from "./css-style.js";
import HTMLElement, { DocumentFragment, HTMLLinkElement, HTMLScriptElement, HTMLStyleElement, HTMLTemplateElement, HTMLVideoElement, Node } from "./element.js";
import { Comment, Text } from "./character-data.js";
import Image from "./image.js";
import Canvas from "./canvas.js";
import { SVG_NAMESPACE, createSVGElement } from "./svg.js";
import { HTMLAudioElement } from "./audio.js";
import location from "./location.js";
import { documentMembers } from "./document-members.js";
import { GLOBAL_EVENT_HANDLERS } from "./event-handlers.js";
import { documentBaseURI } from "./origin.js";
import { getWindowTarget, runEventHandler } from "./event-target.js";
import { upgradeTree } from "./custom-elements.js";
import DOMException from "./dom-exception.js";
import { FontFaceSet } from "./font-face.js";
import { Attr } from "./attributes.js";
import { createEvent } from "./events.js";
import { documentAnimations } from "./css-animations.js";
import { documentTimeline } from "./web-animations.js";
import { adopted, styleSheetList } from "./style-sheets.js";
import { byTagName, byClassName, byId, byName, queryAllStatic, queryFirst } from "./query.js";
import { htmlCollection } from "./html-collection.js";
import { documentWriteMembers } from "./document-write.js";
import { membersOnInterface } from "./interface-members.js";
import { theScreen } from "./screen.js";
import { HTMLFormElement, HTMLInputElement, HTMLTextAreaElement } from "./text-control.js";
import { makeElement } from "./html-interfaces.js";
import { setHidden } from "./hidden-fields.js";
import { traversalMembers } from "./node-iterator.js";
import { Range } from "./range.js";
import { getSelection } from "./selection.js";
import { createXMLDocument, importedXMLNode, isXMLNode } from "./dom-parser.js";
import { focusedElement } from "./focused.js";
import { retarget, shadowRoots } from "./shadow-tree.js";

// The document's visibility state (Page Visibility): "visible" or "hidden". index.js sets it from the app's show and
// hide, before it fires `visibilitychange`.
let visibility = "visible";
export function setDocumentVisibility(state) {
  visibility = state === "hidden" ? "hidden" : "visible";
}

function requireDocument(value, member) {
  if (value !== document) throw new TypeError(`Failed to read the '${member}' property from 'Document': Illegal invocation`);
}

// Document and HTMLDocument (DOM, HTML): the interfaces of `document`, which is an HTMLDocument. Content reads their
// prototypes as well as the document itself: Ebitengine binds `Object.getOwnPropertyDescriptor(Document.prototype,
// "hidden").get` to the document while its package initialises, and its Go panicked through syscall/js where there was no
// Document. The page has the one document: a new one, which `new Document()` makes in a browser, is not supported here,
// and HTMLDocument, as in a browser, has no constructor.
export class Document extends Node {
  constructor() {
    throw new TypeError("Failed to construct 'Document': a document other than the page's is not supported here");
  }

  get hidden() {
    requireDocument(this, "hidden");
    return visibility === "hidden";
  }

  get visibilityState() {
    requireDocument(this, "visibilityState");
    return visibility;
  }

  // DOCUMENT_NODE.
  get nodeType() { return 9; }
  get nodeName() { return "#document"; }

  // An event at the document goes on to the window -- the page's, which is the only document with one -- except `load`, which
  // stops at the document (DOM 2.9, the window is not in a load event's path).
  _eventParent(event) {
    return this.defaultView && event && event.type !== "load" ? getWindowTarget() : null;
  }

  // Its `on<type>` property, which a page sets, runs with its listeners.
  _runHandler(event) {
    runEventHandler(this, event);
  }
}

export class HTMLDocument extends Document {
  constructor() {
    throw new TypeError("Illegal constructor");
  }
}

// The page's element tree: <html> holding <head> and <body>. Engines measure
// against it -- Phaser on iOS appends a 100vh probe to documentElement to read
// the viewport height -- so it is an element, not the window.
const head = makeElement("head");
const body = makeElement("body");

// The screen, handed to a canvas the page makes once its document is ready, can turn out to be a feature probe:
// PixiJS 8 checks for WebGL with a canvas of its own -- made through its DOM adapter, which sizes it, then a context
// with a stencil, then WEBGL_lose_context's loseContext() -- each time it sets up a renderer, and a game that sets one
// up once its page has loaded handed that probe the screen. Lost, the screen's WebGL 1 context was the screen's for
// life: the renderer's WebGL 2 one was refused, and its init never finished (measured on Migo with PixiJS 8.23). So
// when a WebGL context of the handed screen is lost through the extension in the same run of script that made it,
// with the screen not in the document -- a probe's way, never a display canvas's --, the runtime lets the context go
// (`_releaseLostContext`) and the screen gets back the size it was handed with. It is not handed out again: the
// canvases a page makes after a probe are not its display either (PixiJS 8 next makes a WebGL test context it keeps),
// so the screen is left for a page that draws on it by name, and a page's own canvas is shown by the composite.
function releaseScreenFromProbes(screen, doc) {
  if (screen._probeGuard || typeof screen.getContext !== "function") return;
  setHidden(screen, "_probeGuard", true);
  const handed = { width: screen.width, height: screen.height, sized: !!screen._sizedByContent };
  const getContext = screen.getContext;
  setHidden(screen, "getContext", function (type, options) {
    const made = !this._context;
    const context = getContext.call(this, type, options);
    if (made && context && typeof context.getExtension === "function" && /^(webgl2?|experimental-webgl)$/.test(String(type))) {
      // Made in this run of script: a probe loses its context before anything else runs.
      let fresh = true;
      Promise.resolve().then(() => { fresh = false; });
      const getExtension = context.getExtension;
      let wrapped = null;
      context.getExtension = function (name) {
        const extension = getExtension.call(this, name);
        if (!extension || String(name).toLowerCase() !== "webgl_lose_context") return extension;
        if (!wrapped) {
          wrapped = {
            loseContext() {
              extension.loseContext();
              if (fresh && doc._mainCanvasRouted && screen._context === context && !doc.contains(screen)
                  && typeof screen._releaseLostContext === "function" && screen._releaseLostContext()) {
                if (screen.width !== handed.width) screen.width = handed.width;
                if (screen.height !== handed.height) screen.height = handed.height;
                screen._sizedByContent = handed.sized;
                setHidden(doc, "_screenHanded", false);
              }
            },
            restoreContext() { extension.restoreContext(); },
          };
        }
        return wrapped;
      };
    }
    return context;
  });
}

const documentElement = makeElement("html");
documentElement.appendChild(head);
documentElement.appendChild(body);

// What the document's lookups walk: the document's child nodes, which are its root element. query.js walks a root's
// descendants, so a lookup from <html> itself never found <html> (DOM 4.2.6: a document's descendants include it).
const documentTree = { get childNodes() { return [documentElement]; } };

// The lookups, which are of the document they are called on -- the page's unless it is one made from script or text
// (`createInertDocument`), whose tree is here. DOMPurify takes them off the page's document and calls them on the one it parsed
// into: of the page's tree whatever they were called on, they handed it the page's own <body> to sanitize.
const trees = new WeakMap();
const treeOf = (doc) => trees.get(doc) || documentTree;
const lookupMembers = {
  getElementsByTagName(tag) { return byTagName(treeOf(this), tag); },
  getElementsByName(name) { return byName(treeOf(this), name); },
  getElementsByClassName(names) { return byClassName(treeOf(this), names); },
  querySelector(selector) { return queryFirst(treeOf(this), selector, null); },
  querySelectorAll(selector) { return queryAllStatic(treeOf(this), selector, null); },
};
const documentChildren = htmlCollection(() => [documentElement]);

const document = {
  // The elements the document holds -- its root -- as the live collection a ParentNode has.
  get children() { return documentChildren; },
  // Starts "loading"; index.js walks it "loading" → "interactive" (fires
  // DOMContentLoaded) → "complete" (fires window `load`) on a deferred
  // macrotask, mirroring how a browser drives a `<script defer>` page. Browser
  // engines (Phaser, Egret, …) boot from those events, so they must fire.
  readyState: "loading",
  // The window the document belongs to: Paper.js reads a canvas's styles through
  // `canvas.ownerDocument.defaultView.getComputedStyle`, and threw on `paddingLeft` without it.
  get defaultView() { return globalThis; },
  onreadystatechange: null,
  documentElement,
  location,
  // The game's origin root (origin.js): what a relative asset path is resolved against.
  get baseURI() { return documentBaseURI(); },
  // The document's address: its location's (location.js), absolute, as a browser's is.
  get URL() { return location.href; },
  get documentURI() { return location.href; },
  // The document's FontFaceSet (font-face.js): PixiJS's web-font loader adds the faces it loads here.
  fonts: new FontFaceSet(),
  // The CSSOM (cssom.js): the document's style sheets, live, and the constructed sheets adopted after them.
  get styleSheets() { return styleSheetList; },
  get adoptedStyleSheets() { return adopted.get(); },
  set adoptedStyleSheets(value) { adopted.set(value); },
  ontouchstart: null,
  ontouchmove: null,
  ontouchend: null,
  ontouchcancel: null,
  style: new CSSStyleDeclaration(),

  head,
  body,
  // The document's title is the text of its first <title> element, whitespace collapsed (HTML 3.1.3); assigning makes a
  // <title> in the head when there is none. A page's <title> is found by tag name -- the Khronos WebGL suite's
  // glsl-generator.js reads `getElementsByTagName("title")[0].innerText` -- and `document.title = x` is how the lane's page
  // builder (and any script) gives it one.
  get title() {
    const found = byTagName(documentTree, "title")[0];
    return found ? String(found.textContent).trim().replace(/\s+/g, " ") : "";
  },
  set title(value) {
    let found = byTagName(documentTree, "title")[0];
    if (!found) {
      found = document.createElement("title");
      head.appendChild(found);
    }
    found.textContent = String(value);
  },
  // The element with focus (focus.js), or <body>.
  get activeElement() { return retarget(focusedElement(), document) || body; },
  // The classic script being executed (element.js sets it while one runs), else null.
  currentScript: null,

  // Set true by index.js when the document becomes ready (just before DOMContentLoaded is dispatched); gates
  // display-canvas routing below so it only applies to canvases created while an engine boots, not to the
  // feature-detection canvases an engine makes while its script loads.
  _domReady: false,
  _mainCanvasRouted: false,
  // Whether the screen is a canvas the page asked for by createElement, and has not let go of (`releaseScreenFromProbes`).
  _screenHanded: false,

  createElement(tag) {
    const t = String(tag).toLowerCase();
    if (t === "canvas") {
      // Migo presents only the onscreen canvas (rid 1, exposed as
      // `globalThis.canvas`). Browser engines that create their own render
      // canvas via `document.createElement('canvas')` (e.g. Phaser) would
      // otherwise draw into an offscreen buffer that is never shown. So the
      // first canvas created once the document is ready (DOMContentLoaded and
      // later: Phaser boots on DOMContentLoaded, other engines in a `load`
      // handler), while the onscreen canvas is still unclaimed (no rendering
      // context), is treated as the engine's display canvas and backed by the
      // onscreen surface. Engines that instead reuse the global `canvas`
      // (Pixi/Cocos) claim it before this fires and are unaffected;
      // feature-detection canvases are created while the script loads, before
      // the document is ready. And a page that already has a canvas of its own
      // in its document has its display canvas: a canvas it makes later is a
      // probe or a buffer -- Defold's loader checks for WebGL with one once its
      // assets have arrived -- and handed the screen it would hold the screen's
      // context, so the composite (display.js) could never show the page's
      // canvas on it. And an onscreen canvas the page has sized itself
      // (`canvas.width = ...`, which the runtime records) is the page's
      // already: Kaplay, handed it as its `canvas`, sizes it and then makes its
      // font cache's canvas before it asks for a context -- handed the screen,
      // that 2D canvas left the engine none (`getContext('webgl')` was null).
      const screen = theScreen();
      if (this._domReady && !this._mainCanvasRouted
          && screen && !screen._context && !screen._sizedByContent
          && this.getElementsByTagName("canvas").length === 0
          && !shadowRoots().some((root) => root.isConnected && root.querySelector("canvas") !== null)) {
        setHidden(this, "_mainCanvasRouted", true);
        setHidden(this, "_screenHanded", true);
        releaseScreenFromProbes(screen, this);
        return screen;
      }
      return new Canvas();
    }
    if (t === "img" || t === "image") return new Image();
    if (t === "audio") return new HTMLAudioElement();
    if (t === "video") return new HTMLVideoElement();
    if (t === "style") return new HTMLStyleElement();
    if (t === "input") return new HTMLInputElement();
    if (t === "textarea") return new HTMLTextAreaElement();
    if (t === "form") return new HTMLFormElement();
    if (t === "link") return new HTMLLinkElement();
    if (t === "script") return new HTMLScriptElement();
    if (t === "template") return new HTMLTemplateElement();
    return makeElement(tag);
  },

  // SVG's namespace makes SVG elements (svg.js: their own case, their namespace, the text measuring lottie-web reads
  // its fonts with); any other namespace an element as createElement makes it.
  createElementNS(ns, tag) { return ns === SVG_NAMESPACE ? createSVGElement(tag) : this.createElement(tag); },

  // A game owns the whole window: it has focus while it is visible. p5.js calls this while it loads.
  hasFocus() { return this.visibilityState === "visible"; },

  // Node.contains: the document is a node, and contains itself and everything in its tree. winit (the window layer of
  // Bevy and every Rust game engine on the web) sizes its canvas only when `document.contains(canvas)`, and the call
  // threw through the WebAssembly that made it.
  contains(node) {
    if (node === null || node === undefined) return false;
    return node === this || documentElement === node || documentElement.contains(node);
  },

  // A detached attribute node, for setAttributeNode (attributes.js); its name lower-cased, as in an HTML document.
  createAttribute(name) { return new Attr(String(name).toLowerCase()); },
  createEvent(name) { return createEvent(name); },
  createTextNode(text) { return new Text(text); },
  createComment(data) { return new Comment(data); },

  createDocumentFragment() { return new DocumentFragment(); },
  // Document.importNode (DOM 4.5): a copy of a node for this document, its descendants too when `deep` -- with
  // `template.content`, the other way a template is stamped out. A document has no copy here (cloneNode says so).
  importNode(node, deep = false) {
    if (!node || typeof node.cloneNode !== "function") {
      throw new TypeError("Failed to execute 'importNode' on 'Document': parameter 1 is not of type 'Node'.");
    }
    if (node.nodeType === 9) {
      throw new DOMException("Failed to execute 'importNode' on 'Document': The node provided is a document, which may not be imported.", "NotSupportedError");
    }
    // A parsed XML document's nodes are another kind (dom-parser.js): the copy is of the page's.
    if (isXMLNode(node)) return importedXMLNode(node, Boolean(deep), this);
    const copy = node.cloneNode(Boolean(deep));
    upgradeTree(copy);
    return copy;
  },
  // Document.adoptNode (DOM 4.5): the node, out of the tree it was in, owned by this document; one of a parsed XML document,
  // which is another kind here (dom-parser.js), as its copy of the page's kind.
  adoptNode(node) {
    leaveTree(node);
    if (isXMLNode(node)) return importedXMLNode(node, true, this);
    return ownedBy(this, node);
  },
  // DOM 5.5: a range at the start of the document. Selection API: the one selection there is.
  createRange() { return new Range(); },
  getSelection,
  ...traversalMembers,
  // Web Animations: the document's running animations -- none, as an element's (element.js).
  getAnimations() { return documentAnimations(); },
  get timeline() { return documentTimeline; },

  getElementById(id) {
    // The page's own element first. An engine that has none asks for the on-screen canvas by the id it always has
    // ("GameCanvas", which index.js names it), and gets the screen, which is in no document until a page puts it there.
    // The screen was answered first: a Cocos Creator page whose <canvas id="GameCanvas"> starts as `display: none` showed
    // the screen in its place once its scene had loaded, and its own canvas, found by selector, was never seen.
    const found = byId(documentTree, id);
    if (found) return found;
    const screen = theScreen();
    return screen && (screen.id === id || id === "GameCanvas") ? screen : null;
  },

  // Lookups walk the document's tree (query.js) -- <html> and everything under it: what an engine appended to <head> or
  // <body> can be found again, and so can <html>, which style-loader (in Phaser 4's dev build) inserts its styles into.
  ...lookupMembers,

  // `write`, `writeln`, `open`, `close`: markup a script writes while the page loads goes in after it (document-write.js).
  ...documentWriteMembers,

};

Object.defineProperties(document, documentMembers(documentTree, documentElement));
// As they are here, whatever becomes of the document's.
const pageMembers = { createElement: document.createElement, createElementNS: document.createElementNS };
// Its event handler properties, each null until a page sets it: the ones every element has and the document's own. A browser's
// document has them all, and a page that tests for one -- `"onvisibilitychange" in document` -- decides on that.
for (const type of [...GLOBAL_EVENT_HANDLERS, "readystatechange", "visibilitychange", "fullscreenchange", "fullscreenerror", "pointerlockchange", "pointerlockerror", "freeze", "resume", "prerenderingchange"]) {
  if (!(("on" + type) in document)) document["on" + type] = null;
}

// An HTMLDocument, as the page's document is. Its own members above are the ones this adapter keeps per document.
Object.setPrototypeOf(document, HTMLDocument.prototype);

// DOMImplementation (DOM 4.5.1): `document.implementation`. createHTMLDocument makes a document that is in no window -- <html>
// holding <head> and <body>, `defaultView` null, nothing in it runs or loads -- of the kind jQuery 3 makes while it loads, to see
// whether innerHTML builds two <form>s, and again for every string it parses into elements, so that what it builds from the string
// is inert until it is inserted into the page. Its tree is its own: the page's lookups never find what is in it. The page has the
// one window and the one document (`new Document()` throws); this is a document of an HTML string's, not a page.
const own = Symbol("DOMImplementation");

function ownedBy(document, node) {
  try { node.ownerDocument = document; } catch { /* a node whose owner is fixed keeps it */ }
  return node;
}

// What adopting begins with: `node` out of the tree it is in.
function leaveTree(node) {
  if (!node || typeof node.cloneNode !== "function") {
    throw new TypeError("Failed to execute 'adoptNode' on 'Document': parameter 1 is not of type 'Node'.");
  }
  if (node.nodeType === 9) {
    throw new DOMException("Failed to execute 'adoptNode' on 'Document': The node provided is of type '#document', which may not be adopted.", "NotSupportedError");
  }
  if (node.parentNode && typeof node.parentNode.removeChild === "function") node.parentNode.removeChild(node);
}

export function createInertDocument(title) {
  const html = makeElement("html");
  const docHead = makeElement("head");
  const docBody = makeElement("body");
  html.appendChild(docHead);
  html.appendChild(docBody);
  const tree = { get childNodes() { return [html]; } };
  // A node made for this document names it as its owner, as a node the page's document makes does.
  const made = (node) => ownedBy(doc, node);
  const doc = {
    readyState: "complete",
    defaultView: null,
    documentElement: html,
    head: docHead,
    body: docBody,
    location: null,
    baseURI: "about:blank",
    URL: "about:blank",
    documentURI: "about:blank",
    contentType: "text/html",
    characterSet: "UTF-8",
    charset: "UTF-8",
    inputEncoding: "UTF-8",
    compatMode: "CSS1Compat",
    activeElement: null,
    currentScript: null,
    // A document with no browsing context is hidden.
    get hidden() { return true; },
    get visibilityState() { return "hidden"; },
    get childNodes() { return [html]; },
    get children() { return [html]; },
    get firstChild() { return html; },
    get lastChild() { return html; },
    get firstElementChild() { return html; },
    get lastElementChild() { return html; },
    // The document's title is its <head>'s first <title>; assigning makes one when there is none.
    get title() {
      const found = byTagName(tree, "title")[0];
      return found ? String(found.textContent).trim().replace(/\s+/g, " ") : "";
    },
    set title(value) {
      let found = byTagName(tree, "title")[0];
      if (!found) {
        found = this.createElement("title");
        docHead.appendChild(found);
      }
      found.textContent = String(value);
    },
    createElement(tag) { return made(pageMembers.createElement.call(this, tag)); },
    createElementNS(ns, tag) { return made(pageMembers.createElementNS.call(this, ns, tag)); },
    createTextNode(text) { return made(new Text(text)); },
    createComment(data) { return made(new Comment(data)); },
    createDocumentFragment() { return made(new DocumentFragment()); },
    createAttribute(name) { return new Attr(String(name).toLowerCase()); },
    createEvent(name) { return createEvent(name); },
    importNode(node, deep) { return made(document.importNode(node, deep)); },
    // Document.adoptNode (DOM 4.5): the node, out of the tree it was in, owned by this document.
    adoptNode(node) {
      leaveTree(node);
      return made(node);
    },
    ...traversalMembers,
    hasFocus() { return false; },
    contains(node) {
      if (node === null || node === undefined) return false;
      return node === this || html === node || html.contains(node);
    },
    getElementById(id) { return byId(tree, id); },
    ...lookupMembers,
  };
  trees.set(doc, tree);
  Object.setPrototypeOf(doc, HTMLDocument.prototype);
  // `html` and what it holds are this document's.
  made(html); made(docHead); made(docBody);
  if (title !== undefined) {
    const element = doc.createElement("title");
    element.textContent = String(title);
    docHead.appendChild(element);
  }
  membersOnInterface(doc, Document.prototype, ["location"]);
  return doc;
}

export class DOMImplementation {
  constructor(token) {
    if (token !== own) throw new TypeError("Illegal constructor");
  }

  // DOM 4.5.1: `title` is optional, and a <title> is made only when it is given.
  createHTMLDocument(title) {
    return createInertDocument(title === undefined ? undefined : String(title));
  }

  // DOM 4.5.1: an XML document (dom-parser.js) with the root element the name says, or none for an empty name. Cesium builds
  // the KML it exports in one.
  createDocument(namespace, qualifiedName, doctype = null) {
    if (arguments.length < 2) {
      throw new TypeError(`Failed to execute 'createDocument' on 'DOMImplementation': 2 arguments required, but only ${arguments.length} present.`);
    }
    return createXMLDocument(namespace, qualifiedName, doctype);
  }

  createDocumentType(qualifiedName, publicId, systemId) {
    if (arguments.length < 3) {
      throw new TypeError(`Failed to execute 'createDocumentType' on 'DOMImplementation': 3 arguments required, but only ${arguments.length} present.`);
    }
    return { nodeType: 10, nodeName: String(qualifiedName), name: String(qualifiedName), publicId: String(publicId), systemId: String(systemId), ownerDocument: null };
  }

  // Always true, as DOM 4.5.1 has it: the method is there for content written before feature detection moved elsewhere.
  hasFeature() { return true; }
}

Object.defineProperty(document, "implementation", { value: new DOMImplementation(own), enumerable: true, configurable: true });

export default document;
