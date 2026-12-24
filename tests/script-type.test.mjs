// What a <script> is, as HTML's "prepare the script element" decides it. Run with `node tests/script-type.test.mjs`.
//
// A script's type is its `type` attribute; with none, its `language` attribute as "text/" + the value; with neither, or an
// empty one, JavaScript. The Khronos WebGL conformance suite's programs/program-infolog keeps its shaders in
// `<script id="vertexShader" language="x-shader/x-vertex">`: text/x-shader/x-vertex, a data block a browser never runs, read by
// id with `.text`. The adapter ran any script with a `src` that was not a module as JavaScript, and the page builder any one
// whose `type` was not set.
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
const { scriptKind, runInlineScript } = await import("../src/element.js");

const script = (attributes) => {
  const node = document.createElement("script");
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};

// Each way a script is classic, a module, or a data block.
for (const [attributes, kind] of [
  [{}, "classic"],
  [{ type: "" }, "classic"],
  [{ type: "  " }, "classic"],
  [{ type: "text/javascript" }, "classic"],
  [{ type: "TEXT/JavaScript; charset=utf-8" }, "classic"],
  [{ type: "application/x-javascript" }, "classic"],
  [{ type: "text/jscript" }, "classic"],
  [{ type: "text/javascript1.5" }, "classic"],
  [{ type: "module" }, "module"],
  [{ type: " Module " }, "module"],
  [{ type: "x-shader/x-vertex" }, null],
  [{ type: "text/plain" }, null],
  [{ type: "application/json" }, null],
  [{ type: "text/babel" }, null],
  [{ language: "x-shader/x-vertex" }, null],
  [{ language: "javascript" }, "classic"],
  [{ language: "JavaScript1.2" }, "classic"],
  [{ language: "" }, "classic"],
  // the type attribute wins over the language one, whatever either says
  [{ type: "text/javascript", language: "x-shader/x-vertex" }, "classic"],
  [{ type: "x-shader/x-fragment", language: "javascript" }, null],
  [{ type: "", language: "x-shader/x-fragment" }, "classic"],
  // the copy for browsers without modules, which this one is not; a module script has no such attribute
  [{ nomodule: "" }, null],
  [{ nomodule: "", type: "text/javascript" }, null],
  [{ nomodule: "", type: "module" }, "module"],
]) {
  assert.equal(scriptKind(script(attributes)), kind, JSON.stringify(attributes));
}

// `noModule` is on the interface, where a page looks to know whether modules run (Construct 3's support check), and reflects
// the attribute.
{
  assert.ok("noModule" in HTMLScriptElement.prototype);
  const node = script({});
  assert.equal(node.noModule, false);
  node.noModule = true;
  assert.equal(node.getAttribute("nomodule"), "");
  assert.equal(scriptKind(node), null);
  node.removeAttribute("nomodule");
  assert.equal(node.noModule, false);
}

// A data block with a src is not loaded; a classic one still is.
{
  const read = [];
  globalThis.migo.getFileSystemManager = () => ({ readFileSync: (path) => { read.push(path); return "globalThis.__ran = (globalThis.__ran || []).concat(" + JSON.stringify(path) + ");"; } });
  for (const [attributes, path] of [
    [{ type: "x-shader/x-fragment" }, "data/shader.glsl"],
    [{ language: "x-shader/x-vertex" }, "data/legacy.glsl"],
    [{ type: "text/plain" }, "data/notes.txt"],
    [{ type: "text/javascript; charset=utf-8" }, "js/two.js"],
    [{}, "js/three.js"],
  ]) {
    const node = script({ ...attributes, src: path });
    document.body.appendChild(node);
  }
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(read, ["js/two.js", "js/three.js"], "only the scripts a browser runs are read");
  assert.deepEqual(globalThis.__ran, ["js/two.js", "js/three.js"]);
}

// The file a script and a style sheet name is their URL's path, its escapes decoded: a page GameMaker exports names its game
// `html5game/Celeste%20Classic.js?YPYXB=1955931523`. The file was looked for by the escaped name.
{
  const read = [];
  globalThis.migo.getFileSystemManager = () => ({ readFileSync: (path) => { read.push(path); return ""; } });
  document.body.appendChild(script({ src: "html5game/Celeste%20Classic.js?YPYXB=1955931523#x%20y" }));
  document.body.appendChild(script({ src: "100%.js" }));
  const sheet = document.createElement("link");
  sheet.setAttribute("rel", "stylesheet");
  sheet.setAttribute("href", "my%20style.css?v=1");
  document.head.appendChild(sheet);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(read.sort(), ["100%.js", "html5game/Celeste Classic.js", "my style.css"], "a % that is no escape stays");
}

// A data block is not changed into a script by being given a type later: it was not started when it was inserted. One that
// is inserted again with a type that runs, is.
{
  const read = [];
  globalThis.migo.getFileSystemManager = () => ({ readFileSync: (path) => { read.push(path); return ""; } });
  const node = script({ type: "x-shader/x-vertex", src: "data/again.js" });
  document.body.appendChild(node);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(read, []);
  node.setAttribute("type", "text/javascript");
  node.remove();
  document.body.appendChild(node);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(read, ["data/again.js"], "inserted again as a classic script, it runs");
}

// An inline script the parser has built (document.write's) runs only when it is a classic one.
{
  globalThis.__inline = [];
  for (const [attributes, expected] of [
    [{}, true],
    [{ type: "text/javascript" }, true],
    [{ type: "x-shader/x-vertex" }, false],
    [{ language: "x-shader/x-fragment" }, false],
    [{ type: "module" }, false],
  ]) {
    const node = script(attributes);
    node.textContent = "globalThis.__inline.push(1);";
    const before = globalThis.__inline.length;
    runInlineScript(node);
    assert.equal(globalThis.__inline.length - before, expected ? 1 : 0, JSON.stringify(attributes));
  }
}

console.log("script-type ok");
