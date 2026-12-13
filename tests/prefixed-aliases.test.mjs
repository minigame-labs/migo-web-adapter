// The `webkit`-prefixed names a browser keeps beside the standard ones.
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
// The runtime's own AudioContext, which the adapter finds on the global.
globalThis.AudioContext = class AudioContext { constructor() { this.made = true; } };
globalThis.OfflineAudioContext = class OfflineAudioContext {};
await import("../src/index.js");

// Space Journey's line: the typo'd first name is undefined, so the prefixed one is the constructor.
const context = new (window.audioContext || window.webkitAudioContext)();
assert.equal(context.made, true);
assert.equal(window.webkitAudioContext, AudioContext);
assert.equal(window.webkitOfflineAudioContext, OfflineAudioContext);
assert.equal(window.webkitURL, URL);
assert.equal(window.webkitRequestAnimationFrame, window.requestAnimationFrame);
assert.equal(window.webkitCancelAnimationFrame, window.cancelAnimationFrame);
assert.equal(window.webkitCancelRequestAnimationFrame, window.cancelAnimationFrame);
// Not enumerable on the window, as an interface's name is not.
assert.equal(Object.keys(window).includes("webkitAudioContext"), false);

const element = document.createElement("div");
element.className = "hit";
assert.equal(element.webkitMatchesSelector(".hit"), true);
assert.equal(element.webkitMatchesSelector(".miss"), false);

console.log("prefixed aliases ok");
