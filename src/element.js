// Minimal DOM node tree.
// Real games rarely walk the DOM tree, but engines (Cocos/Egret/Pixi) do call
// appendChild / removeChild / parentNode during canvas setup. We track
// parent + children just well enough to make those calls non-throwing.

import { attributeValue, keepAttributeMethods, removeAttributeValue, setAttributeValue } from "./own-attributes.js";
import { domRect, domRectList } from "./dom-rect.js";
import { renderedText, setInnerText } from "./inner-text.js";
import { givenBox, textBoxSize, usedEdges, zoomOf } from "./layout.js";
import { CSSStyleDeclaration, removeStyleAttribute, setStyleAttribute, styleAttribute } from "./css-style.js";
import { pointerCaptureMethods } from "./pointer.js";
import { ClassList, DOMTokenList } from "./class-list.js";
import { StyleSheetList } from "./cssom.js";
import { byTagName, byClassName, byId, queryAllStatic, queryFirst, matches, closest } from "./query.js";
import EventTarget from "./event-target.js";
import DOMException from "./dom-exception.js";
import { hostImages } from "./image-registry.js";
import { pointerLockMembers } from "./pointer-lock.js";
import { htmlCollection } from "./html-collection.js";
import { setMember } from "./interface-members.js";
import { classNameOf, setClass } from "./animated-values.js";
import { elementAnimations, ownStyle } from "./css-animations.js";
import { animate } from "./web-animations.js";
import { readsStyleSheets } from "./cssom.js";
import { BASE_URI, documentBaseURI, resolveAddress, setDocumentBase, withinPackage } from "./origin.js";
import { parseHtmlFragment, serializeChildren, serializeNode } from "./html-fragment.js";
import { installNodeMembers, rootOfTree, treeParent } from "./node-members.js";
import { installReflectedAttributes } from "./reflect.js";
import { requestFullscreen } from "./fullscreen.js";
import { theScreen } from "./screen.js";
import { offsetAccessors } from "./offsets.js";
import { holdDocument, whenParsed } from "./document-load.js";
import { reportException } from "./report.js";
import { readScript } from "./worker.js";
import { datasetOf } from "./dataset.js";
import {
  NamedNodeMap, attributeNames, attributeNode, copyAttributeNamespaces, forgetAttributeNamespace, forgetAttributeNode,
  getAttributeNS, hasAttributeNS, removeAttributeNS, removeAttributeNode, setAttributeNS, setAttributeNode,
} from "./attributes.js";
import { classOf, noteClass, reflects, reflectsAttribute } from "./interface-registry.js";
import { noteAttribute, noteChildList } from "./mutation-observer.js";
import { blurElement, focusElement, moveFocus } from "./focus.js";
import { adoptedOf, attributeChanged as attributeStyled, cascadedValue, isStyleSheetLink, sheetFor, sheetsOfShadow, styleSheetsChanged } from "./style-sheets.js";
import { defineElementEventHandlers, isElementHandlerName, setHandler, setHandlerAttribute } from "./element-event-handlers.js";
import { Event, MouseEvent } from "./events.js";
import {
  anyDefined, definitionOf, giveReactions, isCustom, isInert, markCustom, markInert, noteAttributeChanged, noteConnected, noteDisconnected, upgradeTree,
  upgrading,
} from "./custom-elements.js";
import {
  flatParent, isSlotted, onSlotChange, parentThroughShadow, registerShadow, retarget, rootOf, shadowOf, slotOf,
} from "./shadow-tree.js";
import { focusedElement, holdsFocus } from "./focused.js";

// Browser boot pages commonly load the engine/game via a `<script src>` that
// webpack/rollup emit (e.g. Phaser/Egret HTML output: an index.html whose only
// job is `<script src="main.<hash>.js">`). A mini-game host has no HTML parser,
// so nothing loads that chunk and the game never boots. Mini-game runtimes
// (correctly, as the reference platform does) forbid loading REMOTE scripts, but a script that
// points at a LOCAL file bundled inside the game package is safe: read it via
// the host filesystem and execute it in global scope, then fire the element's
// `load` event so the boot sequence continues. Remote (http/https) srcs are
// refused. This runs once per connected <script src>, deferred to a microtask
// so an `onload` assigned right after `appendChild` is observed.
//
// As HTML runs a script element: a script that cannot be had fires `error` and runs nothing; one that runs and throws
// has its exception reported, and its `load` still fires (the script was fetched and executed -- that is what `load`
// says); an `onload` or `load` listener that throws is reported too. All three were one failure: a loader whose own
// `onload` threw (a Unity build's, on a URL it could not make) was logged as a script that failed to load, its `error`
// fired, and nothing that watches for errors heard of it.
// The first `<base href>` in the document sets its base URL (origin.js), as in HTML -- when it enters the document with
// its href, or when the href is given to it there.
let baseElement = null;
function maybeSetBase(node) {
  if (!node || node.tagName !== "BASE" || (baseElement && baseElement !== node)) return;
  const href = typeof node.getAttribute === "function" ? attributeValue(node, "href") : null;
  if (href == null) return;
  // One in a frame's document is that document's.
  if (node.ownerDocument && node.ownerDocument !== globalThis.document) return;
  baseElement = node;
  setDocumentBase(String(href));
}

// The package file a script's or a style sheet's URL names: its path without the query and the fragment, each escape the
// character it stands for (`Celeste%20Classic.js` is the file "Celeste Classic.js"), as `packagePath` reads an image's.
export function packageFile(src) {
  const path = src.replace(/^\.?\//, "").split("#")[0].split("?")[0];
  try { return decodeURIComponent(path); } catch { return path; }
}

// A style sheet's text, from the package's file its address names.
function styleSheetFile(href) {
  const src = withinPackage(href);
  if (/^(https?:)?\/\//i.test(src) || /^data:/i.test(src)) throw new Error("non-local style sheet blocked");
  const path = packageFile(src);
  const fs = typeof migo !== "undefined" && migo.getFileSystemManager && migo.getFileSystemManager();
  if (!fs || typeof fs.readFileSync !== "function") throw new Error("no filesystem manager to read a local style sheet");
  return String(fs.readFileSync(path, "utf8"));
}
// One an @import names, against the address of the sheet it is in, or the document's.
readsStyleSheets((address, base) => {
  const { href } = new URL(address, base ?? documentBaseURI());
  return { href, text: styleSheetFile(href) };
});

// A style sheet <link> entering the document: its file read from the package now, so the rules apply before the
// scripts after it run -- in the page it came from, a style sheet in the markup holds back the scripts that follow it --
// and `load` (or `error`, for a file that cannot be had) fired after, as a browser fires it. style-sheets.js cascades
// what it read. The file is read again when the link's href changes while it is in the document.
function maybeLoadStyleSheet(node) {
  if (!node || node.tagName !== "LINK" || !isStyleSheetLink(node)) return;
  const href = attributeValue(node, "href") ?? (typeof node.href === "string" ? node.href : null);
  if (href === null || href === "" || node._styleSheetHref === href) return;
  node._styleSheetHref = href;
  let failure = null;
  try {
    node._styleSheetText = styleSheetFile(String(href));
  } catch (e) {
    console.warn("[migo-web-adapter] the style sheet " + href + " could not be loaded:", e);
    node._styleSheetText = null;
    failure = e;
  }
  styleSheetsChanged();
  Promise.resolve().then(() => fireScriptEvent(node, failure ? "error" : "load", failure));
}

// What frames.js does for this module, which it is made on: the window of an <iframe>, what inserting one does, and the root
// elements of the documents that are in one.
export const frameHooks = { contentWindow: () => null, inserted() {}, roots: new WeakSet() };

/// What an inserted node brings into the tree: its scripts run, a <base> sets the base URL, style sheets are read.
///
/// HTML prepares every script element that becomes connected, in tree order: the inserted one and the scripts inside
/// it. One with a file starts loading; one with its code inline runs now, during the insertion; an empty one waits for
/// its code or its src. A node inserted into a connected script that has not started prepares that script: what
/// `script.text = code` after the insertion does. A script parsed from markup by innerHTML is started already, and runs
/// never (html-fragment.js).
function inserted(node) {
  styleSheetsChanged();
  maybeLoadScript(node);
  maybeSetBase(node);
  const visit = (n, depth) => {
    maybeLoadStyleSheet(n);
    if (n && n.tagName === "IFRAME" && n.isConnected) frameHooks.inserted(n);
    if (n !== node) prepareScript(n);
    const shadow = n ? shadowOf(n) : null;
    if (depth < 64 && shadow !== null) for (const child of shadow.childNodes) if (child.nodeType !== 3) visit(child, depth + 1);
    if (depth < 64 && n && n.childNodes) for (const child of n.childNodes) if (child && child.nodeType !== 3) visit(child, depth + 1);
  };
  visit(node, 0);
  prepareScript(node);
  const parent = node && node.parentNode;
  if (parent && parent.tagName === "SCRIPT") prepareScript(parent);
  // A <source> put in a media element that has no source yet (audio.js).
  if (parent && node.tagName === "SOURCE" && typeof parent._sourceInserted === "function") parent._sourceInserted();
  noteConnected(node);
}

// HTML's "prepare the script element" for one this adapter runs: connected and not started, it loads its file, or runs
// its inline code: a classic script's now, a module's in a later step, as a browser has it.
export function prepareScript(node) {
  if (!node || node.tagName !== "SCRIPT" || node._migoLoaded || !node.isConnected) return;
  if (node.src) {
    maybeLoadScript(node);
    return;
  }
  runInlineScript(node);
}

// The page's scripts run in a browser's global scope. The runtime's global object also has the platform's module
// functions, `require` and `define`, for a package's own modules. A browser has neither, and a page tests for them:
// GDevelop's runtime asks `typeof require == "function" ? require("electron") : null` to know whether it runs in
// Electron, and the runtime's require threw on a module that is not in the package, so every GDevelop game with a
// leaderboard or player login stopped there. The entry this adapter runs in may still use them before the page starts
// (a package's `require("./js/main.js")`). They are taken away when the page's first script runs. Only the platform's
// are taken: own, configurable and not enumerable, as the runtime defines them.
let inPageScope = false;
function enterPageScope() {
  if (inPageScope) return;
  inPageScope = true;
  for (const name of ["require", "define"]) {
    const own = Object.getOwnPropertyDescriptor(globalThis, name);
    if (own && own.configurable && !own.enumerable) delete globalThis[name];
  }
}

function maybeLoadScript(node) {
  if (!node || node.tagName !== "SCRIPT" || !node.src || node._migoLoaded) return;
  const kind = scriptKind(node);
  if (kind === null) return;
  node._migoLoaded = true;
  if (kind === "importmap") {
    // HTML takes a map only from the element's text: one with a `src` has its error event and reads nothing.
    setTimeout(() => fireScriptEvent(node, "error"), 0);
    return;
  }
  const ran = holdDocument();
  Promise.resolve().then(() => {
    const src = withinPackage(String(node.src));
    // A script the page made -- `URL.createObjectURL` of its source, or a data: URL -- is read as a Worker's is, and runs
    // under its URL. Galacean's KTX2 loader, given no workers, loads Basis's transcoder so: its script's error event
    // rejected the load with nothing, and the HDR texture never came.
    const made = /^(blob|data):/i.test(src);
    let code;
    let path;
    try {
      if (made && kind === "module" && typeof provideModule !== "function") {
        throw new Error("this runtime does not load a module script from a blob: or data: URL");
      }
      if (made) {
        code = readScript(src);
      } else {
        if (/^(https?:)?\/\//i.test(src)) throw new Error("non-local script blocked");
        path = packageFile(src);
        const fs = typeof migo !== "undefined" && migo.getFileSystemManager && migo.getFileSystemManager();
        if (!fs || typeof fs.readFileSync !== "function") {
          throw new Error("no filesystem manager to read local script");
        }
        code = fs.readFileSync(path, "utf8");
      }
    } catch (e) {
      console.warn("[migo-web-adapter] the script " + src + " could not be loaded:", e);
      fireScriptEvent(node, "error", e);
      ran();
      return;
    }
    enterPageScope();
    if (kind === "module") {
      // A module script (`type="module"`, how a Vite build loads its game): the runtime's module loader evaluates it --
      // its imports, import.meta, top-level await -- relative to the package root, where the entry this adapter runs in
      // is. As HTML has it, `load` fires once the module ran (`runModule`), whether or not it threw, and what it threw is
      // reported.
      // A specifier the bundler cannot read: given `"./" + path` itself, esbuild bundles every file under src/ as the
      // modules that could match, and the import looks there instead of asking the runtime.
      //
      // Named in the page's origin, `https://game/<path>`, as a browser names a page's module by its URL: that is its
      // `import.meta.url`, so an asset a Vite build finds with `new URL("x.wav", import.meta.url)` is
      // `https://game/assets/x.wav`, which fetch, XMLHttpRequest and Image read from the package. Imported by its
      // package path, the module was named by its file's path on the device, a URL nothing here can read: Kuzushi asked
      // for `file:///tmp/migo-player-.../code/assets/ui-select.wav` (the player's /tmp taken for the runtime's own
      // `/tmp/` root) and all 17 of its sounds were 404s. A runtime that reads a page-origin module from the package
      // (migo-engine #1004) names a page's classic scripts there too (`migo.evaluateScript`, #998, a day earlier); on
      // one without them -- v0.9.22 and before -- the package path is the name it can load.
      let specifier = typeof evaluateScript === "function" ? BASE_URI + path : "./" + path;
      if (made) specifier = provideModule(src, code);
      runModule(specifier, ran, () => fireScriptEvent(node, "load"));
      return;
    }
    // While it runs, `document.currentScript` is this element (HTML: the classic script being executed; null for a
    // module and between scripts). Emscripten finds its .wasm beside `document.currentScript.src`: without it,
    // LittleJS's Box2D asked for box2d.wasm.wasm beside the page instead of in dist/, and got a 404.
    const doc = globalThis.document;
    const previous = doc ? doc.currentScript : null;
    if (doc) setMember(doc, "currentScript", node);
    try {
      runClassicScript(code, !made ? "https://game/" + path : /^blob:/i.test(src) ? src : "data:");
    } catch (e) {
      reportException(e);
    } finally {
      if (doc) setMember(doc, "currentScript", previous == null ? null : previous);
    }
    fireScriptEvent(node, "load");
    ran();
  });
}

// Runs a module once the page's elements are there, reports what it throws, and then calls `loaded` and `ran`. A module has
// run when its code and its imports' have, as far as their first top-level `await`, as HTML has it, and not when what they
// await has come: a module may well await `load`, which waits for the module. `import()` answers only once all of it is done,
// so the module is imported by one of the adapter's that first imports another, which says it runs: the loader has every file
// by then and evaluates them in one go. A runtime that takes no modules from the page (v0.9.22 and before) cannot tell; the
// document does not wait for the module there.
const MODULE_RUNS = Symbol.for("migo.webAdapter.moduleRuns");
const beginning = new Map();
let modulesRun = 0;
function runModule(specifier, ran, loaded = () => {}) {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    loaded();
    ran();
  };
  let entry = specifier;
  if (typeof provideModule === "function") {
    if (!(MODULE_RUNS in globalThis)) {
      Object.defineProperty(globalThis, MODULE_RUNS, { value: (id) => { beginning.get(id)?.(); beginning.delete(id); } });
    }
    const id = ++modulesRun;
    // In a task after it: what the module threw is reported first.
    beginning.set(id, () => setTimeout(finish, 0));
    const begins = provideModule(`https://game/#module-begins-${id}`, `globalThis[Symbol.for("migo.webAdapter.moduleRuns")](${id});`);
    entry = provideModule(`https://game/#module-entry-${id}`, `import ${JSON.stringify(begins)};\nimport ${JSON.stringify(specifier)};`);
  } else {
    ran();
  }
  whenParsed(() => import(entry).catch(reportException).then(finish));
}

// A classic script in the global scope. HTML runs each one as a Script, so a top-level let, const or class of one is a
// binding every later script reads -- LittleJS's examples declare their settings as top-level consts in one script and
// read them in the next. The runtime's `Symbol.for("migo.evaluateScript")` compiles it so (migo-engine #998); where
// it has none, an indirect eval still runs it in the global scope (webpack and engine bundles are top-level IIFEs that
// install globals), its own lexical declarations kept to itself.
const evaluateScript = globalThis[Symbol.for("migo.evaluateScript")];
// A module whose source the page holds, which the runtime's loader could not read: given its URL and source, it answers the
// URL whose `import()` evaluates it (migo-engine's `Symbol.for("migo.provideModule")`; undefined on a runtime without it).
const provideModule = globalThis[Symbol.for("migo.provideModule")];
let inlineModules = 0;
/// Run `code` as a classic script of the page, called `name` in what it throws.
export function runClassicScript(code, name) {
  if (typeof evaluateScript === "function") return evaluateScript(code, name);
  return (0, eval)(code);
}

// An inline module script, named by the document's URL, against which its imports resolve. It fires no `load`: HTML has
// that for a script from a file. Construct 3's single-file export (a playable ad) makes one of each of its scripts, its
// runtime with them, and waits for their last line to call it back: nothing of it ever ran, or was said not to.
function runInlineModule(code) {
  if (typeof provideModule !== "function") {
    console.warn("[migo-web-adapter] this runtime does not run a module script with its code inline");
    return;
  }
  const url = provideModule(`${documentBaseURI()}#module-script-${++inlineModules}`, code);
  enterPageScope();
  runModule(url, holdDocument());
}

// A page's import map: what the names its modules import are -- `import "three"`, as a page without a bundler has its
// libraries -- by the runtime's loader, which resolves them (migo-engine's `Symbol.for("migo.addImportMap")`; undefined on
// a runtime without it). The map's own addresses are the document's. What is no map is reported and changes nothing.
const addImportMap = globalThis[Symbol.for("migo.addImportMap")];
function registerImportMap(text) {
  if (typeof addImportMap !== "function") {
    console.warn("[migo-web-adapter] this runtime does not take an import map");
    return;
  }
  try {
    addImportMap(text, documentBaseURI());
  } catch (e) {
    reportException(e);
  }
}

/// An inline script. A classic one runs now in the global scope with `document.currentScript` the element, as the parser
/// runs one it has built: what `document.write` brings into the page (document-write.js), and what a page inserts. What it
/// throws is reported. A script runs once: it is started from then on.
export function runInlineScript(node) {
  if (node._migoLoaded) return;
  const code = String(node.textContent ?? "");
  const kind = code === "" ? null : scriptKind(node);
  if (kind === null) return;
  node._migoLoaded = true;
  if (kind === "module") {
    runInlineModule(code);
    return;
  }
  if (kind === "importmap") {
    registerImportMap(code);
    return;
  }
  enterPageScope();
  const doc = globalThis.document;
  const previous = doc ? doc.currentScript : null;
  if (doc) setMember(doc, "currentScript", node);
  try {
    runClassicScript(code, "https://game/inline-script.js");
  } catch (e) {
    reportException(e);
  } finally {
    if (doc) setMember(doc, "currentScript", previous == null ? null : previous);
  }
}

// What a <script> is, as HTML's "prepare the script element" decides it: a classic script, a module, an import map, or a
// data block that is never run (a shader, JSON, a template -- read by id with `.text`). The type is its `type` attribute; with none, its
// `language` one as "text/" + the value (the Khronos suite's `<script language="x-shader/x-vertex">` is text/x-shader/x-vertex,
// not JavaScript); with neither, or an empty one, JavaScript. A JavaScript MIME type is matched by its essence -- parameters
// (`;charset=utf-8`) and case do not count -- from the list the standard gives. The attribute is read, not the `type`
// property: the property reflects it. A classic script with a `nomodule` attribute is the page's copy for browsers without
// modules, and one that has them (this adapter runs them) never runs it.
const JAVASCRIPT_ESSENCES = new Set([
  "application/ecmascript", "application/javascript", "application/x-ecmascript", "application/x-javascript",
  "text/ecmascript", "text/javascript", "text/javascript1.0", "text/javascript1.1", "text/javascript1.2",
  "text/javascript1.3", "text/javascript1.4", "text/javascript1.5", "text/jscript", "text/livescript",
  "text/x-ecmascript", "text/x-javascript",
]);
export function scriptKind(node) {
  const attribute = (name) => (node && typeof node.getAttribute === "function" ? attributeValue(node, name) : null);
  const type = attribute("type");
  const language = attribute("language");
  let source;
  if (type !== null) source = String(type).trim() === "" ? "text/javascript" : String(type).trim();
  else if (language !== null) source = String(language).trim() === "" ? "text/javascript" : "text/" + String(language).trim();
  else source = "text/javascript";
  const word = source.toLowerCase();
  if (word === "module" || word === "importmap") return word;
  const essence = source.split(";")[0].trim().toLowerCase();
  return JAVASCRIPT_ESSENCES.has(essence) && attribute("nomodule") === null ? "classic" : null;
}

// The element's `load` or `error` event: its handler and its listeners hear it, in the order they were added (an `on<type>`
// handler is one of the listeners, element-event-handlers.js); whatever one throws is reported, and the rest still run.
function fireScriptEvent(node, type, error) {
  if (!node.dispatchEvent) return;
  const event = new Event(type);
  if (error !== undefined && error !== null) event.error = error;
  node.dispatchEvent(event);
}

// What `node` answers for `name` by a member of its own or of its kind's, under Node.prototype's: how the runtime's canvas and
// image, and the page's document, which are not made by Node's constructor, have what a Node keeps.
function ofItsKind(node, name) {
  for (let o = node; o && o !== Node.prototype; o = Object.getPrototypeOf(o)) {
    const member = Object.getOwnPropertyDescriptor(o, name);
    if (member) return member.get ? member.get.call(node) : member.value;
  }
  return undefined;
}

// `nodeType`, `nodeName`, `childNodes` and `parentNode` are accessors of the interface (DOM 4.4), not properties of the node:
// DOMPurify takes them from Node.prototype and asks each node through them, so that a <form> whose <input name="childNodes">
// hides its own is still read right, and takes for tampered with -- and removes -- every node they do not answer for.
export class Node extends EventTarget {
  #childNodes = [];
  #parentNode = null;

  constructor() {
    super();
    noteClass(new.target);
  }

  get nodeType() { return ofItsKind(this, "nodeType"); }
  get nodeName() { return ofItsKind(this, "nodeName"); }
  // Null but for what holds text, which has its own (character-data.js).
  get nodeValue() { return ofItsKind(this, "nodeValue") ?? null; }
  set nodeValue(_) {}
  get childNodes() { return #childNodes in this ? this.#childNodes : ofItsKind(this, "childNodes") || []; }
  get parentNode() { return #parentNode in this ? this.#parentNode : ofItsKind(this, "parentNode"); }
  // The adapter's: what puts a node in a tree says so here.
  set parentNode(node) {
    if (#parentNode in this) this.#parentNode = node;
    else Object.defineProperty(this, "parentNode", { value: node, writable: true, configurable: true });
  }

  // The document an element was made by: the page's, unless a DOMParser's document took it (dom-parser.js sets it).
  // Konva builds its stage's content with `container.ownerDocument.createElement('div')`, and threw on a null. A document
  // has none: jQuery to 1.6 walks an event's way up by `cur.parentNode || cur.ownerDocument`, and a document that owned
  // itself kept it there for good, from the `ready` it triggers as the page starts (Construct 2's games).
  get ownerDocument() {
    if (this.nodeType === 9) return null;
    return this._ownerDocument !== undefined ? this._ownerDocument : (globalThis.document || null);
  }

  set ownerDocument(document) {
    this._ownerDocument = document;
  }

  // The parent, when it is an element (Defold's loader removes its progress bar through it).
  get parentElement() {
    const parent = this.parentNode;
    return parent && parent.nodeType === 1 ? parent : null;
  }

  // Whether the node is in the document (DOM 4.4): it, or an ancestor, is the document's root element, its head or its body.
  // Chart.js asks it of its canvas's parent -- `container.isConnected` -- before it will size and draw a responsive chart, and
  // a `<div>` had none: the chart was never attached, kept a size of 0 x 0, and drew nothing.
  get isConnected() {
    const doc = globalThis.document;
    if (!doc) return false;
    for (let node = this; node; node = parentThroughShadow(node)) {
      if (node === doc || node === doc.documentElement || node === doc.body || node === doc.head || frameHooks.roots.has(node)) return true;
    }
    return false;
  }

  // The node an event goes to after this one (DOM "get the parent"): the parent, and for the page's <html>, whose place under
  // the document the adapter keeps beside the tree, the document.
  _eventParent() {
    const parent = this.parentNode;
    if (parent) return parent;
    const doc = globalThis.document;
    return doc && this === doc.documentElement ? doc : null;
  }

  // The root of the tree this node is in: the document when it is attached under it, else the topmost ancestor
  // (the node itself when it has none). three.js's OrbitControls asks it to find where to listen for pointer-up. In a shadow
  // tree that is its ShadowRoot, and with `{ composed: true }` the root of the tree its outermost host is in.
  getRootNode(options) { return rootOfTree(this, options); }

  appendChild(node) {
    if (!node) return null;
    // A DocumentFragment is not itself inserted: its children are, in order, and it is left empty.
    if (node.nodeType === 11) {
      for (const child of node.childNodes.slice()) appendTo.call(this, child);
      return node;
    }
    if (node.parentNode) takeOut(node);
    const previous = this.childNodes.length ? this.childNodes[this.childNodes.length - 1] : null;
    this.childNodes.push(node);
    node.parentNode = this;
    noteChildList(this, [node], [], previous, null);
    inserted(node);
    return node;
  }

  removeChild(node) {
    leaveFocus(node);
    const i = this.childNodes.indexOf(node);
    if (i !== -1) {
      const wasConnected = anyDefined() && this.isConnected;
      const previous = i > 0 ? this.childNodes[i - 1] : null;
      const next = i + 1 < this.childNodes.length ? this.childNodes[i + 1] : null;
      this.childNodes.splice(i, 1);
      node.parentNode = null;
      noteChildList(this, [], [node], previous, next);
      styleSheetsChanged();
      if (wasConnected) noteDisconnected(node);
    }
    return node;
  }

  insertBefore(newNode, refNode) {
    if (!refNode) return appendTo.call(this, newNode);
    const i = this.childNodes.indexOf(refNode);
    if (i === -1) return appendTo.call(this, newNode);
    if (newNode && newNode.nodeType === 11) {
      for (const child of newNode.childNodes.slice()) insertInto.call(this, child, refNode);
      return newNode;
    }
    if (newNode.parentNode) takeOut(newNode);
    const at = this.childNodes.indexOf(refNode);
    this.childNodes.splice(at, 0, newNode);
    newNode.parentNode = this;
    noteChildList(this, [newNode], [], at > 0 ? this.childNodes[at - 1] : null, refNode);
    inserted(newNode);
    return newNode;
  }

  // Node.replaceChild (DOM 4.4): `node` where `child` was, `child` returned out of the tree. When `node` is the
  // sibling after `child` it goes where `child` was, not before itself.
  replaceChild(node, child) {
    if (!child || child.parentNode !== this) {
      throw new DOMException("Failed to execute 'replaceChild' on 'Node': The node to be replaced is not a child of this node.", "NotFoundError");
    }
    replaceIn(this, child, node);
    return child;
  }

  // Node.cloneNode (DOM 4.4, "clone a node"): a copy that is in no tree -- an element as its kind with its attributes, a
  // fragment empty -- after which the node's kind runs its cloning steps (`_cloningSteps`: a <template> copies its
  // contents, a text control its value, a script whether it already ran), and with `deep` every descendant is copied
  // into it the same way. It returned null, and `template.content.cloneNode(true)` -- how markup kept in a <template>
  // is stamped out -- threw on the null. The copy's children are placed, not inserted: a copy is connected to nothing,
  // so none of its scripts runs and no style sheet of it is read until it is put in the document.
  cloneNode(deep = false) {
    const children = Boolean(deep);
    cloning++;
    let copy;
    try {
      copy = copyOf(this);
      if (this._ownerDocument !== undefined) copy.ownerDocument = this._ownerDocument;
      if (typeof this._cloningSteps === "function") this._cloningSteps(copy, children);
      const shadow = shadowOf(this);
      if (shadow !== null && shadow.clonable) for (const root = copy.attachShadow(shadow), of = shadow.childNodes; root.childNodes.length < of.length;) placeClone(root, of[root.childNodes.length]);
      if (children) for (const child of this.childNodes) placeClone(copy, child);
    } finally {
      cloning--;
    }
    // The custom elements among it, once it is whole.
    if (cloning === 0 && !isInert(this)) upgradeTree(copy);
    return copy;
  }

  // Node.textContent (DOM 4.4): an element's or a fragment's is the data of every Text node under it, in tree order;
  // setting it replaces all its children with one Text node holding the string, or with none for the empty string (null
  // and undefined are the empty string: the attribute is a `DOMString?`). A document's is null, and setting it does
  // nothing. An element had no textContent of its own: what a page wrote was a property nothing read, and what it read
  // from markup was undefined -- an <option>'s label, a <div> holding a score.
  get textContent() {
    const type = this.nodeType;
    if (type === 9 || type === 10) return null;
    return descendantText(this);
  }

  set textContent(value) {
    const type = this.nodeType;
    if (type === 9 || type === 10) return;
    const text = value === null || value === undefined ? "" : String(value);
    let node = null;
    if (text !== "") {
      node = globalThis.document.createTextNode(text);
      if (this._ownerDocument !== undefined) node.ownerDocument = this._ownerDocument;
    }
    replaceAll(this, node);
  }

  // ChildNode.remove(): out of its parent, if it has one. PixiJS v8 removes the elements it created this way (a
  // detached element is a no-op, as in a browser), and a game whose frame callback called it threw on every frame.
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }

  // Lookups in this node's own subtree (query.js).
  getElementsByTagName(name) { return byTagName(this, name); }
  getElementsByClassName(names) { return byClassName(this, names); }
  getElementById(id) { return byId(this, id); }
  querySelector(selector) { return queryFirst(this, selector); }
  querySelectorAll(selector) { return queryAllStatic(this, selector); }
  matches(selector) { return matches(this, selector); }
  closest(selector) { return closest(this, selector); }

  // `node.contains(other)` — engines (e.g. PixiJS CanvasSource) call
  // `document.body.contains(canvas)` to decide if a canvas is live in the DOM.
  contains(node) {
    if (node == null) return false;
    if (node === this) return true;
    for (const c of this.childNodes) {
      if (c === node || (typeof c.contains === "function" && c.contains(node))) return true;
    }
    return false;
  }
}

installNodeMembers(Node);

// Walking the tree (DOM 4.4, and ParentNode / NonDocumentTypeChildNode's element-only ones): an element had none of them
// -- only a DocumentFragment had firstChild -- so `div.firstChild` after `div.innerHTML = markup`, how a page turns
// markup into an element, was undefined. A node's `children` here are all its child nodes, text included; the
// element-only members skip what is not an element. The runtime's canvas, which is not a Node, gets them too (canvas.js).
const isElementNode = (node) => !!node && node.nodeType === 1;
const siblingsOf = (node) => {
  const parent = node.parentNode;
  return parent && Array.isArray(parent.childNodes) ? parent.childNodes : null;
};
// "Clone a node" up to its kind's cloning steps: a fragment is a new empty one; an element is one of its kind, with its
// tag (an SVG element keeps its case), carrying a copy of each of its attributes -- the class and id a page set as
// properties among them, as attributeNames lists them -- and its inline style, which in a browser is its style attribute
// and here may have been written through `style` alone. A document is the page's, and has no copy.
// Node's methods as this module calls them in the middle of something: what they move is told of it when that is done
// (custom-elements.js), and one a page put in the place of another is not called, as a browser's own code calls none.
const removeFrom = Node.prototype.removeChild;
const appendTo = Node.prototype.appendChild;
const insertInto = Node.prototype.insertBefore;
function takeOut(node) {
  const parent = node.parentNode;
  if (parent instanceof Node) removeFrom.call(parent, node);
  else parent.removeChild(node);
}

let cloning = 0; // how deep in cloneNode
function copyOf(node) {
  const type = node.nodeType;
  if (type === 11 && !(node instanceof ShadowRoot)) return new DocumentFragment();
  if (type === 11) throw new DOMException("Failed to execute 'cloneNode' on 'Node': ShadowRoot nodes are not clonable.", "NotSupportedError");
  if (type !== 1) {
    throw new DOMException("Failed to execute 'cloneNode' on 'Node': a document other than the page's is not supported here.", "NotSupportedError");
  }
  const copy = isCustom(node) ? new HTMLElement(node.tagName) : new (classOf(node))(node.tagName);
  for (const name of attributeNames(node)) setAttributeValue(copy, name, attributeValue(node, name));
  copyAttributeNamespaces(node, copy);
  if (node.style && copy.style && node.style.cssText !== copy.style.cssText) copy.style.cssText = node.style.cssText;
  return copy;
}

// A copy of `child` (with its descendants) made the last child of `parent`, itself a copy being built: placed, with no
// insertion steps -- nothing it holds is connected -- and no mutation record, which nothing could be observing yet.
// Every kind of child has a cloneNode of its own: the runtime's canvases and images (canvas.js, image.js), text.
function placeClone(parent, child) {
  const copy = child.cloneNode(true);
  parent.childNodes.push(copy);
  copy.parentNode = parent;
}

// The data of the Text nodes under `node`, in tree order (DOM's descendant text content); comments say nothing.
function descendantText(node) {
  let text = "";
  for (const child of node.childNodes || []) {
    if (!child) continue;
    if (child.nodeType === 3) text += child.data;
    else if (child.nodeType === 1 || child.nodeType === 11) text += descendantText(child);
  }
  return text;
}

// What is about to go out of the document gives up the focus first, with `blur` and `focusout` while it is still there, as
// Chromium has it. A text field a page took away kept the keyboard and every key typed after it.
function leaveFocus(node) {
  if (holdsFocus(node)) moveFocus(null);
}

// DOM's "replace all" with `node` (or nothing) within `parent`: every child out, `node` in, as one childList record.
function replaceAll(parent, node) {
  for (const child of parent.childNodes.slice()) leaveFocus(child);
  const removed = parent.childNodes.splice(0);
  for (const child of removed) child.parentNode = null;
  if (node) {
    parent.childNodes.push(node);
    node.parentNode = parent;
  }
  if (removed.length > 0 || node) noteChildList(parent, node ? [node] : [], removed, null, null);
  styleSheetsChanged();
  if (node) inserted(node);
}

// An element's selector methods, for the runtime's canvas and image, which are host objects rather than this module's
// nodes: a page's delegated listener asks the target of every event `ev.target.closest("button")`, and with the canvas the
// target of every touch it threw "closest is not a function".
export const selectorMembers = {
  getElementsByTagName(name) { return byTagName(this, name); },
  getElementsByClassName(names) { return byClassName(this, names); },
  querySelector(selector) { return queryFirst(this, selector); },
  querySelectorAll(selector) { return queryAllStatic(this, selector); },
  matches(selector) { return matches(this, selector); },
  closest(selector) { return closest(this, selector); },
};

export const treeAccessors = {
  firstChild: { get() { return (this.childNodes && this.childNodes[0]) || null; } },
  lastChild: { get() { const c = this.childNodes || []; return c[c.length - 1] || null; } },
  nextSibling: { get() { const s = siblingsOf(this); const i = s ? s.indexOf(this) : -1; return i === -1 ? null : s[i + 1] || null; } },
  previousSibling: { get() { const s = siblingsOf(this); const i = s ? s.indexOf(this) : -1; return i <= 0 ? null : s[i - 1]; } },
  firstElementChild: { get() { return (this.childNodes || []).find(isElementNode) || null; } },
  lastElementChild: { get() { return (this.childNodes || []).findLast(isElementNode) || null; } },
  childElementCount: { get() { return (this.childNodes || []).filter(isElementNode).length; } },
  nextElementSibling: {
    get() { const s = siblingsOf(this); const i = s ? s.indexOf(this) : -1; return i === -1 ? null : s.slice(i + 1).find(isElementNode) || null; },
  },
  previousElementSibling: {
    get() { const s = siblingsOf(this); const i = s ? s.indexOf(this) : -1; return i <= 0 ? null : s.slice(0, i).findLast(isElementNode) || null; },
  },
  hasChildNodes: { value() { return !!this.childNodes && this.childNodes.length > 0; }, writable: true },
};
for (const [name, descriptor] of Object.entries(treeAccessors)) {
  Object.defineProperty(Node.prototype, name, { configurable: true, ...descriptor });
}

// Element.insertAdjacentHTML, insertAdjacentElement and insertAdjacentText (DOM Parsing and Serialization 2.4, DOM 4.9),
// for the adapter's elements and the host's canvases alike. Defold's loader puts its progress bar after the canvas with
// `canvas.insertAdjacentHTML("afterend", ...)`; without it the start-up script threw and the engine was never fetched.
const ADJACENT_POSITIONS = ["beforebegin", "afterbegin", "beforeend", "afterend"];

function adjacentPosition(method, where) {
  const position = String(where).toLowerCase();
  if (!ADJACENT_POSITIONS.includes(position)) {
    throw new DOMException(`Failed to execute '${method}' on 'Element': The value provided ('${where}') is not one of ` +
      "'beforeBegin', 'afterBegin', 'beforeEnd', or 'afterEnd'.", "SyntaxError");
  }
  return position;
}

// A node that can hold children: the adapter's own, or a host canvas given the list a <canvas> has for its fallback content.
function withChildren(node) {
  if (!Array.isArray(node.childNodes)) {
    Object.defineProperty(node, "childNodes", { value: [], configurable: true, writable: true });
  }
  return node;
}

// Markup parsed into a <template> goes into its contents, not under the element (HTML's "appropriate place for inserting
// a node"): the parser's insertion, never a script's appendChild, which appends to the element as in a browser.
const appendChildTo = (parent, child) =>
  appendTo.call(withChildren(parent instanceof HTMLTemplateElement ? parent.content : parent), child);

// Where `position` puts nodes relative to `target`: the parent they go into and the node they go before (null: the end).
// Null when the position is outside the target and it has no parent to hold them.
function adjacentSlot(target, position) {
  if (position === "afterbegin") return { parent: withChildren(target), before: withChildren(target).childNodes[0] || null };
  if (position === "beforeend") return { parent: withChildren(target), before: null };
  const parent = target.parentNode;
  if (!parent || parent.nodeType === 9) return null;
  const siblings = withChildren(parent).childNodes;
  if (position === "beforebegin") return { parent, before: target };
  return { parent, before: siblings[siblings.indexOf(target) + 1] || null };
}

// Node's own methods, called on the parent: a host canvas has neither of its own.
const insertInSlot = (slot, node) => (slot.before
  ? insertInto.call(slot.parent, node, slot.before)
  : appendTo.call(slot.parent, node));

// ParentNode's and ChildNode's methods (DOM 4.2.6, 4.2.8): prepend, append and replaceChildren on a node that holds
// others; before, after and replaceWith on one that has a parent. Each takes nodes and strings -- a string is a Text
// node of it -- and more than one go in as one DocumentFragment, in order. LittleJS's particle editor builds its panels
// with them (`label.prepend(checkbox, ' ')`, `row.after(picker, buttons)`), and stopped at the first.
function convertNodes(nodes) {
  const made = nodes.map((node) => (node !== null && typeof node === "object" && typeof node.nodeType === "number"
    ? node
    : globalThis.document.createTextNode(String(node))));
  if (made.length === 1) return made[0];
  const fragment = new DocumentFragment();
  for (const node of made) Node.prototype.appendChild.call(fragment, node);
  return fragment;
}

// DOM's "replace": `node` (a fragment's children, in order) where `child` is in `parent`, and `child` out of it.
function replaceIn(parent, child, node) {
  if (node === child) return;
  const siblings = withChildren(parent).childNodes;
  // Out of where it was first, as Chromium takes it.
  if (node.nodeType !== 11 && node.parentNode) takeOut(node);
  const reference = siblings[siblings.indexOf(child) + 1] || null;
  removeFrom.call(parent, child);
  insertInSlot({ parent, before: reference }, node);
}

// The first sibling of `child`, going `step` (-1 earlier, 1 later) from it, that is not one of `nodes`: what a method
// inserting `nodes` beside `child` is placed against, since `nodes` are moved out of the way first.
function viableSibling(child, nodes, step) {
  const siblings = withChildren(child.parentNode).childNodes;
  for (let i = siblings.indexOf(child) + step; i >= 0 && i < siblings.length; i += step) {
    if (!nodes.includes(siblings[i])) return siblings[i];
  }
  return null;
}

// `children` (DOM 4.2.6, ParentNode): the element children, as a live HTMLCollection, the same object each time. A node's
// own list is `childNodes`, which holds the text and comments as well.
export const parentNodeAccessors = {
  children: {
    get() {
      if (!Object.prototype.hasOwnProperty.call(this, "_elementChildren")) {
        const node = this;
        Object.defineProperty(this, "_elementChildren", {
          value: htmlCollection(() => (Array.isArray(node.childNodes) ? node.childNodes.filter(isElementNode) : [])),
          configurable: true,
        });
      }
      return this._elementChildren;
    },
  },
};
export const parentNodeMembers = {
  prepend(...nodes) {
    const node = convertNodes(nodes);
    insertInSlot({ parent: withChildren(this), before: withChildren(this).childNodes[0] || null }, node);
  },
  append(...nodes) {
    insertInSlot({ parent: withChildren(this), before: null }, convertNodes(nodes));
  },
  replaceChildren(...nodes) {
    const node = convertNodes(nodes);
    for (const child of withChildren(this).childNodes.slice()) removeFrom.call(this, child);
    insertInSlot({ parent: this, before: null }, node);
  },
};

export const childNodeMembers = {
  before(...nodes) {
    const parent = this.parentNode;
    if (!parent) return;
    const previous = viableSibling(this, nodes, -1);
    const node = convertNodes(nodes);
    const siblings = withChildren(parent).childNodes;
    insertInSlot({ parent, before: (previous ? siblings[siblings.indexOf(previous) + 1] : siblings[0]) || null }, node);
  },
  after(...nodes) {
    const parent = this.parentNode;
    if (!parent) return;
    const next = viableSibling(this, nodes, 1);
    insertInSlot({ parent, before: next }, convertNodes(nodes));
  },
  replaceWith(...nodes) {
    const parent = this.parentNode;
    if (!parent) return;
    const next = viableSibling(this, nodes, 1);
    const node = convertNodes(nodes);
    if (this.parentNode === parent) replaceIn(parent, this, node);
    else insertInSlot({ parent, before: next }, node);
  },
  // Out of its parent, if it has one. The runtime's canvas, which is not a Node, has it from here: a page that took its
  // canvas out of the document with `canvas.remove()` threw.
  remove() {
    if (this.parentNode) takeOut(this);
  },
};

export const insertAdjacentMembers = {
  insertAdjacentHTML(position, text) {
    const where = adjacentPosition("insertAdjacentHTML", position);
    const slot = adjacentSlot(this, where);
    if (!slot) {
      throw new DOMException("Failed to execute 'insertAdjacentHTML' on 'Element': The element has no parent.", "NoModificationAllowedError");
    }
    for (const node of parseHtmlFragment(String(text), globalThis.document, appendChildTo, slot.parent)) insertInSlot(slot, node);
    upgradeTree(slot.parent);
  },
  insertAdjacentElement(position, element) {
    const where = adjacentPosition("insertAdjacentElement", position);
    if (!element || typeof element !== "object" || element.nodeType !== 1) {
      throw new TypeError("Failed to execute 'insertAdjacentElement' on 'Element': parameter 2 is not of type 'Element'.");
    }
    const slot = adjacentSlot(this, where);
    if (!slot) return null;
    insertInSlot(slot, element);
    return element;
  },
  insertAdjacentText(position, data) {
    const where = adjacentPosition("insertAdjacentText", position);
    const slot = adjacentSlot(this, where);
    if (slot) insertInSlot(slot, globalThis.document.createTextNode(String(data)));
  },
};

// `tabIndex` (HTML 6.6.3): the `tabindex` attribute by the rules for parsing integers -- ASCII whitespace, a sign,
// digits, and whatever follows them ignored (`3px` is 3) -- when that parses to a long, else the element's default: 0
// for the kinds a browser focuses by default, -1 for any other. Set, it writes the attribute, the value converted as
// WebIDL converts a long (2.7 is 2, NaN is 0, 2 ** 32 + 3 is 3; a BigInt or a Symbol is a TypeError). Values as
// Chromium 153 reads them; Babylon.js gives its canvas `canvasTabIndex` unless the canvas has one, and Godot, Kaplay,
// PixiJS 8 and Phaser set theirs.
const FOCUSED_BY_DEFAULT = new Set(["A", "AREA", "BUTTON", "FRAME", "IFRAME", "INPUT", "OBJECT", "SELECT", "TEXTAREA"]);

/// The `tabindex` attribute's value as an integer, or null when it has none or it does not parse to a long.
export function tabindexValue(element) {
  const text = typeof element.getAttribute === "function" ? attributeValue(element, "tabindex") : null;
  if (text === null || text === undefined) return null;
  const match = /^[\t\n\f\r ]*([+-]?\d+)/.exec(String(text));
  if (!match) return null;
  const value = Number(match[1]);
  return value >= -2147483648 && value <= 2147483647 ? value + 0 : null; // + 0: `-0` reads 0
}

/// `element.tabIndex`.
export function tabIndexOf(element) {
  const value = tabindexValue(element);
  if (value !== null) return value;
  const tag = String(element.tagName || "").toUpperCase();
  if (FOCUSED_BY_DEFAULT.has(tag)) return 0;
  // A <summary> that is its <details>'s summary: the first <summary> child of one.
  const parent = element.parentNode;
  if (tag === "SUMMARY" && parent && String(parent.tagName || "").toUpperCase() === "DETAILS") {
    const first = (parent.childNodes || []).find((child) => String(child.tagName || "").toUpperCase() === "SUMMARY");
    if (first === element) return 0;
  }
  return -1;
}

/// `element.tabIndex = value`.
export function setTabIndex(element, value) {
  setAttributeValue(element, "tabindex", String(+value | 0));
}

// Where an element keeps its CSSStyleDeclaration, behind the `style` accessor.
const STYLE = Symbol("style");

export class Element extends Node {
  constructor() {
    super();
    Object.defineProperty(this, STYLE, { value: new CSSStyleDeclaration() });
    ownStyle(this, this[STYLE]);
    this.classList = new ClassList(this);
    this.id = "";
    this.scrollLeft = 0;
    this.scrollTop = 0;
  }

  // The name an element is known by (DOM 4.9): its tag in lower case, an HTML element's in the HTML namespace.
  get nodeName() { return this.tagName; }
  get namespaceURI() { return "http://www.w3.org/1999/xhtml"; }
  get prefix() { return null; }
  get localName() { return this.tagName.toLowerCase(); }

  // Its attributes as Attr nodes (attributes.js).
  get attributes() { return this._attributeMap || (this._attributeMap = new NamedNodeMap(this)); }

  // ELEMENT_NODE, as Node.prototype.nodeType answers for an element (a host canvas carries the same, canvas.js).
  get nodeType() { return 1; }

  // `[PutForwards=cssText] readonly attribute CSSStyleDeclaration style` (CSSOM 6.7.1): assigning a string to it sets its
  // declarations. Kontra hides the elements it keeps for screen readers with `element.style = "position:absolute;..."`,
  // which replaced the declaration with the string while style was a plain property.
  get style() { return this[STYLE]; }
  set style(value) { this[STYLE].cssText = value === null ? "" : String(value); }

  // Its data-* attributes (dataset.js).
  get dataset() { return this._dataset || (this._dataset = datasetOf(this)); }

  get tabIndex() { return tabIndexOf(this); }
  set tabIndex(value) { setTabIndex(this, value); }

  // The Fullscreen API's side of an element (fullscreen.js).
  requestFullscreen() { return requestFullscreen.call(this); }

  // `part` (CSS Shadow Parts): the names a style sheet outside the element's shadow tree selects it by.
  get part() { return this._part || (this._part = new DOMTokenList(this, "part")); }
  set part(value) { this.part.value = value; }

  // The slot it is shown in, when the shadow tree of its parent is open.
  get assignedSlot() { return openSlotOf(this); }

  // Its shadow tree (DOM 4.8, shadow-tree.js): `attachShadow({ mode })` gives an element one, which it is shown as from then
  // on -- its own children only where the tree has a <slot> for them -- and `shadowRoot` is it, unless it was made closed.
  // The elements that may have one are those of a custom name and a list of HTML's.
  get shadowRoot() {
    const root = shadowOf(this);
    return root !== null && root.mode === "open" ? root : null;
  }

  attachShadow(init) {
    const refuse = (message, name) => { throw new DOMException(`Failed to execute 'attachShadow' on 'Element': ${message}`, name); };
    if (init === null || typeof init !== "object" || init.mode === undefined) {
      throw new TypeError("Failed to execute 'attachShadow' on 'Element': Failed to read the 'mode' property from 'ShadowRootInit': Required member is undefined.");
    }
    if (init.mode !== "open" && init.mode !== "closed") {
      throw new TypeError(`Failed to execute 'attachShadow' on 'Element': Failed to read the 'mode' property from 'ShadowRootInit': The provided value '${init.mode}' is not a valid enum value of type ShadowRootMode.`);
    }
    const name = this.localName;
    if (this.namespaceURI !== "http://www.w3.org/1999/xhtml" || !(SHADOW_HOSTS.has(name) || name.includes("-"))) {
      refuse("This element does not support attachShadow", "NotSupportedError");
    }
    if (shadowOf(this) !== null) refuse("Shadow root cannot be created on a host which already hosts a shadow tree.", "NotSupportedError");
    makingShadow = { host: this, init };
    try {
      const root = new ShadowRoot();
      registerShadow(this, root);
      styleSheetsChanged();
      return root;
    } finally {
      makingShadow = null;
    }
  }
}

const SHADOW_HOSTS = new Set(["article", "aside", "blockquote", "body", "div", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header",
  "main", "nav", "p", "section", "span"]);
let makingShadow = null;

/// `assignedSlot` of an element or a text: null too when the tree it is in is closed.
export function openSlotOf(node) {
  const slot = slotOf(node);
  return slot !== null && rootOf(slot).mode === "open" ? slot : null;
}

onSlotChange((slot) => slot.dispatchEvent(new Event("slotchange", { bubbles: true })));

// DocumentFragment (DOM 4.7): a node with no parent that holds others until it is inserted, when its children are moved
// into place and it is left empty. `document.createDocumentFragment()` makes one; jQuery builds markup in one, and
// Modernizr 1.5's HTML5 shiv asked for one before anything else and threw when the document had no such method.
export class DocumentFragment extends Node {
  get nodeType() { return 11; }
  get nodeName() { return "#document-fragment"; }
}

// ShadowRoot (DOM 4.8): the root of an element's shadow tree, made by attachShadow alone. A script asks of a node's root
// whether it is one, too: Cesium's widget reads `element.getRootNode() instanceof ShadowRoot` while it is built.
export class ShadowRoot extends DocumentFragment {
  #host;
  #init;

  constructor() {
    if (makingShadow === null) throw new TypeError("Illegal constructor");
    super();
    const { host, init } = makingShadow;
    makingShadow = null;
    this.#host = host;
    this.#init = {
      mode: init.mode, delegatesFocus: !!init.delegatesFocus, slotAssignment: init.slotAssignment === "manual" ? "manual" : "named",
      clonable: !!init.clonable, serializable: !!init.serializable,
    };
  }

  get host() { return this.#host; }
  get mode() { return this.#init.mode; }
  get delegatesFocus() { return this.#init.delegatesFocus; }
  get slotAssignment() { return this.#init.slotAssignment; }
  get clonable() { return this.#init.clonable; }
  get serializable() { return this.#init.serializable; }

  // The focused element as this tree sees it: null when the focus is not in it.
  get activeElement() {
    const focused = retarget(focusedElement(), this);
    return focused && rootOf(focused) === this ? focused : null;
  }
  get fullscreenElement() { return null; }
  get pointerLockElement() { return null; }

  get styleSheets() { return this._styleSheets || (this._styleSheets = new StyleSheetList(() => sheetsOfShadow(this))); }
  get adoptedStyleSheets() { return adoptedOf(this).get(); }
  set adoptedStyleSheets(value) { adoptedOf(this).set(value); }

  get innerHTML() { return serializeChildren(this); }
  set innerHTML(markup) {
    for (const child of this.childNodes.slice()) takeOut(child);
    const html = markup === null || markup === undefined ? "" : String(markup);
    if (html) for (const node of parseHtmlFragment(html, globalThis.document, appendChildTo, this.#host)) appendTo.call(this, node);
    upgradeTree(this);
  }

  // DOM's "get the parent" is the dispatch's to answer (event-target.js): it depends on the event.
  _eventParent() { return null; }
}

// Whether `element`'s kind reads attribute `name` itself, through an accessor of its own that reflects it -- an
// <input>'s `type`, `value`, `disabled` (text-control.js lists them with `reflects`): then setAttribute writes
// no property of that name. Written, `value` would have become the input's current value, which the attribute is not:
// the attribute is its default value. Nor is a property written that has a getter and no setter (a <textarea>'s
// `type`): in a class's strict code the write threw, and GDevelop sets every text input's `type` attribute. Other
// accessors still hear setAttribute, as an image's `src` starts its load.
const reflectedByAccessor = (element, name) => {
  if (reflectsAttribute(element, name)) return true;
  for (let proto = Object.getPrototypeOf(element); proto; proto = Object.getPrototypeOf(proto)) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, name);
    if (descriptor) return typeof descriptor.get === "function" && typeof descriptor.set !== "function";
  }
  return false;
};

// The list getClientRects answers, a DOMRectList: the element's bounding box when it generates one.
export function clientRects(element) {
  return domRectList(generatesBox(element) ? [element.getBoundingClientRect()] : []);
}

// Whether an element generates a box: it is in the page's document and neither it nor an ancestor is `display: none`, as the
// `hidden` attribute makes one whose style says no other `display` (cascadedValue).
export function generatesBox(element) {
  if (!element.isConnected) return false;
  if (!isSlotted(element)) return false;
  for (let node = element; node && node.nodeType === 1; node = flatParent(node)) {
    if (String(cascadedValue(node, "display")).trim().toLowerCase() === "none") return false;
  }
  return true;
}

// One 2D context for measuring the text of a box that is its text, made when first needed: the advance of `text` in
// `font`, and the font's ascent and descent. The runtime's own canvas, not the document's: `createElement` hands the
// screen to the first canvas made.
let measuring = null;
function measureText(font, letterSpacing, text) {
  if (measuring === null) {
    const canvas = theScreen() !== null && typeof migo !== "undefined" ? migo.createCanvas() : null;
    measuring = (canvas && typeof canvas.getContext === "function" && canvas.getContext("2d")) || false;
  }
  if (!measuring || typeof measuring.measureText !== "function") return null;
  measuring.font = font;
  measuring.letterSpacing = `${letterSpacing}px`;
  const metrics = measuring.measureText(text);
  return { width: metrics.width || 0, height: (metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent) || 0 };
}

const NO_BOX = Object.freeze({ left: 0, top: 0, width: 0, height: 0, ownWidth: 0, ownHeight: 0, clientWidth: 0, clientHeight: 0 });

function boxOf(element) {
  // One that is not displayed has no box: `offsetWidth` of 0 is how a page asks (jQuery's `:visible`).
  if (element.isConnected && !generatesBox(element)) return NO_BOX;
  // As it is drawn it is as large as its `zoom` makes it; what it is told of its own size is not.
  const zoom = zoomOf(element);
  const text = textBoxSize(element, measureText, zoom);
  if (text !== null) return { left: 0, top: 0, ...text, width: text.width * zoom, height: text.height * zoom, ownWidth: text.width, ownHeight: text.height };
  const given = givenBox(element);
  const width = globalThis.innerWidth || 0;
  const height = globalThis.innerHeight || 0;
  return {
    left: given?.left ?? 0, top: given?.top ?? 0,
    width: given?.width ?? width, height: given?.height ?? height,
    ownWidth: given?.ownWidth ?? width / zoom, ownHeight: given?.ownHeight ?? height / zoom,
    clientWidth: given?.clientWidth ?? width / zoom, clientHeight: given?.clientHeight ?? height / zoom,
  };
}

export default class HTMLElement extends Element {
  constructor(tagName = "") {
    // A custom element's class (custom-elements.js): an element of its name, or the one it is being made the class of.
    const definition = definitionOf(new.target);
    if (definition !== null) {
      const element = upgrading(definition, new.target);
      if (element !== null) return element;
    }
    super();
    this.tagName = (definition === null ? String(tagName) : definition.name).toUpperCase();
    if (definition !== null) markCustom(this, definition);
  }

  // innerHTML (DOM Parsing 2.4): setting it replaces the children with the nodes the markup describes; reading it
  // writes them back out. It was a plain string, so markup a script wrote made no elements: Modernizr 1.5 sets
  // `<elem></elem>` into a div and counts the children to tell an old Internet Explorer, counted none, and took the page
  // for one -- whose shiv then threw.
  get innerHTML() { return serializeChildren(this); }

  set innerHTML(markup) {
    for (const child of this.childNodes.slice()) takeOut(child);
    const html = markup === null || markup === undefined ? "" : String(markup);
    if (html) for (const node of parseHtmlFragment(html, globalThis.document, appendChildTo, this)) appendTo.call(this, node);
    upgradeTree(this);
  }

  // innerText (CSSOM View): the text the element renders, and setting it makes its text, a <br> at each line break
  // (src/inner-text.js). It was a property nothing read: a score set through it never showed.
  get innerText() { return renderedText(this); }

  set innerText(value) { setInnerText(this, value); }

  // outerText (HTML 3.2.7): read, it is innerText; set, the text takes the element's place.
  get outerText() { return this.innerText; }

  set outerText(value) {
    const parent = treeParent(this);
    if (!parent) throw new DOMException("Failed to set the 'outerText' property on 'HTMLElement': The element has no parent.", "NoModificationAllowedError");
    const holder = new HTMLElement("span");
    setInnerText(holder, value);
    this.replaceWith(...(holder.childNodes.length ? holder.childNodes.slice() : [globalThis.document.createTextNode("")]));
  }

  // CSSOM View 7: whether the element is rendered at all, and by request whether `visibility` or `opacity` hides it.
  /// How many times as large as its own px it is drawn (CSSOM View 7): its `zoom` and that of what it is in.
  get currentCSSZoom() { return zoomOf(this); }

  checkVisibility(options) {
    if (!generatesBox(this)) return false;
    const asked = options || {};
    if (asked.checkVisibilityCSS || asked.visibilityProperty) {
      let node = this;
      let value = "";
      for (; node && node.nodeType === 1 && ["", "inherit", "unset"].includes(value); node = flatParent(node)) value = String(cascadedValue(node, "visibility")).trim();
      if (value === "hidden" || value === "collapse") return false;
    }
    if (asked.checkOpacity || asked.opacityProperty) {
      for (let node = this; node && node.nodeType === 1; node = flatParent(node)) if (parseFloat(cascadedValue(node, "opacity")) === 0) return false;
    }
    return true;
  }

  // A script's cloning steps (HTML 4.12.1.1): the copy has already started if the script had, so a script that ran
  // does not run again when its copy is put in the document.
  _cloningSteps(copy) {
    if (this.tagName === "SCRIPT" && this._migoLoaded) copy._migoLoaded = true;
  }

  // The size its style gives it, or its text's when it is as big as its text, which is what a page measures a web font by
  // (layout.js's givenBox and textBoxSize); a size neither gives is the window's.
  // The border's widths, of a box that is not a line's.
  get clientLeft() { const { box, border, display } = usedEdges(this); return box && display !== "inline" ? Math.round(border.left) : 0; }
  get clientTop() { const { box, border, display } = usedEdges(this); return box && display !== "inline" ? Math.round(border.top) : 0; }
  get clientWidth() { return Math.round(boxOf(this).clientWidth); }
  get clientHeight() { return Math.round(boxOf(this).clientHeight); }
  get offsetWidth() { return Math.round(boxOf(this).ownWidth); }
  get offsetHeight() { return Math.round(boxOf(this).ownHeight); }

  // The size of the content: what the element shows fits in its box, so it is the box's. `scrollTop` and `scrollLeft` stay
  // where they were put; nothing here scrolls, so the scrolling methods keep that and `scrollIntoView` has nothing to do.
  get scrollWidth() { return this.clientWidth; }
  get scrollHeight() { return this.clientHeight; }
  scroll() {}
  scrollTo() {}
  scrollBy() {}
  scrollIntoView() {}

  // outerHTML (DOM Parsing 2.4): the element's own markup, and setting it replaces the element with the nodes the markup
  // describes -- in the parent it has; one with none is left as it is, and one in the document itself cannot be replaced.
  get outerHTML() { return serializeNode(this); }

  set outerHTML(markup) {
    const parent = treeParent(this);
    if (!parent) return;
    if (parent.nodeType === 9) throw new DOMException("Failed to set the 'outerHTML' property on 'Element': This element's parent is of type '#document', which is not an element node.", "NoModificationAllowedError");
    const html = markup === null || markup === undefined ? "" : String(markup);
    this.replaceWith(...(html ? parseHtmlFragment(html, globalThis.document, appendChildTo, parent) : []));
  }

  // Attributes are strings in a map of their own; the ones engines also read as properties are mirrored (class -> className,
  // id, and any name that is a plain identifier -- `width`, `src`, `type` -- as a property). data-* are `dataset`, which
  // reads them here (dataset.js).
  setAttribute(name, value) {
    const key = String(name).toLowerCase();
    const text = String(value);
    const old = attributeValue(this, key);
    (this._attrs || (this._attrs = new Map())).set(key, text);
    noteAttribute(this, key, old);
    attributeStyled(key);
    if (key === "class") setClass(this, text);
    else if (key === "id") this.id = text;
    else if (key === "style") setStyleAttribute(this, text);
    else if (isElementHandlerName(key)) setHandlerAttribute(this, key.slice(2), text);
    else if (/^[a-z_$][a-z0-9_$]*$/.test(key) && !reflectedByAccessor(this, key)) this[key] = text;
    if (key === "href" && this.tagName === "BASE" && this.parentNode) maybeSetBase(this);
    if ((key === "href" || key === "rel") && this.tagName === "LINK" && this.parentNode) maybeLoadStyleSheet(this);
    // A script in the document that had no src is prepared when it is given one (HTML 4.12.1.1: "has a src attribute
    // set where previously the element had no such attribute"), unless it already started. Galacean's PhysX loader
    // appends an empty <script> to the body and sets its src after, and waited for a load that never came.
    if (key === "src" && old === null && this.tagName === "SCRIPT" && this.isConnected) maybeLoadScript(this);
    noteAttributeChanged(this, key, old, text);
  }
  getAttribute(name) {
    const key = String(name).toLowerCase();
    // The declarations' serialization once they were changed through `style` (css-style.js).
    if (key === "style") return styleAttribute(this);
    // `id` and `className` are these attributes: what a script set one to since is what it says.
    if (key === "id" && this.id) return String(this.id);
    if (key === "class" && this.className) return String(this.className);
    if (!this._attrs || !this._attrs.has(key)) return null;
    return key === "id" || key === "class" ? "" : this._attrs.get(key);
  }
  removeAttribute(name) {
    const key = String(name).toLowerCase();
    const old = attributeValue(this, key);
    forgetAttributeNode(this, key, old);
    forgetAttributeNamespace(this, key);
    if (this._attrs) this._attrs.delete(key);
    if (old !== null) noteAttribute(this, key, old);
    attributeStyled(key);
    if (key === "class") setClass(this, "");
    else if (key === "id") this.id = "";
    else if (key === "style") removeStyleAttribute(this);
    else if (isElementHandlerName(key)) setHandler(this, key.slice(2), null);
    else if (/^[a-z_$][a-z0-9_$]*$/.test(key) && !reflectedByAccessor(this, key)) delete this[key];
    if (old !== null) noteAttributeChanged(this, key, old, null);
  }
  hasAttribute(name) { return attributeValue(this, name) !== null; }
  // DOM 4.9's namespaced forms (attributes.js).
  setAttributeNS(namespace, qualifiedName, value) { setAttributeNS(this, namespace, qualifiedName, value); }
  getAttributeNS(namespace, localName) { return getAttributeNS(this, namespace, localName); }
  hasAttributeNS(namespace, localName) { return hasAttributeNS(this, namespace, localName); }
  removeAttributeNS(namespace, localName) { removeAttributeNS(this, namespace, localName); }
  // DOM 4.9: present unless `force` says otherwise -- added empty, or removed -- and whether it is present now. Every
  // element has it: lil-gui disables a controller with it, and three.js's examples build their panels with lil-gui.
  toggleAttribute(name, force) {
    const on = force === undefined ? attributeValue(this, name) === null : !!force;
    if (on && attributeValue(this, name) === null) setAttributeValue(this, name, "");
    else if (!on && attributeValue(this, name) !== null) removeAttributeValue(this, name);
    return on;
  }
  getAttributeNames() { return attributeNames(this); }
  // Attribute nodes (attributes.js): Ace -- inside Phaser 4's dev build, through Spector.js -- walks each script's.
  getAttributeNode(name) { return attributeNode(this, name); }
  setAttributeNode(attr) { return setAttributeNode(this, attr); }
  setAttributeNodeNS(attr) { return setAttributeNode(this, attr, "setAttributeNodeNS"); }
  removeAttributeNode(attr) { return removeAttributeNode(this, attr); }
  hasAttributes() { return attributeNames(this).length > 0; }

  getBoundingClientRect() {
    const { left, top, width, height } = boxOf(this);
    return domRect(left, top, width, height);
  }

  // CSSOM View 7.1: the element's border boxes, a list with `item()`. There is one box here -- the bounding one -- and none for
  // an element that generates none: not in the page's document, or itself or an ancestor `display: none` (or `hidden`, which the
  // user agent's style sheet makes `display: none`). jQuery's `:visible`, `.show()`, `.hide()` and `.toggle()` ask it
  // (`elem.offsetWidth || elem.offsetHeight || elem.getClientRects().length`), and a page that loads jQuery 3 and shows a
  // control threw "getClientRects is not a function".
  getClientRects() { return clientRects(this); }

  // Web Animations 6.8 (web-animations.js): the animations and transitions of the element, and with `{ subtree: true }` of what
  // is in it, and one of its own.
  getAnimations(options = {}) { return elementAnimations(this, options); }
  animate(keyframes, options) { return animate(this, keyframes, options); }

  // Focus decides where key events go (index.js, "Physical keyboard"): the element focused, else <body> (focus.js).
  focus() { focusElement(this); }
  blur() { blurElement(this); }

  // click() (HTML 6.4.2): a `click` event at the element, as a script makes one -- not trusted -- that bubbles and can be
  // cancelled; a disabled control is not clicked.
  click() {
    if (this.disabled === true) return;
    this.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, view: globalThis.window || null }));
  }
}
installReflectedAttributes(HTMLElement);
for (const [name, { get }] of Object.entries(offsetAccessors)) Object.defineProperty(HTMLElement.prototype, name, { get, enumerable: true, configurable: true });
reflects(Element, ["part"]);
Object.defineProperty(Element.prototype, "className", classNameOf((element, old, text) => {
  noteAttribute(element, "class", old === "" && !element._attrs?.has("class") ? null : old);
  noteAttributeChanged(element, "class", old, text);
}));
// The methods that end by telling the custom elements what they did ([CEReactions]).
giveReactions(Node.prototype, ["appendChild", "insertBefore", "removeChild", "replaceChild", "cloneNode", "textContent"]);
giveReactions(HTMLElement.prototype, ["innerHTML", "outerHTML", "innerText", "outerText", "setAttribute", "removeAttribute", "toggleAttribute"]);
keepAttributeMethods(HTMLElement.prototype);
for (const members of [insertAdjacentMembers, parentNodeMembers, childNodeMembers]) giveReactions(members, Object.keys(members));
for (const [name, value] of Object.entries({ ...insertAdjacentMembers, ...parentNodeMembers, ...childNodeMembers, ...pointerLockMembers() })) {
  Object.defineProperty(HTMLElement.prototype, name, { value, writable: true, configurable: true });
}
for (const [name, value] of Object.entries(parentNodeMembers)) {
  Object.defineProperty(DocumentFragment.prototype, name, { value, writable: true, configurable: true });
}
// `onclick`, `onkeydown`, ... of every element: the handler is one of its listeners (element-event-handlers.js).
defineElementEventHandlers(HTMLElement.prototype);
for (const target of [Element.prototype, DocumentFragment.prototype]) {
  for (const [name, descriptor] of Object.entries(parentNodeAccessors)) Object.defineProperty(target, name, { configurable: true, ...descriptor });
}

// <style>: its text is its text children's, and setting `textContent` (a node's, above) or `innerHTML` replaces them with
// one -- its content is CSS, not markup. style-sheets.js reads it while the element is in the document.
export class HTMLStyleElement extends HTMLElement {
  constructor() { super("style"); }

  // Its CSSStyleSheet while it is in the document (cssom.js), else null.
  get sheet() { return sheetFor(this); }

  get innerHTML() { return this.textContent; }

  set innerHTML(value) { this.textContent = value; }
}

// <template> (HTML 4.12.3): what it holds is not its children but its contents, a DocumentFragment of its own that
// markup parsed into it fills and `innerHTML` reads and writes (DOM Parsing: the template contents stand for the
// element). Kuzushi builds its interface from markup this way -- `template.innerHTML = markup`, then
// `template.content.firstElementChild` -- and stopped on `content` being undefined.
export class HTMLTemplateElement extends HTMLElement {
  constructor() {
    super("template");
    Object.defineProperty(this, "_content", { value: new DocumentFragment() });
    markInert(this._content);
  }

  get content() { return this._content; }

  // Its cloning steps (HTML 4.12.3): a deep copy's contents are copies of these contents.
  _cloningSteps(copy, children) {
    super._cloningSteps(copy, children);
    if (children) for (const child of this._content.childNodes) placeClone(copy._content, child);
  }

  get innerHTML() { return serializeChildren(this._content); }

  set innerHTML(markup) {
    const content = this._content;
    for (const child of content.childNodes.slice()) content.removeChild(child);
    const html = markup === null || markup === undefined ? "" : String(markup);
    if (html) for (const node of parseHtmlFragment(html, globalThis.document, appendChildTo)) content.appendChild(node);
  }
}

// <script>: `text` is the text it holds (HTML 4.12.1: the IDL attribute is the element's child text content). A page keeps
// shaders, templates and data in script elements whose type is none of JavaScript's -- `<script id="vs"
// type="x-shader/x-vertex">` -- and reads them by id; mguinea's js13k games read `getElementById("vertex-shader-static").text`
// and stopped on `undefined`. `supports(type)` is what a page asks before using a script type: the ones this adapter runs.
export class HTMLScriptElement extends HTMLElement {
  // `src` and `type` are the element's own attributes, reflected: the empty string while there is none, not undefined, and
  // `src` as the address it names. SystemJS resolves an import map's entries against its script's `src`: against the
  // relative one written in the page, `./../cocos-js/cc.js` named nothing, and no Cocos Creator 3 web build started. A
  // page walks `getElementsByTagName("script")` reading `script.src.length` to find where its scripts live (the Khronos WebGL
  // suite's `finishTest`), and a script element that holds a shader has no src.
  // `noModule` is how a page asks whether modules run at all: Construct 3's support check looks for the name on the
  // prototype, and with none there every game it exports stopped at "Software update needed".
  static { reflects(this, ["src", "type", "nomodule"]); }

  constructor() { super("script"); }

  get src() { const value = attributeValue(this, "src"); return value ? resolveAddress(value) : ""; }

  set src(value) { setAttributeValue(this, "src", value); }

  get type() { const value = attributeValue(this, "type"); return value === null ? "" : value; }

  set type(value) { setAttributeValue(this, "type", value); }

  get noModule() { return attributeValue(this, "nomodule") !== null; }

  set noModule(value) { this.toggleAttribute("nomodule", !!value); }

  get text() { return this.textContent; }

  set text(value) { this.textContent = value; }

  static supports(type) {
    return type === "classic" || type === "module" || (type === "importmap" && typeof addImportMap === "function");
  }
}

// <link>: a style sheet one (`rel="stylesheet"`) is read from the package when it enters the document.
export class HTMLLinkElement extends HTMLElement {
  constructor() { super("link"); }

  // A style sheet link's CSSStyleSheet once its file is read, while it is in the document (cssom.js), else null.
  get sheet() { return sheetFor(this); }
}

export class HTMLImageElement extends HTMLElement {
  constructor() { super("img"); }

  // `new Image()` and `document.createElement('img')` hand out the runtime's host image (image.js), which is not in this
  // class hierarchy; `instanceof HTMLImageElement` is how engines tell an image from a canvas or a bitmap.
  static [Symbol.hasInstance](obj) {
    if (obj == null || typeof obj !== "object") return false;
    if (hostImages.has(obj)) return true;
    for (let p = Object.getPrototypeOf(obj); p; p = Object.getPrototypeOf(p)) {
      if (p === HTMLImageElement.prototype) return true;
    }
    return false;
  }
}

export class HTMLCanvasElement extends HTMLElement {
  constructor() { super("canvas"); }

  // `document.createElement('canvas')` / `new Canvas()` returns the native
  // `migo.createCanvas()` object, which is NOT in this class hierarchy. Engines
  // detect canvases via `resource instanceof HTMLCanvasElement` (e.g. PixiJS
  // CanvasSource.test → otherwise "Could not find a source type for resource").
  // Duck-type so a native migo canvas passes, while still accepting any real
  // prototype-chain instance (Symbol.hasInstance replaces the default check).
  static [Symbol.hasInstance](obj) {
    if (obj == null) return false;
    if (
      typeof obj.getContext === "function" &&
      typeof obj.width === "number" &&
      typeof obj.height === "number"
    ) {
      return true;
    }
    for (let p = Object.getPrototypeOf(obj); p; p = Object.getPrototypeOf(p)) {
      if (p === HTMLCanvasElement.prototype) return true;
    }
    return false;
  }
}

// What a media element is (HTML 4.8.11): <audio> plays through the runtime (audio.js); a <video> does not play.
export class HTMLMediaElement extends HTMLElement {
  constructor(tag = "media") { super(tag); }
}
for (const [name, value] of [
  ["NETWORK_EMPTY", 0], ["NETWORK_IDLE", 1], ["NETWORK_LOADING", 2], ["NETWORK_NO_SOURCE", 3],
  ["HAVE_NOTHING", 0], ["HAVE_METADATA", 1], ["HAVE_CURRENT_DATA", 2], ["HAVE_FUTURE_DATA", 3], ["HAVE_ENOUGH_DATA", 4],
]) {
  Object.defineProperty(HTMLMediaElement, name, { value, enumerable: true });
  Object.defineProperty(HTMLMediaElement.prototype, name, { value, enumerable: true });
}

// A media element this adapter cannot play. A <video> has no backing here, so it says so the way a browser says it about a
// format it lacks, instead of missing the methods: canPlayType answers "" for every type, a source fails with
// MEDIA_ERR_SRC_NOT_SUPPORTED, and play() rejects. PixiJS v8 asks a <video> what it can play while it sets up its loaders;
// with no canPlayType that rejection stopped its asset system, and the game it belonged to never left its loading screen.
export const MEDIA_ERR_SRC_NOT_SUPPORTED = 4;
HTMLMediaElement.MEDIA_ERR_SRC_NOT_SUPPORTED = MEDIA_ERR_SRC_NOT_SUPPORTED;
export class HTMLVideoElement extends HTMLMediaElement {
  constructor() {
    super("video");
    this._src = "";
    this.error = null;
    this.paused = true;
    this.ended = false;
    this.currentTime = 0;
    this.duration = NaN;
    this.muted = false;
    this.volume = 1;
    this.loop = false;
    this.autoplay = false;
    this.preload = "auto";
    this.crossOrigin = null;
    this.videoWidth = 0;
    this.videoHeight = 0;
    this.playsInline = false;
    this.poster = "";
  }

  get readyState() { return 0; } // HAVE_NOTHING
  get networkState() { return this._src ? 3 : 0; } // NETWORK_NO_SOURCE once a source was refused, else NETWORK_EMPTY
  get currentSrc() { return ""; }
  get src() { return this._src; }
  set src(value) {
    this._src = String(value);
    if (this._src) this._refuse();
  }

  canPlayType(_type) { return ""; }
  load() { if (this._src) this._refuse(); }
  pause() {}
  play() {
    return Promise.reject(new DOMException("this media element has no playback here", "NotSupportedError"));
  }

  // The source's failure, after the call that set it returns, as a browser's media element reports it.
  _refuse() {
    setTimeout(() => {
      this.error = { code: MEDIA_ERR_SRC_NOT_SUPPORTED, message: "no playback for this media element" };
      const event = { type: "error", target: this, currentTarget: this };
      this.dispatchEvent(event);
    }, 0);
  }
}

// Pointer capture on every element, as engines call it on whatever they were handed (pointer.js).
for (const name of Object.keys(pointerCaptureMethods)) {
  Object.defineProperty(HTMLElement.prototype, name, { value: pointerCaptureMethods[name], writable: true, configurable: true });
}

// What a browser has on Element.prototype (DOM 4.9, DOM Parsing, CSSOM View, Pointer Events, Fullscreen), and not on
// HTMLElement's: a library that takes a method off the interface it belongs to looks for it there. DOMPurify takes
// `removeAttributeNode`, `attributes` and `remove` from Element.prototype, and where one is missing does nothing in its
// place: it answered markup with every `onerror` still in it.
for (const name of [
  "tagName", "attributes", "hasAttributes", "getAttributeNames", "getAttribute", "getAttributeNS", "setAttribute", "setAttributeNS",
  "removeAttribute", "removeAttributeNS", "toggleAttribute", "hasAttribute", "hasAttributeNS", "getAttributeNode",
  "getAttributeNodeNS", "setAttributeNode", "setAttributeNodeNS", "removeAttributeNode", "closest", "matches",
  "webkitMatchesSelector", "getElementsByTagName", "getElementsByTagNameNS", "getElementsByClassName", "querySelector",
  "querySelectorAll", "insertAdjacentElement", "insertAdjacentText", "insertAdjacentHTML", "innerHTML", "outerHTML",
  "getClientRects", "getBoundingClientRect", "checkVisibility", "currentCSSZoom", "scroll", "scrollTo", "scrollBy", "scrollIntoView", "scrollTop",
  "scrollLeft", "scrollWidth", "scrollHeight", "clientTop", "clientLeft", "clientWidth", "clientHeight", "requestFullscreen",
  "requestPointerLock", "setPointerCapture", "releasePointerCapture", "hasPointerCapture", "getAnimations", "animate",
  "prepend", "append", "replaceChildren", "before", "after", "replaceWith", "remove",
]) {
  const member = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
  if (!member) continue;
  Object.defineProperty(Element.prototype, name, member);
  delete HTMLElement.prototype[name];
}
