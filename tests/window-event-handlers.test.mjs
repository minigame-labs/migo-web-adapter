// The window has every event handler attribute a browser's has, `null` until a page sets one, so a script that names one
// as a bare identifier -- `onkeydown = (e) => ...`, the first line of the js13k engines -- works in strict mode, where
// assigning to a name the global object lacks is a ReferenceError; and what the adapter dispatches reaches it.
import assert from "node:assert/strict";

let _keyDown;
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  createInnerAudioContext: () => ({ onCanplay(){}, onPlay(){}, onPause(){}, onEnded(){}, onError(){}, play(){}, pause(){}, seek(){} }),
  getStorageInfoSync: () => ({ keys: [] }), getStorageSync: () => "", setStorageSync: () => {}, removeStorageSync: () => {}, clearStorageSync: () => {},
  request: () => ({ abort() {} }), connectSocket: () => ({ onOpen(){}, onMessage(){}, onClose(){}, onError(){}, send(){}, close(){} }),
  onKeyDown: (cb) => { _keyDown = cb; }, onKeyUp: () => {},
};
await import("../src/index.js");

for (const name of ["onkeydown", "onkeyup", "oncontextmenu", "onerror", "onresize", "onblur", "onfocus", "onmousedown", "onmouseup",
  "onmousemove", "onclick", "onwheel", "onpointerdown", "ontouchstart", "onload", "onmessage", "onbeforeunload", "onpagehide",
  "onhashchange", "onpopstate", "onunhandledrejection", "ongamepadconnected", "onorientationchange", "onstorage"]) {
  assert.ok(name in globalThis, `${name} is a property of the window`);
  assert.equal(globalThis[name], null, `${name} starts null`);
}

// A strict-mode script sets one by its bare name and a keydown reaches it.
const heard = [];
new Function(`"use strict"; onkeydown = (e) => heard.push(e.key); oncontextmenu = () => false;`).call(null);
const heardRef = heard;
assert.equal(typeof globalThis.onkeydown, "function");
globalThis.heard = heardRef;
_keyDown({ key: "w", code: "KeyW", timeStamp: 1, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false });
assert.deepEqual(heard, ["w"], "a keydown calls window.onkeydown");

console.log("window-event-handlers ok");
