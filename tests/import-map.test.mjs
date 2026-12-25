// `<script type="importmap">` (src/element.js): its text goes to the runtime's loader with the document's URL
// (`Symbol.for("migo.addImportMap")`), before the modules that need it run. Run with `node tests/import-map.test.mjs`.
import assert from "node:assert/strict";

const maps = [];
globalThis[Symbol.for("migo.addImportMap")] = (text, base) => {
  JSON.parse(text);
  maps.push([text, base]);
};
const reported = [];
globalThis.reportError = (error) => reported.push(error);
globalThis.migo = {};
const { default: document } = await import("../src/document.js");
const { HTMLScriptElement } = await import("../src/element.js");
globalThis.document = document;
const { setDocumentBase } = await import("../src/origin.js");
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const map = (fill) => {
  const node = document.createElement("script");
  node.type = "importmap";
  node.events = [];
  node.onload = () => node.events.push("load");
  node.onerror = () => node.events.push("error");
  fill(node);
  document.head.appendChild(node);
  return node;
};

const three = '{"imports": {"three": "./libs/three.module.js"}}';
setDocumentBase("/examples/");
{
  const node = map((script) => { script.textContent = three; });
  assert.deepEqual(maps, [[three, "https://game/examples/"]], "taken as it is put in the document, by the document's URL");
  document.body.appendChild(node);
  await settle();
  assert.equal(maps.length, 1, "once");
  assert.deepEqual(node.events, [], "no load or error of its own");
}

// The type is matched in any case, as `module` is.
map((script) => { script.setAttribute("type", "ImportMap"); script.textContent = "{}"; });
assert.equal(maps.length, 2);

// What is no map is reported, and the page goes on.
{
  map((script) => { script.textContent = "{"; });
  assert.equal(maps.length, 2);
  assert.deepEqual(reported.splice(0).map((error) => error.name), ["SyntaxError"]);
}

// A map is only ever the element's text: one with a src has its error event.
{
  const node = map((script) => { script.src = "map.json"; script.textContent = three; });
  await settle();
  assert.deepEqual(node.events, ["error"]);
  assert.equal(maps.length, 2);
}

assert.equal(HTMLScriptElement.supports("importmap"), true);
console.log("import-map tests: all passed");
