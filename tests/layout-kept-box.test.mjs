// A canvas's laid-out box is kept between the queries that ask for it every frame (src/layout.js boxOf), and laid out
// again whenever something it was laid out from changes. Run with `node tests/layout-kept-box.test.mjs`.
//
// Contract: after each change below the box is the one a layout from scratch finds -- no query answers from a box that
// is stale:
//  - an ancestor's inline style, set the first time (a setter the adapter sees) and set again (a plain write it does not);
//  - its priority alone (setProperty(..., "important") against a style sheet's !important);
//  - an ancestor's classes or id set as properties, under a style sheet that selects by them;
//  - an attribute a style sheet selects by; a style sheet's text; a sheet added or removed;
//  - the canvas moved to another parent; the canvas's width or height; the window's size; the window's width and pixel
//    ratio a media query reads;
//  - the style of another item of its flex container, and of what is in that;
//  - a style sheet that selects by a sibling (`div + canvas`), which no kept box is trusted under.
// And a box handed out is the caller's: changing it changes nothing kept.

import assert from "node:assert/strict";

let size = [720, 1280];
const hostCanvas = () => ({ width: 300, height: 150, style: {}, getContext: () => ({}), toDataURL: () => "data:," });
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: size[0], windowHeight: size[1], screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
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

let failures = 0;
function check(name, fn) {
  try { fn(); console.log("ok -", name); }
  catch (e) { failures++; console.error("FAIL -", name, "\n   ", e.message); }
}

const sheet = document.createElement("style");
document.head.appendChild(sheet);
document.body.style.margin = "0";
const wrap = document.createElement("div");
document.body.appendChild(wrap);
const canvas = document.createElement("canvas");
canvas.width = 300;
canvas.height = 150;
wrap.appendChild(canvas);

// The box, asked twice: the second answer is the kept one.
const box = () => {
  const first = boxOf(canvas, size[0], size[1]);
  const again = boxOf(canvas, size[0], size[1]);
  assert.deepEqual(again, first, "asked again, the same box");
  return [first.left, first.top, first.width, first.height];
};

check("the first layout", () => assert.deepEqual(box(), [0, 0, 300, 150]));

check("an ancestor's inline style, set and then set again", () => {
  wrap.style.paddingLeft = "10px";
  assert.deepEqual(box(), [10, 0, 300, 150]);
  wrap.style.paddingLeft = "25px";
  assert.deepEqual(box(), [25, 0, 300, 150]);
  wrap.style.paddingLeft = "";
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("the canvas's own inline style, set again", () => {
  canvas.style.width = "100px";
  assert.deepEqual(box(), [0, 0, 100, 50]);
  canvas.style.width = "200px";
  assert.deepEqual(box(), [0, 0, 200, 100]);
  canvas.style.width = "";
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("a priority alone", () => {
  sheet.textContent = "div { padding-top: 7px !important }";
  wrap.style.paddingTop = "40px";
  assert.deepEqual(box(), [0, 7, 300, 150], "the sheet's !important wins over a normal inline value");
  wrap.style.setProperty("padding-top", "40px", "important");
  assert.deepEqual(box(), [0, 40, 300, 150], "the inline !important wins");
  wrap.style.setProperty("padding-top", "40px", "");
  assert.deepEqual(box(), [0, 7, 300, 150]);
  wrap.style.removeProperty("padding-top");
  sheet.textContent = "";
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("classes and an id set as properties, a style sheet selecting by them", () => {
  sheet.textContent = ".wide { padding-left: 50px } #far { padding-top: 60px }";
  assert.deepEqual(box(), [0, 0, 300, 150]);
  wrap.className = "wide";
  assert.deepEqual(box(), [50, 0, 300, 150]);
  wrap.id = "far";
  assert.deepEqual(box(), [50, 60, 300, 150]);
  wrap.className = "";
  wrap.id = "";
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("an attribute a style sheet selects by", () => {
  sheet.textContent = "[data-state=open] { padding-left: 33px }";
  wrap.setAttribute("data-state", "open");
  assert.deepEqual(box(), [33, 0, 300, 150]);
  wrap.setAttribute("data-state", "closed");
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("a style sheet's text; a sheet added and removed", () => {
  sheet.textContent = "body { padding-left: 11px }";
  assert.deepEqual(box(), [11, 0, 300, 150]);
  const another = document.createElement("style");
  another.textContent = "body { padding-top: 12px }";
  document.head.appendChild(another);
  assert.deepEqual(box(), [11, 12, 300, 150]);
  document.head.removeChild(another);
  sheet.textContent = "";
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("the canvas moved to another parent, and back", () => {
  const other = document.createElement("div");
  other.style.paddingLeft = "70px";
  document.body.appendChild(other);
  other.appendChild(canvas);
  assert.deepEqual(box(), [70, 0, 300, 150]);
  wrap.appendChild(canvas);
  document.body.removeChild(other);
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("the canvas's size", () => {
  canvas.width = 400;
  assert.deepEqual(box(), [0, 0, 400, 150]);
  canvas.height = 100;
  assert.deepEqual(box(), [0, 0, 400, 100]);
  canvas.width = 300;
  canvas.height = 150;
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("the window's size", () => {
  canvas.style.width = "50%";
  assert.deepEqual(box(), [0, 0, 360, 180]);
  size = [600, 1000];
  assert.deepEqual(box(), [0, 0, 300, 150]);
  size = [720, 1280];
  canvas.style.width = "";
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("the window a media query reads, and its pixel ratio", () => {
  sheet.textContent = "@media (max-width: 500px) { body { padding-left: 5px } } @media (min-resolution: 2dppx) { body { padding-top: 6px } }";
  assert.deepEqual(box(), [0, 0, 300, 150]);
  const { innerWidth, devicePixelRatio } = globalThis;
  globalThis.innerWidth = 480;
  assert.deepEqual(box(), [5, 0, 300, 150], "a window 480 wide, the layout's size unchanged");
  globalThis.innerWidth = innerWidth;
  assert.deepEqual(box(), [0, 0, 300, 150]);
  globalThis.devicePixelRatio = 2;
  assert.deepEqual(box(), [0, 6, 300, 150]);
  globalThis.devicePixelRatio = devicePixelRatio;
  sheet.textContent = "";
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("a style sheet that selects by a sibling", () => {
  sheet.textContent = "p + canvas { margin-left: 44px }";
  assert.deepEqual(box(), [0, 0, 300, 150]);
  const p = document.createElement("p");
  p.style.display = "none";
  wrap.insertBefore(p, canvas);
  assert.deepEqual(box(), [44, 0, 300, 150]);
  wrap.removeChild(p);
  assert.deepEqual(box(), [0, 0, 300, 150]);
  // The sibling's classes, set as a property: neither the tree nor an attribute moved, and the canvas's ancestors are
  // as they were.
  sheet.textContent = "p.near + canvas { margin-left: 45px }";
  const q = document.createElement("p");
  q.style.display = "none";
  wrap.insertBefore(q, canvas);
  assert.deepEqual(box(), [0, 0, 300, 150]);
  q.className = "near";
  assert.deepEqual(box(), [45, 0, 300, 150]);
  q.className = "";
  assert.deepEqual(box(), [0, 0, 300, 150]);
  wrap.removeChild(q);
  sheet.textContent = "";
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("a box handed out is the caller's", () => {
  const handed = boxOf(canvas, size[0], size[1]);
  handed.left = 999;
  handed.width = -1;
  assert.deepEqual(box(), [0, 0, 300, 150]);
});

check("another item of its flex container, set the first time and again, and what is in it", () => {
  const row = document.createElement("div");
  row.style.cssText = "display:flex;width:700px";
  const side = document.createElement("div");
  const inside = document.createElement("div");
  side.appendChild(inside);
  const held = canvas.parentNode;
  const before = canvas.nextSibling;
  row.appendChild(side);
  row.appendChild(canvas);
  document.body.appendChild(row);
  const { left } = boxOf(canvas, size[0], size[1]);
  const moved = () => box()[0] - left;
  side.style.width = "100px";
  assert.equal(moved(), 100);
  side.style.width = "140px";
  assert.equal(moved(), 140);
  side.style.width = "";
  inside.style.width = "30px";
  assert.equal(moved(), 30);
  inside.style.width = "50px";
  assert.equal(moved(), 50);
  held.insertBefore(canvas, before);
  document.body.removeChild(row);
});

if (failures) { console.error(`${failures} failed`); process.exit(1); }
console.log("layout-kept-box tests: all passed");
