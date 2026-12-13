// A <script>'s `text`, and the script elements a page keeps data in. Run with `node tests/script-text.test.mjs`.
//
// Contract (HTML 4.12.1):
//  - `document.createElement("script")` is an HTMLScriptElement (and an HTMLElement); its `text` is its text content, and
//    setting it sets the content.
//  - A script of a type that is not JavaScript's (`<script id="vs" type="x-shader/x-vertex">`, `application/json`) parsed
//    from markup keeps its text raw -- `<`, `&&` and all -- readable by id as `.text` (mguinea's js13k games read their
//    shaders so) and is never run.
//  - `HTMLScriptElement.supports(type)` says which script types this adapter runs.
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

// The element and its text.
{
  const script = document.createElement("script");
  assert.ok(script instanceof HTMLScriptElement);
  assert.ok(script instanceof HTMLElement);
  assert.equal(script.tagName, "SCRIPT");
  assert.equal(script.text, "", "no text yet");
  script.text = "attribute vec2 p;";
  assert.equal(script.textContent, "attribute vec2 p;", "text is the text content");
  script.textContent = "void main() {}";
  assert.equal(script.text, "void main() {}", "and the text content is the text");
}

// Data blocks from markup: found by id, text raw, nothing run.
{
  globalThis.ran = false;
  document.head.insertAdjacentHTML("beforeend",
    '<script id="vs" type="x-shader/x-vertex">attribute vec2 p; void main() { if (p.x < 1.0 && p.y > 0.0) { gl_Position = vec4(p, 0., 1.); } }</script>' +
    '<script id="data" type="application/json">{"a": [1, 2, "<b>"]}</script>' +
    '<script id="code" type="text/plain">globalThis.ran = true;</script>');
  const vs = document.getElementById("vs");
  assert.ok(vs instanceof HTMLScriptElement, "a parsed script is an HTMLScriptElement");
  assert.equal(vs.type, "x-shader/x-vertex");
  assert.equal(vs.text, "attribute vec2 p; void main() { if (p.x < 1.0 && p.y > 0.0) { gl_Position = vec4(p, 0., 1.); } }");
  assert.deepEqual(JSON.parse(document.getElementById("data").text), { a: [1, 2, "<b>"] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(globalThis.ran, false, "a data block is not run");
  assert.equal(document.getElementsByTagName("script").length, 3);
}

// Clones are script elements with the text.
{
  const copy = document.getElementById("vs").cloneNode(true);
  assert.ok(copy instanceof HTMLScriptElement);
  assert.equal(copy.text, document.getElementById("vs").text);
}

// Which script types are run.
assert.equal(HTMLScriptElement.supports("classic"), true);
assert.equal(HTMLScriptElement.supports("module"), true);
assert.equal(HTMLScriptElement.supports("importmap"), false);
assert.equal(HTMLScriptElement.supports("x-shader/x-vertex"), false);

console.log("script text test passed");
