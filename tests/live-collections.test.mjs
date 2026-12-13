// `getElementsByTagName` and `getElementsByClassName` answer a live HTMLCollection, `getElementsByName` a live NodeList, and
// `querySelectorAll` a static NodeList -- interfaces, not arrays (DOM 4.2.8, 4.2.10).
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

const root = document.createElement("div");
document.body.appendChild(root);
root.innerHTML = '<p class="x" id=a>one</p><p class="x y" name=n>two</p><span class="x">three</span>';

// getElementsByTagName / ClassName: a live HTMLCollection.
const ps = root.getElementsByTagName("p");
assert.ok(ps instanceof HTMLCollection);
assert.equal(Array.isArray(ps), false);
assert.equal(ps.length, 2);
const xs = root.getElementsByClassName("x");
assert.equal(xs.length, 3);
const extra = document.createElement("p");
extra.className = "x";
root.appendChild(extra);
assert.equal(ps.length, 3, "a collection held before an append sees the new element");
assert.equal(xs.length, 4);
assert.equal(ps[2], extra);
assert.equal(document.getElementsByTagName("p").length, 3);
assert.equal(ps.namedItem("a").textContent, "one");
// The while-loop idiom that removes what it finds: it ends against a live collection, and never would against a snapshot.
let turns = 0;
while (xs.length && turns++ < 100) xs[0].className = "";
assert.equal(xs.length, 0, "the loop emptied the live collection");
assert.ok(turns <= 4);
// An element held by id still has its name.
assert.equal(root.getElementsByClassName("").length, 0);
assert.equal(document.getElementsByTagName("*").length >= 6, true);

// getElementsByName: a live NodeList.
const named = document.getElementsByName("n");
assert.ok(named instanceof NodeList);
assert.equal(named.length, 1);
const second = document.createElement("input");
second.setAttribute("name", "n");
root.appendChild(second);
assert.equal(named.length, 2, "getElementsByName is live");

// querySelectorAll: a static NodeList.
root.innerHTML = "<i class=q>1</i><i class=q>2</i><b class=q>3</b>";
const found = root.querySelectorAll(".q");
assert.ok(found instanceof NodeList);
assert.equal(Array.isArray(found), false);
assert.equal(Object.prototype.toString.call(found), "[object NodeList]");
assert.equal(found.length, 3);
assert.equal(found[0].textContent, "1");
assert.equal(found.item(2).tagName, "B");
assert.equal(found.item(3), null);
assert.equal(found[3], undefined);
assert.equal(found.map, undefined, "no Array methods");
root.firstChild.remove();
assert.equal(found.length, 3, "a static list does not follow the tree");
assert.equal(root.querySelectorAll(".q").length, 2);
assert.equal(document.querySelectorAll("b").length >= 1, true);
assert.ok(document.querySelectorAll("*") instanceof NodeList);

// The iterable members.
const seen = [];
found.forEach(function (node, index, list) { seen.push([node.tagName, index, list === found, this.tag]); }, { tag: "t" });
assert.deepEqual(seen, [["I", 0, true, "t"], ["I", 1, true, "t"], ["B", 2, true, "t"]]);
assert.deepEqual([...found].map((n) => n.textContent), ["1", "2", "3"]);
assert.deepEqual([...found.keys()], [0, 1, 2]);
assert.deepEqual([...found.entries()].map(([i, n]) => i + n.textContent), ["01", "12", "23"]);
assert.deepEqual([...found.values()].map((n) => n.textContent), ["1", "2", "3"]);
assert.deepEqual(Array.from(found).length, 3);
assert.deepEqual(Array.prototype.slice.call(found).length, 3);
assert.deepEqual(Object.keys(found), ["0", "1", "2"]);
assert.equal(1 in found, true);
assert.equal(5 in found, false);
assert.equal(found[Symbol.iterator], found.values);

// What the interface is.
assert.equal(typeof NodeList, "function");
assert.throws(() => new NodeList(), TypeError);
assert.throws(() => found.item(), TypeError);
assert.throws(() => found.forEach(), TypeError);
assert.throws(() => found.forEach(1), TypeError);
// Assigning an indexed property throws in strict mode (this module), as in a browser, and changes nothing.
assert.throws(() => { found[0] = "no"; }, TypeError);
assert.equal(found[0].textContent, "1", "an indexed property cannot be assigned");

// A fragment and a document fragment's own queries are NodeLists too.
const fragment = document.createDocumentFragment();
fragment.appendChild(document.createElement("em"));
assert.ok(fragment.querySelectorAll("em") instanceof NodeList);
assert.equal(fragment.querySelectorAll("em").length, 1);

console.log("live collections ok");
