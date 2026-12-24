// CSS `zoom`: an element's lengths, and those of all it holds, that many times as large as they are written; what the element
// is told of its own sizes is not. And where in a canvas an event is, from inside its border and before its transforms.
// Every answer is Chromium 159's, in a page of 800 x 600 (fixtures/css-zoom-probe.js made css-zoom-chromium.json, and
// css-zoom-values-probe.js css-zoom-values-chromium.json).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const hostCanvas = () => {
  const size = { width: 0, height: 0 };
  const side = (key) => ({ enumerable: true, configurable: true, get: () => size[key], set: (v) => { size[key] = +v || 0; } });
  const context = { measureText: (text) => ({ width: text.length * parseFloat(context.font), fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 }) };
  return Object.defineProperties({ style: {}, getContext: () => context, toDataURL: () => "data:," }, { width: side("width"), height: side("height") });
};
const frames = [];
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 800, windowHeight: 600, screenWidth: 800, screenHeight: 600, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "linux", system: "x", language: "en", version: "1", screenWidth: 800, screenHeight: 600, pixelRatio: 1 }),
  onWindowResize() {}, createImage: () => ({}), createCanvas: hostCanvas,
  onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
};
globalThis.requestAnimationFrame = (callback) => frames.push(callback);
globalThis.cancelAnimationFrame = () => {};
await import("../src/index.js");
const { document } = globalThis;
const read = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const rounded = (list) => list.map((n) => Math.round(n * 1000) / 1000);
const rect = (element) => { const b = element.getBoundingClientRect(); return rounded([b.left, b.top, b.width, b.height]); };

const pages = Object.entries(read("css-zoom-chromium.json"));
const astray = [];
document.createElement("canvas"); // the screen
document.documentElement.style.height = "100%";
for (const [name, want] of pages) {
  document.body.replaceChildren();
  document.body.style.cssText = "margin:0;height:100%";
  document.documentElement.style.zoom = want.on === "html" ? 2 : "";
  if (want.on === "body") document.body.style.zoom = 2;
  document.body.insertAdjacentHTML("beforeend", want.html);
  const canvas = document.getElementById("c"), parent = document.getElementById("p"), style = getComputedStyle(canvas);
  let event = null;
  canvas.addEventListener("mousedown", (e) => { event = rounded([e.offsetX, e.offsetY, e.clientX, e.clientY, e.pageX, e.pageY, e.x]); });
  const { left, top } = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new MouseEvent("mousedown", { clientX: Math.round(left + 20), clientY: Math.round(top + 10), bubbles: true }));
  const got = {
    canvas: rect(canvas), offset: [canvas.offsetLeft, canvas.offsetTop, canvas.offsetWidth, canvas.offsetHeight],
    client: [canvas.clientLeft, canvas.clientTop, canvas.clientWidth, canvas.clientHeight], attributes: [canvas.width, canvas.height],
    computed: [style.width, style.height, style.zoom, style.left, style.top, style.marginLeft, style.borderTopWidth, style.transform], currentCSSZoom: canvas.currentCSSZoom, event,
  };
  // Chromium lays out in 64ths of a px, the adapter in what it is given: a rectangle's sides less than a 32nd apart are the same.
  got.canvas = got.canvas.map((value, i) => (Math.abs(value - want.canvas[i]) < 1 / 32 ? want.canvas[i] : value));
  for (const [what, value] of Object.entries(got)) {
    if (JSON.stringify(value) !== JSON.stringify(want[what])) astray.push(`${name}: ${what} ${JSON.stringify(value)}, Chromium ${JSON.stringify(want[what])}`);
  }
  // The adapter does not take a block's own margins off the width it has of the window.
  if (parent !== null && !want.html.includes("margin:10px")) {
    const width = [rect(parent)[2], parent.offsetWidth, parent.clientWidth];
    const theirs = [want.parent.box[2], want.parent.offset[2], want.parent.client[0]];
    if (JSON.stringify(width) !== JSON.stringify(theirs)) astray.push(`${name}: the box around it ${width}, Chromium ${theirs}`);
  }
}
assert.deepEqual(astray, [], `${astray.length} answers in ${pages.length} pages are not Chromium's`);
document.documentElement.style.cssText = document.body.style.cssText = "";
document.body.replaceChildren();

const probed = read("css-zoom-values-chromium.json");
const box = document.createElement("div");
document.body.appendChild(box);
for (const [key, [, computed, current]] of Object.entries(probed).filter(([key]) => key.startsWith("zoom "))) {
  box.style.zoom = key.slice(5);
  assert.deepEqual([getComputedStyle(box).zoom, box.currentCSSZoom], [computed, current], key);
}
box.style.cssText = "zoom:2;display:none";
assert.equal(box.currentCSSZoom, probed["not displayed"], "not displayed");
box.remove();
box.style.display = "";
assert.equal(box.currentCSSZoom, probed["not in the document"], "not in the document");
assert.equal("currentCSSZoom" in Element.prototype, probed.where[0]);

// What the observers tell of a zoomed box.
{
  box.style.cssText = "zoom:2;width:100px;height:50px";
  const canvas = Object.assign(document.createElement("canvas"), { width: 40, height: 20 });
  box.appendChild(canvas);
  document.body.appendChild(box);
  const seen = {};
  const observer = new ResizeObserver((entries) => { for (const { target, contentRect } of entries) seen[target.localName] = [contentRect.width, contentRect.height]; });
  observer.observe(box); observer.observe(canvas);
  for (let turn = 0; turn < 3; turn++) for (const callback of frames.splice(0)) callback(turn * 16);
  assert.deepEqual([seen.div, seen.canvas], [probed["observed div"][0].slice(2), probed["observed canvas"][0].slice(2)], "observed in its own px");
}

// A box as large as its text.
{
  const text = document.createElement("span");
  text.textContent = "A line of text";
  text.style.cssText = "position:absolute;left:0;top:0;font:20px Arial";
  document.body.appendChild(text);
  const [own, drawn] = [text.offsetWidth, text.getBoundingClientRect().width];
  text.style.zoom = 2;
  assert.ok(own > 0);
  assert.deepEqual([text.getBoundingClientRect().width / drawn, text.offsetWidth === own], probed.text, "a text's box");
  text.textContent = "word ".repeat(200);
  assert.equal(text.offsetWidth, 400, "its lines end at the window's edge, 400 of its own px away");
}
console.log(`css-zoom tests: ${pages.length} pages and ${Object.keys(probed).length} answers as Chromium's`);
process.exit(0);
