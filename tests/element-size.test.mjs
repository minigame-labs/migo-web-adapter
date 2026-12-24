// An element whose style gives it a size has that size (src/layout.js's givenBox): an engine that makes its canvas for a
// container asks the container's clientWidth and clientHeight. The expected numbers are Chrome 155's, in a 720 x 1280 window.
import assert from "node:assert/strict";

const window = { windowWidth: 720, windowHeight: 1280, screenWidth: 720, screenHeight: 1280, pixelRatio: 1 };
globalThis.migo = {
  getWindowInfo: () => window, getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", ...window }),
  onWindowResize: () => {}, createImage: () => ({}), createCanvas: () => ({ width: 0, height: 0, getContext: () => null }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
const { document } = globalThis;

const measure = (element) => {
  const r = element.getBoundingClientRect();
  return [element.clientWidth, element.clientHeight, element.offsetWidth, element.offsetHeight, r.left, r.top, r.width, r.height];
};

// [<body style>, markup, [clientWidth, clientHeight, offsetWidth, offsetHeight, left, top, width, height] of #e]
const cases = [
  ["margin:0", "<div id=e style='width:920px;height:680px'></div>", [920, 680, 920, 680, 0, 0, 920, 680]],
  ["margin:0", "<div id=e style='width:300px;height:200px;margin:0 auto;border:3px solid;padding:5px'></div>", [310, 210, 316, 216, 202, 0, 316, 216]],
  ["margin:0", "<div id=e style='box-sizing:border-box;width:300px;height:200px;border:3px solid;padding:5px'></div>", [294, 194, 300, 200, 0, 0, 300, 200]],
  ["margin:0", "<div style='width:400px;height:300px;position:relative'><div id=e style='position:absolute;left:10px;right:20px;top:5px;bottom:5px'></div></div>", [370, 290, 370, 290, 10, 5, 370, 290]],
  ["margin:0", "<div style='width:400px;height:300px'><div id=e style='height:100%'></div></div>", [400, 300, 400, 300, 0, 0, 400, 300]],
  ["margin:0", "<div style='max-width:500px;margin:auto'><div id=e style='height:50vh'></div></div>", [500, 640, 500, 640, 110, 0, 500, 640]],
  ["margin:0", "<div style='display:flex;width:400px;height:300px'><div id=e style='width:600px;height:50px'></div></div>", [400, 50, 400, 50, 0, 0, 400, 50]],
  ["margin:0", "<div style='display:flex;justify-content:center;align-items:center;width:400px;height:300px'><div id=e style='width:100px;height:50px'></div></div>", [100, 50, 100, 50, 150, 125, 100, 50]],
  ["", "<div id=e style='width:50%;height:100px'></div>", [352, 100, 352, 100, 8, 8, 352, 100]],
  ["", "<div id=e style='width:100%;height:100px'></div>", [704, 100, 704, 100, 8, 8, 704, 100]],
  ["margin:0", "<div id=e style='position:fixed;inset:0'></div>", [720, 1280, 720, 1280, 0, 0, 720, 1280]],
  ["margin:0", "<div id=e style='position:absolute;left:50%;top:50%;width:200px;height:100px;transform:translate(-50%,-50%)'></div>", [200, 100, 200, 100, 260, 590, 200, 100]],
  ["margin:0", "<div id=e style='width:80vw;max-width:400px;min-height:100px;height:10px'></div>", [400, 100, 400, 100, 0, 0, 400, 100]],
  ["margin:0", "<div style='width:400px;padding:20px'><div id=e style='height:30px'></div></div>", [400, 30, 400, 30, 20, 20, 400, 30]],
  ["margin:0", "<div style='float:left;width:300px;height:10px'><div id=e style='width:50%;height:30px'></div></div>", [150, 30, 150, 30, 0, 0, 150, 30]],
  ["margin:0", "<div style='width:400px;display:inline-block'><div id=e style='height:30px;margin:5px'></div></div>", [390, 30, 390, 30, 5, 5, 390, 30]],
];
for (const [body, html, expected] of cases) {
  document.body.setAttribute("style", body);
  document.body.innerHTML = html;
  assert.deepEqual(measure(document.querySelector("#e")), expected, html);
}

// What the style leaves to the contents is the window's, as the adapter lays none out; so are <body> and an element in no document.
document.body.setAttribute("style", "margin:0");
document.body.innerHTML = "<div id=e></div><div id=w style='width:200px'></div><div style='padding:0 9px'><div id=f style='float:left;height:30px'></div></div>";
assert.deepEqual(measure(document.querySelector("#e")).slice(0, 4), [720, 1280, 720, 1280]);
assert.deepEqual(measure(document.querySelector("#w")).slice(0, 4), [200, 1280, 200, 1280]);
assert.deepEqual(measure(document.querySelector("#f")).slice(0, 4), [720, 30, 720, 30], "a width that shrinks to the contents");
assert.deepEqual([document.body.clientWidth, document.body.clientHeight], [720, 1280]);
const loose = document.createElement("div");
loose.style.width = "10px";
assert.equal(loose.clientWidth, 720);

// The size follows the style, a style sheet's too.
const box = document.querySelector("#w");
box.style.width = "300px";
assert.equal(box.clientWidth, 300);
const sheet = document.createElement("style");
sheet.textContent = "#openfl-content { width: 920px; height: 680px }";
document.head.appendChild(sheet);
document.body.innerHTML = "<div id='openfl-content'></div>";
const content = document.getElementById("openfl-content");
assert.deepEqual([content.clientWidth, content.clientHeight], [920, 680]);

console.log("element-size: ok");
