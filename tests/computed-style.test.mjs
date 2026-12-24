// getComputedStyle (src/computed-style.js) answers what Chromium 155 answers: what kind of object it is, each value of a
// list of declarations as it computes on an element and as a child has it, the whole of a score of pages' elements, and
// every property of an element that says nothing. fixtures/computed-style-probe.js asks both the same.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 720, windowHeight: 1280, screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  onWindowResize: () => {}, createImage: () => ({}),
  createCanvas: () => ({ width: 300, height: 150, toDataURL: () => "data:,", getContext() { return {}; } }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
document.createElement("canvas"); // the screen

const file = (name) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const probe = new Function(`${file("computed-style-probe.js")}; return probe;`)();
const ours = JSON.parse(JSON.stringify(probe(globalThis, document)));
const theirs = JSON.parse(file("computed-style-chromium.json"));

test("it is the object a browser's is", () => assert.deepEqual(ours.shape, theirs.shape));

test("a declared value computes as a browser's does, and a child has what it inherits", () => assert.deepEqual(ours.cases, theirs.cases));

theirs.pages.forEach((page, i) => test(`the element of page ${i}`, () => assert.deepEqual(ours.pages[i], page)));

test("every property has the value a browser starts it from", () => {
  // The names a browser answers "" for are at-rules' descriptors. The family is the browser's setting; the names below are of the prefixed logical properties, which the adapter has not.
  const absent = /^font$|^fontFamily$|^webkit(?:Border|Margin|Padding|Min|Max)?(?:After|Before|Start|End|Logical)|^webkitColumnBreak/;
  const kept = (values) => Object.fromEntries(Object.entries(values).filter(([key, value]) => !absent.test(key) && value !== ""));
  assert.deepEqual(kept(ours.initial), kept(theirs.initial));
});
