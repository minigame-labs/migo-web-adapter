// Documents parsed from HTML and made by createDocument, edited, serialized and iterated (src/dom-parser.js, src/html-fragment.js,
// src/node-iterator.js): the cases of parsed-documents-cases.js, answered as Chrome answers them. DOMPurify, which Cesium 1.141
// bundles, uses all of it on every string it sanitizes. Run with `node tests/parsed-documents.test.mjs`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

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

runInThisContext(readFileSync(new URL("./parsed-documents-cases.js", import.meta.url), "utf8"));
const expected = JSON.parse(readFileSync(new URL("./parsed-documents.json", import.meta.url), "utf8"));
const answers = JSON.parse(JSON.stringify(globalThis.runCases()));
assert.deepEqual(Object.keys(answers), Object.keys(expected));
for (const name of Object.keys(expected)) assert.deepEqual(answers[name], expected[name], name);

console.log(`parsed-documents: ok (${Object.keys(expected).length} cases)`);
