// A style sheet's conditional, layered, nested and property rules (src/cssom.js, src/css-supports.js, src/style-sheets.js) do
// what Chromium 155 has them do, and a script sees the same of them: fixtures/css-rules-probe.js asks both. A sheet Tailwind 4
// makes is all in `@layer` blocks and `@property` rules, Vite keeps a page's nested rules, and @supports is where a sheet has
// the height of a phone's screen; every rule in them was passed over.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const files = {};
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 720, windowHeight: 1280, screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "windows", system: "Windows 10", language: "en", version: "1.0.0", screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  onWindowResize: () => {}, createImage: () => ({}),
  createCanvas: () => ({ width: 300, height: 150, toDataURL: () => "data:,", getContext() { return {}; } }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
  getFileSystemManager: () => ({
    readFileSync(path) {
      if (!(path in files)) throw new Error("readFileSync:fail no such file or directory " + path);
      return files[path];
    },
  }),
};
await import("../src/index.js");

const file = (name) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const probe = new Function(`${file("css-rules-probe.js")}; return probe;`)();
const ours = JSON.parse(JSON.stringify(probe(globalThis, document)));
const theirs = JSON.parse(file("css-rules-chromium.json"));
for (const part of ["cases", "conditions", "pairs", "rules"]) test(part, () => assert.deepEqual(ours[part], theirs[part]));

test("an @import's sheet is read against the address of the sheet it is in, with its layer and conditions, and once in a circle", () => {
  Object.assign(files, {
    "css/main.css": "@import 'parts/a.css'; @import url(parts/b.css) layer(low); @import 'parts/c.css' (max-width: 1px); @import 'parts/d.css' supports(display: nope); @import 'missing.css'; #i { top: 5px }",
    "css/parts/a.css": "@import '../main.css'; #i { left: 1px; top: 1px }",
    "css/parts/b.css": "@supports (color: red) { #i { left: 2px !important; right: 2px } }",
    "css/parts/c.css": "#i { right: 3px }",
    "css/parts/d.css": "#i { bottom: 4px }",
  });
  const warned = [];
  const warn = console.warn;
  console.warn = (...args) => warned.push(args.join(" "));
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "css/main.css";
  document.head.appendChild(link);
  const div = document.createElement("div");
  div.id = "i";
  document.body.appendChild(div);
  const { left, top, right, bottom } = getComputedStyle(div);
  console.warn = warn;
  assert.deepEqual([left, top, right, bottom], ["2px", "5px", "2px", "auto"]);
  assert.equal(warned.length, 1);
  assert.match(warned[0], /missing\.css/);
  const [first] = link.sheet.cssRules;
  assert.equal(first.styleSheet.href, "https://game/css/parts/a.css");
  assert.equal(first.styleSheet.ownerRule, first);
  assert.equal(first.styleSheet.parentStyleSheet, link.sheet);
  assert.equal(first.styleSheet.cssRules[0].styleSheet, null, "one that is already being read");
  // An edit of it is seen.
  first.styleSheet.cssRules[1].style.bottom = "9px";
  assert.equal(getComputedStyle(div).bottom, "9px");
  link.remove();
  div.remove();
});
