// Comments in markup, and what HTML's tokenizer makes comments of (src/html-fragment.js, commentAt): what each markup comes
// back as from `innerHTML` in Chromium 155.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {}, createImage: () => ({}), createCanvas: () => ({ width: 0, height: 0, getContext: () => ({}), toDataURL: () => "data:," }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");

const cases = JSON.parse(readFileSync(new URL("./fixtures/html-comments-chromium.json", import.meta.url), "utf8"));
const wrong = [];
for (const [markup, expected] of cases) {
  const div = globalThis.document.createElement("div");
  div.innerHTML = markup;
  if (div.innerHTML !== expected) wrong.push(`${JSON.stringify(markup)}: ${JSON.stringify(div.innerHTML)}, not ${JSON.stringify(expected)}`);
}
assert.deepEqual(wrong, []);
console.log(`ok   ${cases.length} markups as Chromium reads them`);
