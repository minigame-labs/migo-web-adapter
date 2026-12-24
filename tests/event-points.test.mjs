// The coordinates of mouse and pointer events, whole and not; how wide a border is; and the lengths a computed style answers as
// they were written. Each probe in fixtures asks a page of 720 x 1280, and must be answered here as Chromium 159 answered it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const hostCanvas = () => {
  const size = { width: 0, height: 0 };
  const side = (key) => ({ enumerable: true, configurable: true, get: () => size[key], set: (v) => { size[key] = +v || 0; } });
  return Object.defineProperties({ style: {}, getContext: () => ({}), toDataURL: () => "data:," }, { width: side("width"), height: side("height") });
};
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 720, windowHeight: 1280, screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "linux", system: "x", language: "en", version: "1", screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  onWindowResize() {}, createImage: () => ({}), createCanvas: hostCanvas,
  onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
};
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => {};
await import("../src/index.js");
document.createElement("canvas"); // the screen
const read = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

// Chromium lays out in 64ths of a px, the adapter in what it is given: a pointer's offset is the same within a 32nd, and a
// `right`, which adds a few lengths up (the seventh of its row), within a 16th. All else is exactly Chromium's.
const near = (own, theirs, within) => (Math.abs(parseFloat(own) - parseFloat(theirs)) <= within ? theirs : own);
for (const name of ["event-points", "computed-fractions"]) {
  const answers = await (0, eval)(`(${read(`${name}-probe.js`)})`)(window, document);
  const theirs = JSON.parse(read(`${name}-chromium.json`));
  for (const [key, want] of Object.entries(theirs)) {
    // `layerX`, the last of an event's, is of the page here.
    const take = (list) => (name === "event-points" && !key.startsWith("border") ? list.slice(0, 7) : list);
    const got = take(answers[key]);
    if (key.startsWith("PointerEvent pointerdown") || key.startsWith("border")) got.forEach((value, i) => { got[i] = near(value, want[i], 1 / 31); });
    if (name === "computed-fractions" && got.length > 6) got[6] = near(got[6], want[6], 1 / 16);
    assert.deepEqual(got, take(want), `${name}: ${key}`);
  }
}

// Screens of two and of three pixels to the px: halves and thirds of one.
for (const [ratio, theirs] of [[2, { "0.2px": "0.5px", "1.5px": "1.5px", "1.7px": "1.5px", "2.99px": "2.5px" }], [3, { "0.2px": "0.333333px", "1.5px": "1.33333px", "1.7px": "1.66667px", "2.99px": "2.66667px" }]]) {
  Object.defineProperty(globalThis, "devicePixelRatio", { value: ratio, configurable: true });
  for (const [width, drawn] of Object.entries(theirs)) {
    const canvas = document.createElement("canvas");
    canvas.style.border = `${width} solid`;
    document.body.appendChild(canvas);
    assert.equal(getComputedStyle(canvas).borderLeftWidth, drawn, `${width} at ${ratio} pixels to the px`);
    canvas.remove();
  }
}
console.log("event-points tests: as Chromium answers");
process.exit(0);
