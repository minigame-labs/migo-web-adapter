// A canvas is laid out where CSS puts it in its document, inside each of its ancestors (src/layout.js). Each case of
// fixtures/canvas-layout-chromium.json is a page -- a style sheet and a body -- with the box Chromium 159 gives its canvas
// in a 720 x 1280 window (headless, device pixel ratio 1, no-quirks mode): the canvas's content box, in CSS pixels of the
// window, transformed -- and, for a page with a `probe`, the clientWidth and clientHeight of the element it selects. The
// adapter lays each page out and must find the same box. Six and Seven (js13k 2026), a canvas
// centred by its body's flexbox, was drawn at the window's corner.
import assert from "node:assert/strict";
import fs from "node:fs";

// A size is a number, whatever it is set to, as the runtime's canvas has it.
const hostCanvas = () => {
  const size = { width: 0, height: 0 };
  const side = (key) => ({ enumerable: true, configurable: true, get: () => size[key], set: (v) => { size[key] = +v || 0; } });
  return Object.defineProperties({ style: {}, getContext: () => ({}), toDataURL: () => "data:," }, { width: side("width"), height: side("height") });
};
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 720, windowHeight: 1280, screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: hostCanvas,
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
await import("../src/index.js");
const { boxOf } = await import("../src/layout.js");
const { document } = globalThis;

const cases = JSON.parse(fs.readFileSync(new URL("./fixtures/canvas-layout-chromium.json", import.meta.url), "utf8"));
let failed = 0;
const offsetOf = (element) => {
  const parent = element.offsetParent;
  return [element.offsetLeft, element.offsetTop, parent && (parent.id ? `#${parent.id}` : parent.tagName)];
};
for (const { name, style, body, rect, probe, size, offset, probeOffset } of cases) {
  for (const old of [...document.head.childNodes]) if (old.tagName === "STYLE") document.head.removeChild(old);
  for (const old of [...document.body.childNodes]) document.body.removeChild(old);
  const sheet = document.createElement("style");
  sheet.textContent = style;
  document.head.appendChild(sheet);
  document.body.insertAdjacentHTML("beforeend", body);
  const canvas = document.body.querySelector("canvas");
  const box = boxOf(canvas, 720, 1280);
  const got = [box.left, box.top, box.width, box.height].map((v) => Math.round(v * 100) / 100);
  if (size) {
    const element = document.querySelector(probe);
    got.push(element.clientWidth, element.clientHeight);
    rect.push(...size);
  }
  // `offsetLeft`, `offsetTop` and `offsetParent`, of the canvas and of the probed element.
  const near = (own, theirs) => own[2] === theirs[2] && Math.abs(own[0] - theirs[0]) <= 1 && Math.abs(own[1] - theirs[1]) <= 1;
  const offsets = [[offsetOf(canvas), offset], ...(probeOffset ? [[offsetOf(document.querySelector(probe)), probeOffset]] : [])];
  const astray = offsets.filter(([own, theirs]) => !near(own, theirs));
  if (astray.length > 0) {
    failed++;
    for (const [own, theirs] of astray) console.log(`FAIL ${name}: offsets, Chromium ${JSON.stringify(theirs)}, the adapter ${JSON.stringify(own)}`);
  }
  const close = got.every((v, i) => Math.abs(v - rect[i]) <= 0.5);
  if (!close) {
    failed++;
    console.log(`FAIL ${name}: Chromium ${JSON.stringify(rect)}, the adapter ${JSON.stringify(got)}`);
  } else {
    console.log(`ok   ${name}`);
  }
}
assert.equal(failed, 0, `${failed} of ${cases.length} pages laid out otherwise than Chromium`);
console.log("canvas-layout tests: all passed");
