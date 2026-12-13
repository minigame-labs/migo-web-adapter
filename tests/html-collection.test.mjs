// `children` is the live HTMLCollection of an element's element children (not its text and comments), the same object each
// time; `childNodes` is every child node.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  createInnerAudioContext: () => ({ onCanplay(){}, onPlay(){}, onPause(){}, onEnded(){}, onError(){}, play(){}, pause(){}, seek(){} }),
  getStorageInfoSync: () => ({ keys: [] }), getStorageSync: () => "", setStorageSync: () => {}, removeStorageSync: () => {}, clearStorageSync: () => {},
  request: () => ({ abort() {} }), connectSocket: () => ({ onOpen(){}, onMessage(){}, onClose(){}, onError(){}, send(){}, close(){} }),
};
await import("../src/index.js");

const list = document.createElement("div");
list.innerHTML = " <p id=first>one</p> text <span name=second>two</span><!-- note --><i>three</i> ";
// Three elements among the text around them (the parser makes no node of a comment).
assert.equal(list.childNodes.length, 6);
assert.equal(list.children.length, 3);
assert.deepEqual([...list.children].map((e) => e.tagName), ["P", "SPAN", "I"]);
assert.equal(list.children[0].id, "first");
assert.equal(list.children[3], undefined);
assert.equal(list.children.item(1).tagName, "SPAN");
assert.equal(list.children.item(9), null);
assert.equal(list.children.item(-1), null);
assert.equal(list.childElementCount, 3);
assert.equal(list.firstElementChild, list.children[0]);
assert.equal(list.firstChild.nodeType, 3, "firstChild is the text before the first tag");

// The same object each time, and live.
const held = list.children;
assert.equal(list.children, held);
const added = document.createElement("b");
list.appendChild(added);
assert.equal(held.length, 4, "a collection held before an append sees it");
assert.equal(held[3], added);
list.removeChild(held[0]);
assert.equal(held.length, 3);
assert.equal(held[0].tagName, "SPAN");
// The while-loop idiom that empties a parent through its held collection.
while (held.length) list.removeChild(held[0]);
assert.equal(held.length, 0);
assert.ok(list.childNodes.length > 0, "the text nodes are still there");

// What the interface is.
assert.equal(typeof HTMLCollection, "function");
assert.ok(held instanceof HTMLCollection);
assert.equal(Array.isArray(held), false);
assert.equal(Object.prototype.toString.call(held), "[object HTMLCollection]");
assert.throws(() => new HTMLCollection(), TypeError);
assert.throws(() => held.item(), TypeError);

// Named properties: the child with that id or name, not shadowing the interface's own members.
const menu = document.createElement("div");
menu.innerHTML = "<a id=play>Play</a><a name=quit>Quit</a><a id=length>x</a>";
assert.equal(menu.children.play.textContent, "Play");
assert.equal(menu.children.quit.textContent, "Quit");
assert.equal(menu.children.namedItem("play").textContent, "Play");
assert.equal(menu.children.namedItem("nothing"), null);
assert.equal(menu.children.length, 3, "an element with id=length does not shadow the length");
assert.deepEqual(Object.keys(menu.children), ["0", "1", "2"], "named properties are not enumerable");
assert.ok("play" in menu.children && !("pause" in menu.children));

// Array.from, spread, for-of and Array.prototype methods read it through its length and indices.
assert.deepEqual(Array.from(menu.children).map((e) => e.textContent), ["Play", "Quit", "x"]);
const seen = [];
for (const element of menu.children) seen.push(element.textContent);
assert.deepEqual(seen, ["Play", "Quit", "x"]);
assert.deepEqual(Array.prototype.map.call(menu.children, (e) => e.tagName), ["A", "A", "A"]);
// Its indices cannot be assigned or deleted.
assert.throws(() => { "use strict"; menu.children[0] = null; }, TypeError);

// A fragment and the document have them too; a text node has none.
const fragment = document.createDocumentFragment();
fragment.appendChild(document.createTextNode("t"));
fragment.appendChild(document.createElement("u"));
assert.equal(fragment.children.length, 1);
assert.equal(fragment.childNodes.length, 2);
assert.equal(document.children.length, 1);
assert.equal(document.children[0], document.documentElement);
assert.equal(document.createTextNode("x").children, undefined);

console.log("html-collection ok");
