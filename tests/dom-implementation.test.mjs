// DOMImplementation (src/document.js): `document.implementation`. jQuery 3 asks it for a document while it loads -- to see
// whether innerHTML builds two <form>s -- and for every string it parses, so a page that loads it threw "Cannot read
// properties of undefined (reading 'createHTMLDocument')" before its first line (every one of Spine's twelve spine-webgl demos,
// which load jQuery 3.1). createHTMLDocument makes a document in no window, with a tree of its own; the page's document is the
// one the page has. Run with `node tests/dom-implementation.test.mjs`.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "zh-CN", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  createInnerAudioContext: () => ({ onCanplay() {}, onPlay() {}, onPause() {}, onEnded() {}, onError() {}, play() {}, pause() {}, seek() {} }),
  getStorageInfoSync: () => ({ keys: [] }), getStorageSync: () => "", setStorageSync: () => {}, removeStorageSync: () => {}, clearStorageSync: () => {},
  request: () => ({ abort() {} }), connectSocket: () => ({ onOpen() {}, onMessage() {}, onClose() {}, onError() {}, send() {}, close() {} }),
  onShow: () => {}, onHide: () => {},
};

await import("../src/index.js");

// The interface, published, and the page's document has it; it cannot be constructed.
assert.equal(typeof DOMImplementation, "function", "DOMImplementation is published");
assert.ok(document.implementation instanceof DOMImplementation);
assert.throws(() => new DOMImplementation(), (e) => e instanceof TypeError && /Illegal constructor/.test(e.message));
assert.equal(document.implementation, document.implementation, "the same object each time");
assert.equal(document.implementation.hasFeature(), true);
assert.throws(() => new Document(), TypeError, "a document of the page's own kind is still not constructible");

// A document with a title: <html> holding <head> and <body>, and the title in <head>.
const made = document.implementation.createHTMLDocument("Parsed");
assert.ok(made instanceof HTMLDocument && made instanceof Document && made instanceof Node);
assert.equal(made.nodeType, 9);
assert.equal(made.nodeName, "#document");
assert.equal(made.documentElement.nodeName.toLowerCase(), "html");
assert.equal(made.head, made.documentElement.childNodes[0]);
assert.equal(made.body, made.documentElement.childNodes[1]);
assert.equal(made.title, "Parsed");
assert.equal(made.head.getElementsByTagName("title").length, 1);
assert.equal(made.defaultView, null, "it is in no window");
assert.equal(made.location, null);
assert.equal(made.readyState, "complete");
assert.equal(made.contentType, "text/html");
assert.equal(made.hidden, true);
assert.equal(made.hasFocus(), false);

// Without one: no <title>, and assigning makes it.
const bare = document.implementation.createHTMLDocument();
assert.equal(bare.head.childNodes.length, 0, "a title is made only when one is given");
assert.equal(bare.title, "");
bare.title = "  Made   later ";
assert.equal(bare.title, "Made later", "the title is read with its whitespace collapsed");
assert.equal(bare.head.childNodes.length, 1);
assert.equal(document.implementation.createHTMLDocument("").head.childNodes.length, 1, "an empty title is a title");

// jQuery 3's probe: innerHTML on its body builds two <form>s.
const probe = document.implementation.createHTMLDocument("").body;
probe.innerHTML = "<form></form><form></form>";
assert.equal(probe.childNodes.length, 2);

// And what jQuery.parseHTML does with the document: a <base> in the head, a fragment, a <div> in it that the string is parsed into.
const context = document.implementation.createHTMLDocument("");
const base = context.createElement("base");
base.href = "https://example.test/page.html";
context.head.appendChild(base);
const fragment = context.createDocumentFragment();
const tmp = fragment.appendChild(context.createElement("div"));
tmp.innerHTML = "<p>a</p><i>b</i>";
assert.equal(tmp.childNodes.length, 2);
assert.equal(tmp.childNodes[0].nodeName.toLowerCase(), "p");
assert.equal(context.createTextNode("x").ownerDocument, context, "what it makes is its own");
assert.equal(context.createElement("div").ownerDocument, context);
assert.equal(document.createElement("div").ownerDocument, document, "the page's own are the page's");

// The tree is its own: the page does not find what is in it, and it does not find the page's.
const inside = context.createElement("span");
inside.id = "inside-the-parsed-document";
context.body.appendChild(inside);
assert.equal(context.getElementById("inside-the-parsed-document"), inside);
assert.equal(context.querySelector("#inside-the-parsed-document"), inside);
assert.equal(context.querySelectorAll("span").length, 1);
assert.equal(context.getElementsByTagName("base").length, 1);
assert.equal(document.getElementById("inside-the-parsed-document"), null);
assert.equal(document.querySelectorAll("span").length, 0);
assert.ok(context.contains(inside) && !document.contains(inside));
assert.ok(!context.contains(document.body));
const pageOnly = document.createElement("section");
pageOnly.id = "page-only";
document.body.appendChild(pageOnly);
assert.equal(context.getElementById("page-only"), null);
assert.equal(document.getElementById("page-only"), pageOnly);

// adoptNode takes a node out of its tree; importNode copies one.
assert.equal(context.adoptNode(pageOnly), pageOnly);
assert.equal(pageOnly.parentNode, null, "adopted out of the page");
assert.equal(pageOnly.ownerDocument, context);
assert.equal(document.getElementById("page-only"), null);
const copy = context.importNode(inside, true);
assert.notEqual(copy, inside);
assert.equal(copy.id, "inside-the-parsed-document");
assert.equal(copy.ownerDocument, context);
assert.throws(() => context.adoptNode(document), (e) => e.name === "NotSupportedError");
assert.throws(() => context.adoptNode({}), TypeError);

// Events on it are its own.
let heard = 0;
const onEvent = () => { heard++; };
context.addEventListener("ping", onEvent);
context.dispatchEvent(new Event("ping"));
context.removeEventListener("ping", onEvent);
context.dispatchEvent(new Event("ping"));
assert.equal(heard, 1);

// The XML half is the DOMParser's: a document made from script is refused by name; a doctype is a plain record.
assert.throws(() => document.implementation.createDocument(null, "root"), (e) => e.name === "NotSupportedError");
const doctype = document.implementation.createDocumentType("html", "", "");
assert.equal(doctype.nodeType, 10);
assert.equal(doctype.name, "html");
assert.throws(() => document.implementation.createDocumentType("html"), TypeError);

console.log("dom-implementation: ok");
