// The box a page's CSS gives an element, as a page reads it: getComputedStyle's resolved values, getBoundingClientRect,
// client* and offset* (src/computed-style.js, src/layout.js usedEdges, src/canvas.js). The answers are Chromium 155's for
// this page in a 720 x 1280 window.
import test from "node:test";
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 720, windowHeight: 1280, screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  onWindowResize: () => {}, createImage: () => ({}),
  createCanvas: () => ({ width: 300, height: 150, toDataURL: () => "data:,", getContext() { return {}; } }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
const { document } = globalThis;

const CSS = `
  body{margin:0}
  #a{border:1px solid black}
  #b{padding:10px;border:5px solid red;width:200px;height:100px}
  #c{padding:10px;border:5px solid red;width:200px;height:100px;box-sizing:border-box}
  #d{display:block;margin:0 auto;border:2px solid;width:300px}
  #e{position:absolute;left:10px;top:20px;padding:5% 1em;font-size:20px;box-sizing:border-box;width:50%;height:40vh}
  #f{padding:0;margin:0;display:none;width:50%}
  .p{padding:20px;margin:1em;border:medium dashed;width:400px;height:300px}
  #g{padding:10%;margin:10%;width:100%;box-sizing:border-box}
  .x{display:flex;width:500px;height:200px}
  #h{border:3px solid;transform:scale(2);width:50px;height:40px}
  #i{border-width:medium}
`;
const CHROMIUM = {
  a: {"display": "inline", "width": "300px", "height": "200px", "padding": "0px", "paddingTop": "0px", "paddingLeft": "0px", "margin": "0px", "marginLeft": "0px", "borderWidth": "1px", "borderLeftWidth": "1px", "borderLeftStyle": "solid", "minWidth": "0px", "maxWidth": "none", "overflow": "clip", "boxSizing": "content-box", "left": 0, "size": [302, 202], "sizes": [300, 200, 302, 202, 1, 1]},
  b: {"display": "inline", "width": "200px", "height": "100px", "padding": "10px", "paddingTop": "10px", "paddingLeft": "10px", "margin": "0px", "marginLeft": "0px", "borderWidth": "5px", "borderLeftWidth": "5px", "borderLeftStyle": "solid", "minWidth": "0px", "maxWidth": "none", "overflow": "clip", "boxSizing": "content-box", "left": 0, "size": [230, 130], "sizes": [220, 120, 230, 130, 5, 5]},
  c: {"display": "inline", "width": "200px", "height": "100px", "padding": "10px", "paddingTop": "10px", "paddingLeft": "10px", "margin": "0px", "marginLeft": "0px", "borderWidth": "5px", "borderLeftWidth": "5px", "borderLeftStyle": "solid", "minWidth": "0px", "maxWidth": "none", "overflow": "clip", "boxSizing": "border-box", "left": 0, "size": [200, 100], "sizes": [190, 90, 200, 100, 5, 5]},
  d: {"display": "block", "width": "300px", "height": "150px", "padding": "0px", "paddingTop": "0px", "paddingLeft": "0px", "margin": "0px 208px", "marginLeft": "208px", "borderWidth": "2px", "borderLeftWidth": "2px", "borderLeftStyle": "solid", "minWidth": "0px", "maxWidth": "none", "overflow": "clip", "boxSizing": "content-box", "left": 208, "size": [304, 154], "sizes": [300, 150, 304, 154, 2, 2]},
  e: {"display": "block", "width": "360px", "height": "512px", "padding": "36px 20px", "paddingTop": "36px", "paddingLeft": "20px", "margin": "0px", "marginLeft": "0px", "borderWidth": "0px", "borderLeftWidth": "0px", "borderLeftStyle": "none", "minWidth": "0px", "maxWidth": "none", "overflow": "clip", "boxSizing": "border-box", "left": 10, "size": [360, 512], "sizes": [360, 512, 360, 512, 0, 0]},
  f: {"display": "none", "width": "50%", "height": "auto", "padding": "0px", "paddingTop": "0px", "paddingLeft": "0px", "margin": "0px", "marginLeft": "0px", "borderWidth": "0px", "borderLeftWidth": "0px", "borderLeftStyle": "none", "minWidth": "0px", "maxWidth": "none", "overflow": "clip", "boxSizing": "content-box", "left": 0, "size": [0, 0], "sizes": [0, 0, 0, 0, 0, 0]},
  g: {"display": "inline", "width": "400px", "height": "400px", "padding": "40px", "paddingTop": "40px", "paddingLeft": "40px", "margin": "40px", "marginLeft": "40px", "borderWidth": "0px", "borderLeftWidth": "0px", "borderLeftStyle": "none", "minWidth": "0px", "maxWidth": "none", "overflow": "clip", "boxSizing": "border-box", "left": 79, "size": [400, 400], "sizes": [400, 400, 400, 400, 0, 0]},
  h: {"display": "block", "width": "50px", "height": "40px", "padding": "0px", "paddingTop": "0px", "paddingLeft": "0px", "margin": "0px", "marginLeft": "0px", "borderWidth": "3px", "borderLeftWidth": "3px", "borderLeftStyle": "solid", "minWidth": "auto", "maxWidth": "none", "overflow": "clip", "boxSizing": "content-box", "left": -28, "size": [112, 92], "sizes": [50, 40, 56, 46, 3, 3]},
  i: {"display": "inline", "width": "300px", "height": "150px", "padding": "0px", "paddingTop": "0px", "paddingLeft": "0px", "margin": "0px", "marginLeft": "0px", "borderWidth": "0px", "borderLeftWidth": "0px", "borderLeftStyle": "none", "minWidth": "0px", "maxWidth": "none", "overflow": "clip", "boxSizing": "content-box", "left": 0, "size": [300, 150], "sizes": [300, 150, 300, 150, 0, 0]},
  p: {"display": "block", "width": "400px", "height": "300px", "padding": "20px", "paddingTop": "20px", "paddingLeft": "20px", "margin": "16px", "marginLeft": "16px", "borderWidth": "3px", "borderLeftWidth": "3px", "borderLeftStyle": "dashed", "minWidth": "0px", "maxWidth": "none", "overflow": "visible", "boxSizing": "content-box", "left": 16, "size": [446, 346], "sizes": [440, 340, 446, 346, 3, 3]},
  x: {"display": "flex", "width": "500px", "height": "200px", "padding": "0px", "paddingTop": "0px", "paddingLeft": "0px", "margin": "0px", "marginLeft": "0px", "borderWidth": "0px", "borderLeftWidth": "0px", "borderLeftStyle": "none", "minWidth": "0px", "maxWidth": "none", "overflow": "visible", "boxSizing": "content-box", "left": 0, "size": [500, 200], "sizes": [500, 200, 500, 200, 0, 0]},
};
// tag, id, parent, width, height
const PAGE = [
  ["canvas", "a", "div", 300, 200], ["canvas", "b", "div"], ["canvas", "c", "div"], ["canvas", "d", "div", 600, 300],
  ["canvas", "e", "body"], ["canvas", "f", "body"], ["canvas", "g", "p", 100, 100], ["canvas", "h", "x"], ["canvas", "i", "body"],
];

const sheet = document.createElement("style");
sheet.textContent = CSS;
document.head.appendChild(sheet);
const elements = {};
for (const [id, className] of [["p", "p"], ["x", "x"]]) {
  const div = document.createElement("div");
  div.id = id;
  div.className = className;
  document.body.appendChild(elements[id] = div);
}
document.createElement("canvas"); // the screen, which fills the window
for (const [tag, id, parent, width, height] of PAGE) {
  const canvas = document.createElement(tag);
  canvas.id = id;
  if (width) { canvas.width = width; canvas.height = height; }
  const holder = elements[parent] ?? (parent === "body" ? document.body : document.body.appendChild(document.createElement("div")));
  holder.appendChild(canvas);
  elements[id] = canvas;
}

for (const [id, expected] of Object.entries(CHROMIUM)) {
  test(`#${id}'s computed style and its box are Chromium's`, () => {
    const element = elements[id];
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const answer = {};
    for (const name of Object.keys(expected)) answer[name] = style[name];
    answer.left = Math.round(rect.left * 100) / 100;
    answer.size = [rect.width, rect.height].map((v) => Math.round(v * 100) / 100);
    answer.sizes = [element.clientWidth, element.clientHeight, element.offsetWidth, element.offsetHeight, element.clientLeft, element.clientTop];
    assert.deepEqual(answer, expected);
  });
}

test("a length written without a unit, or in any other, computes to px", () => {
  const canvas = elements.i;
  canvas.style.padding = "0";
  assert.equal(getComputedStyle(canvas).getPropertyValue("padding-left"), "0px");
  canvas.style.paddingLeft = "2vw";
  assert.equal(getComputedStyle(canvas).paddingLeft, "14.3906px");
  canvas.style.padding = "";
});

test("a margin of auto is what it left beside the box", () => {
  const div = document.createElement("div");
  div.style.cssText = "width: 200px; margin: 0 auto";
  document.body.appendChild(div);
  assert.equal(getComputedStyle(div).marginLeft, "260px");
  assert.equal(getComputedStyle(div).marginRight, "260px");
  assert.equal(getComputedStyle(div).marginTop, "0px");
  div.remove();
});
