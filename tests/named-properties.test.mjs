// An element with an id is a property of the window: `<canvas id=c1>` is the bare identifier `c1` (js13k games never call
// getElementById). What the window has -- an own property, anything on its prototypes -- wins over an element of the same name.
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

const make = (tag, id) => { const element = document.createElement(tag); element.id = id; document.body.appendChild(element); return element; };

// Not there until an element is.
assert.equal(typeof scoreBoard, "undefined");
assert.throws(() => scoreBoard, ReferenceError);
assert.ok(!("scoreBoard" in globalThis));
assert.equal(window.scoreBoard, undefined);

const div = make("div", "scoreBoard");
assert.equal(typeof scoreBoard, "object");
assert.equal(scoreBoard, div, "the identifier is the element");
assert.equal(window.scoreBoard, div);
assert.equal(globalThis["scoreBoard"], div);
assert.ok("scoreBoard" in window);
assert.ok(!Object.prototype.hasOwnProperty.call(globalThis, "scoreBoard"), "it is not an own property");
assert.ok(!Object.keys(globalThis).includes("scoreBoard"), "and not listed");

// A script's `let` -- the way Bounce Back reads it -- finds it as well.
const read = new Function("let mainCanvas = scoreBoard; return mainCanvas;");
assert.equal(read(), div);

// Removed, and it is gone again; an id set later is seen.
document.body.removeChild(div);
assert.equal(typeof scoreBoard, "undefined");
const late = document.createElement("canvas");
document.body.appendChild(late);
assert.equal(typeof lateCanvas, "undefined");
late.id = "lateCanvas";
assert.equal(lateCanvas, late);

// What the window has wins over an element of the same name.
for (const name of ["document", "Array", "addEventListener", "toString", "location", "navigator"]) {
  const before = globalThis[name];
  const shadow = make("span", name);
  assert.equal(globalThis[name], before, `${name} is still the window's`);
  document.body.removeChild(shadow);
}
globalThis.ownProperty = "own";
const shadow = make("span", "ownProperty");
assert.equal(ownProperty, "own", "an own property wins");
document.body.removeChild(shadow);

// The window is still a Window with its prototypes behind the named properties.
assert.ok(window instanceof Window);
assert.equal(typeof globalThis.dispatchEvent, "function");
assert.equal(Object.prototype.toString.call(globalThis), "[object Window]");

// An assignment to an element's name stores an own property, as a browser does.
const target = make("p", "assigned");
globalThis.assigned = 5;
assert.equal(Object.getOwnPropertyDescriptor(globalThis, "assigned").value, 5);
assert.equal(assigned, 5);
document.body.removeChild(target);
console.log("named-properties ok");
