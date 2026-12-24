// An <iframe> with nothing to load has a window and a live, blank document (src/frames.js). The answers are Chrome 155's.
// GWT makes such a frame, writes an empty document in it and appends its program there as scripts, so no libGDX game
// exported to the web got past `iframe.contentWindow.document`. Run with `node tests/frames.test.mjs`.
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
  getFileSystemManager: () => ({ readFileSync(path) {
    if (path === "html/50CF.cache.html") {
      return '<html><head><meta charset="UTF-8" /><script>var $wnd = parent;</script></head><body><script><!--\nfunction Cb(){ return $wnd === window; }\nglobalThis.cached = Cb();\n--></script></body></html>';
    }
    throw new Error("no such file " + path);
  } }),
};

await import("../src/index.js");

const seen = [];
const frame = document.createElement("iframe");
frame.onload = () => seen.push("load");
assert.equal(frame.contentWindow, null, "a frame in no document has no window");
assert.equal(frame.contentDocument, null);
document.body.appendChild(frame);
seen.push("appended");
assert.deepEqual(seen, ["load", "appended"], "its blank document is loaded before the insertion returns");

const win = frame.contentWindow;
const doc = win.document;
assert.equal(frame.contentDocument, doc);
assert.equal(frame.contentWindow, win, "the same window each time");
assert.ok(win.parent === window && win.top === window && win.self === win && win.window === win && win.frameElement === frame);
assert.equal(doc.defaultView, win);
assert.deepEqual([doc.compatMode, doc.readyState, doc.URL, String(win.location), doc.hidden], ["BackCompat", "complete", "about:blank", "about:blank", false]);
assert.equal(doc.body.isConnected, true);
assert.equal(doc.createElement("p").isConnected, false);
assert.equal(doc.createElement("p").ownerDocument, doc);
assert.equal(document.documentElement.contains(doc.body), false, "its tree is its own");

// What is written replaces what the document held; a script in it runs as it is written.
doc.body.appendChild(doc.createElement("hr"));
assert.equal(doc.open(), doc);
assert.equal(doc.readyState, "loading");
doc.write("<!doctype html><html><head></head>");
assert.equal(doc.compatMode, "CSS1Compat");
doc.write("<body><p id=x>hi</p><script>globalThis.wrote = (globalThis.wrote || 0) + 1;");
assert.equal(globalThis.wrote, undefined, "a script still being written waits for its end tag");
doc.write("</script></body></html>");
assert.equal(globalThis.wrote, 1);
doc.close();
assert.equal(globalThis.wrote, 1, "a script runs once");
assert.deepEqual(seen, ["load", "appended", "load"]);
assert.equal(doc.readyState, "complete");
assert.equal(doc.getElementById("x").textContent, "hi");
assert.equal(doc.querySelector("hr"), null);
assert.equal(document.getElementById("x"), null, "the page does not find what is in the frame");

// A <base> in the frame is not the page's.
const pageBase = document.baseURI;
const base = doc.createElement("base");
base.setAttribute("href", "elsewhere/");
doc.head.appendChild(base);
assert.equal(document.baseURI, pageBase);

// As GWT installs its program: a script whose code is text nodes, put in the frame's body, reaching the page by its parent.
const script = doc.createElement("script");
script.appendChild(doc.createTextNode('eval("var inFrame = window.parent.document === document;")'));
doc.body.appendChild(script);
assert.equal(win.inFrame, true);
doc.body.removeChild(script);

// As GWT to 2.6 loads its program: the frame is sent to a page of the package.
seen.length = 0;
win.location.replace("https://game/html/50CF.cache.html");
assert.equal(globalThis.cached, undefined, "a navigation is a task of its own");
await new Promise((resolve) => setTimeout(resolve, 5));
assert.equal(globalThis.cached, true);
assert.deepEqual([win.location.href, win.location.pathname, doc.URL], ["https://game/html/50CF.cache.html", "/html/50CF.cache.html", "https://game/html/50CF.cache.html"]);
assert.deepEqual(seen, ["load"]);
win.location = "https://game/none.html";
await new Promise((resolve) => setTimeout(resolve, 5));
assert.equal(frame.contentDocument.body.childNodes.length, 0, "a page that is not in the package leaves it empty");

// Out of the page it has no window; put back, a new one.
frame.remove();
assert.equal(frame.contentWindow, null);
document.body.appendChild(frame);
assert.notEqual(frame.contentWindow, win);
assert.notEqual(frame.contentDocument, doc);

// A `javascript:` URL is blank too, and loads in a task; a page to load is not here.
const older = document.createElement("iframe");
let loads = 0;
older.src = "javascript:''";
older.onload = () => { loads++; };
document.body.appendChild(older);
assert.ok(older.contentDocument.body);
assert.equal(loads, 0);
await new Promise((resolve) => setTimeout(resolve, 5));
assert.equal(loads, 1);
const other = document.createElement("iframe");
other.src = "https://example.com/";
document.body.appendChild(other);
assert.equal(other.contentWindow, null);

// The names a computed style answers for are its indexed properties: how a page finds the browser's prefix.
const style = getComputedStyle(document.documentElement, "");
assert.equal(Array.prototype.slice.call(style).join("").match(/-(moz|webkit|ms)-/)[1], "webkit");
assert.equal(style[0], style.item(0));
assert.equal(style[style.length], undefined);
assert.equal(style.item(style.length), "");
for (const name of style.length ? Array.from(style) : []) assert.notEqual(style.getPropertyValue(name), "", name);
assert.equal(style.getPropertyValue("-webkit-font-smoothing"), "auto");

console.log("frames: ok");
