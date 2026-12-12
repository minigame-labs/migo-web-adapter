// document.contains (src/document.js): the document contains itself and everything in its tree, and nothing outside it.
// winit sizes its canvas only when `document.contains(canvas)`; it threw "contains is not a function".
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ width: 0, height: 0, getContext() { return {}; }, toDataURL: () => "data:," }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
const { document } = globalThis;
assert.equal(document.contains(document), true, "a node contains itself");
assert.equal(document.contains(document.documentElement), true);
assert.equal(document.contains(document.body), true);
const div = document.createElement("div");
assert.equal(document.contains(div), false, "an element not in the tree");
document.body.appendChild(div);
assert.equal(document.contains(div), true, "an element put in the tree");
const inner = document.createElement("span");
div.appendChild(inner);
assert.equal(document.contains(inner), true, "a descendant");
div.removeChild(inner);
assert.equal(document.contains(inner), false, "one taken out again");
assert.equal(document.contains(null), false);

// Node.isConnected (DOM 4.4): in the document, through any depth. Chart.js asks it of its canvas's parent before it will size
// and draw a responsive chart; a `<div>` had none, so the chart was never attached and drew nothing.
{
  const outer = document.createElement("div");
  const deep = document.createElement("span");
  outer.appendChild(deep);
  assert.equal(outer.isConnected, false, "an element in no tree");
  assert.equal(deep.isConnected, false, "nor its child");
  document.body.appendChild(outer);
  assert.equal(outer.isConnected, true);
  assert.equal(deep.isConnected, true, "a descendant of a connected element");
  assert.equal(document.body.isConnected, true);
  assert.equal(document.documentElement.isConnected, true);
  assert.equal(document.head.isConnected, true);
  document.body.removeChild(outer);
  assert.equal(outer.isConnected, false, "taken out again");
  assert.equal(deep.isConnected, false, "and what is under it");
  const text = document.createTextNode("x");
  assert.equal(text.isConnected, false, "a text node in no tree");
  document.body.appendChild(text);
  assert.equal(text.isConnected, true, "a text node in the body");
  document.body.removeChild(text);
  const fragment = document.createDocumentFragment();
  const inFragment = document.createElement("i");
  fragment.appendChild(inFragment);
  assert.equal(inFragment.isConnected, false, "an element in a fragment");
}
console.log("document-contains: ok");
