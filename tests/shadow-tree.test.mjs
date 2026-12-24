// Shadow trees (src/shadow-tree.js): what fixtures/shadow-tree-probe.js asks is answered as Chromium 155 answered it
// (fixtures/shadow-tree-chromium.json: the same script, in a page of its own at 1400 x 1400).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

class HostCanvas {
  constructor() { this.width = 300; this.height = 150; this._attributes = new Map(); }
  getContext() { return null; }
  toDataURL() { return "data:,"; }
  getAttribute(name) { return this._attributes.get(name) ?? null; }
  setAttribute(name, value) {
    this._attributes.set(name, String(value));
    if (name === "width" || name === "height") this[name] = Number(value);
  }
  removeAttribute(name) { this._attributes.delete(name); }
}
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 1400, windowHeight: 1400, screenWidth: 1400, screenHeight: 1400, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "windows", system: "x", language: "en", version: "1", screenWidth: 1400, screenHeight: 1400, pixelRatio: 1 }),
  onWindowResize: () => {}, createImage: () => ({}), createCanvas: () => new HostCanvas(),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
// The screen is the first canvas made once the page is ready; the probe's are others.
await new Promise((resolve) => setTimeout(resolve, 30));
globalThis.document.createElement("canvas");

const read = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const lines = await (0, eval)(`${read("shadow-tree-probe.js")}\nshadowTreeProbe()`);
const expected = JSON.parse(read("shadow-tree-chromium.json"));
const different = expected.map((line, i) => [line, lines[i]]).filter(([want, got]) => want !== got);
for (const [want, got] of different) console.log(`Chromium: ${want}\n adapter: ${got}`);
assert.equal(lines.length, expected.length);
assert.equal(different.length, 0, `${different.length} of ${expected.length} answers differ`);
console.log(`ok   ${expected.length} answers as Chromium's`);
