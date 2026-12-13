// document.title and the <title> element (src/document.js). Run with `node tests/document-title.test.mjs`.
//
// Contract:
//  - `document.title` is the text of the document's first <title> element with its whitespace collapsed and trimmed, "" when
//    there is none; assigning makes a <title> in the head when there is none and changes the one there otherwise.
//  - The element is the page's: `getElementsByTagName("title")` and `head.querySelector("title")` find it, `innerText` and
//    `textContent` read its text.

import assert from "node:assert/strict";

globalThis.migo = {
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

assert.equal(document.title, "", "no <title>: an empty string");
assert.equal(document.getElementsByTagName("title").length, 0);

document.title = "Hello";
assert.equal(document.title, "Hello");
const titles = document.getElementsByTagName("title");
assert.equal(titles.length, 1, "assigning made a <title>");
assert.equal(titles[0].parentNode, document.head, "in the head");
assert.equal(titles[0].textContent, "Hello");
assert.equal(titles[0].innerText, "Hello", "the text a script reads from it");
assert.equal(document.head.querySelector("title"), titles[0]);

document.title = "Second";
assert.equal(document.getElementsByTagName("title").length, 1, "assigning again changes the one there");
assert.equal(document.getElementsByTagName("title")[0], titles[0]);
assert.equal(document.title, "Second");

titles[0].textContent = "  spaced \n  out\t title ";
assert.equal(document.title, "spaced out title", "whitespace is collapsed and trimmed");

document.title = 42;
assert.equal(document.title, "42", "a value that is not a string is its string");

console.log("document-title: ok");
