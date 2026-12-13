// A <script>'s `src` and `type` are attributes it reflects (HTML 4.12.1): the empty string when the attribute is absent,
// never undefined. Run with `node tests/script-src.test.mjs`.
//
// The Khronos WebGL conformance suite finds its own directory by walking `document.getElementsByTagName("script")` and
// reading `script.src.length` -- including the page's `<script id="vshader" type="x-shader/x-vertex">` blocks, which have no
// `src`: with `undefined` there it threw in `finishTest`, and a page that keeps a shader in a script element never finished.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  onError: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ getContext: () => ({}) }),
};

await import("../src/index.js");

// A script with no src has the empty one -- made by script, and parsed from markup.
{
  const made = document.createElement("script");
  assert.equal(made.src, "");
  assert.equal(made.type, "");
  const holder = document.createElement("div");
  holder.innerHTML = '<script id="vshader" type="x-shader/x-vertex">void main() {}</script>';
  const parsed = holder.querySelector("script");
  assert.equal(parsed.src, "", "a script parsed from markup without a src");
  assert.equal(parsed.type, "x-shader/x-vertex");
  assert.equal(parsed.src.length, 0, "what the suite reads");
}

// The property and the attribute are one.
{
  const script = document.createElement("script");
  script.setAttribute("src", "a/b.js");
  assert.equal(script.src, "a/b.js");
  assert.equal(script.getAttribute("src"), "a/b.js");
  script.removeAttribute("src");
  assert.equal(script.src, "", "removing the attribute empties the property");
  assert.equal(script.getAttribute("src"), null);
  script.type = "module";
  assert.equal(script.getAttribute("type"), "module", "the property writes the attribute");
  script.setAttribute("type", "text/plain");
  assert.equal(script.type, "text/plain");
  script.removeAttribute("type");
  assert.equal(script.type, "");
}

// A script element with a src still loads it (the property is what the loader reads).
{
  const read = [];
  globalThis.migo.getFileSystemManager = () => ({ readFileSync: (path) => { read.push(path); return "globalThis.__loaded = (globalThis.__loaded || 0) + 1;"; } });
  const script = document.createElement("script");
  script.src = "js/one.js";
  assert.equal(script.src, "js/one.js");
  document.body.appendChild(script);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(read, ["js/one.js"]);
  assert.equal(globalThis.__loaded, 1);
}

console.log("script-src tests: all passed");
