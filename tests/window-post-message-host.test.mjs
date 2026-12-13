// A host's own window.postMessage is left alone (src/index.js, src/window-post-message.js). Run with
// `node tests/window-post-message-host.test.mjs`.
//
// Contract:
//  - A global `postMessage` that is not the engine's open data context one -- not the function `migo.postMessage` is -- stays what
//    it is: a browser's, a worker scope's, a test runner's own.
//  - The one that is the engine's is replaced (tests/window-post-message.test.mjs).

import assert from "node:assert/strict";

const hostsOwn = function postMessage() { return "the host's"; };
globalThis.postMessage = hostsOwn;
globalThis.migo = {
  postMessage: function openDataPostMessage() {},
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => {
    const canvas = { width: 300, height: 150, getContext() { return { canvas }; }, toDataURL: () => "data:image/png;base64,iVBORw0K" };
    return canvas;
  },
  createInnerAudioContext: () => ({ onCanplay(){}, onPlay(){}, onPause(){}, onEnded(){}, onError(){}, play(){}, pause(){}, seek(){} }),
  getStorageInfoSync: () => ({ keys: [] }), getStorageSync: () => "", setStorageSync: () => {}, removeStorageSync: () => {}, clearStorageSync: () => {},
  request: () => ({ abort() {} }), connectSocket: () => ({ onOpen(){}, onMessage(){}, onClose(){}, onError(){}, send(){}, close(){} }),
  getFileSystemManager: () => ({ readFileSync: () => "" }),
};

await import("../src/index.js");

assert.equal(window.postMessage, hostsOwn, "the host's own postMessage is still the window's");
assert.equal(window.postMessage("x"), "the host's");
console.log("window-post-message-host: ok");
