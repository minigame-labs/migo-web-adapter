// Module scripts whose source the page holds (src/element.js): one with its code inline, and one from an object URL or a
// data: URL. The runtime's `Symbol.for("migo.provideModule")` gives its loader the source `import(url)` evaluates; here
// Node's loader is given it by a hook.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const provided = new Map();
registerHooks({
  resolve(specifier, context, next) {
    const base = provided.has(context.parentURL) && /^https?:/.test(context.parentURL) ? context.parentURL : undefined;
    const url = /^\.\.?\//.test(specifier) && base ? new URL(specifier, base).href : specifier;
    return provided.has(url) ? { url, shortCircuit: true, format: "module" } : next(specifier, context);
  },
  load(url, context, next) {
    return provided.has(url) ? { source: provided.get(url), shortCircuit: true, format: "module" } : next(url, context);
  },
});
globalThis[Symbol.for("migo.provideModule")] = (url, source) => {
  // As Performance+ answers, a URL of the runtime's own for a page's object URL.
  const imported = url.startsWith("blob:") ? url.replace("blob:", "blob:own-") : url;
  provided.set(imported, source);
  return imported;
};
const reported = [];
globalThis.reportError = (error) => reported.push(error);
globalThis.migo = {};
const { default: document } = await import("../src/document.js");
globalThis.document = document;
const { createObjectURL } = await import("../src/blob-url.js");
const { Blob } = await import("../src/blob.js");
const { setDocumentBase } = await import("../src/origin.js");
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
const module = (fill) => {
  const node = document.createElement("script");
  node.async = false;
  node.type = "module";
  node.events = [];
  node.onload = () => node.events.push("load");
  node.onerror = () => node.events.push("error");
  fill(node);
  document.head.appendChild(node);
  return node;
};

// Construct 3's: the code is the script's text, and its last line calls the page back.
{
  const inline = module((node) => { node.textContent = "globalThis.how = this === undefined ? 'module' : 'classic';\nglobalThis.at = import.meta.url;"; });
  assert.equal(globalThis.how, undefined, "a module does not run during the insertion");
  await settle();
  assert.equal(globalThis.how, "module");
  assert.match(globalThis.at, /^https:\/\/game\/#/, "named by the document's URL");
  assert.deepEqual(inline.events, [], "no load for a script that is not from a file");
}

// Its imports resolve against the document, another one's with it has a URL of its own, and what one throws is reported.
{
  setDocumentBase("/examples/");
  provided.set("https://game/examples/part.js", "export const part = 7;");
  module((node) => { node.textContent = "import { part } from './part.js'; globalThis.part = part;"; });
  module((node) => { node.textContent = "throw new RangeError('from the module');"; });
  await settle();
  assert.equal(globalThis.part, 7);
  assert.equal(reported.length, 1);
  assert.ok(reported[0] instanceof RangeError);
}

// An object URL's and a data: URL's: run as a module, then load.
{
  const source = "globalThis.runs = (globalThis.runs || 0) + 1; export {};";
  const blob = module((node) => { node.src = createObjectURL(new Blob([source], { type: "application/javascript" })); });
  const data = module((node) => { node.src = "data:text/javascript," + encodeURIComponent(source); });
  await settle();
  assert.equal(globalThis.runs, 2);
  assert.deepEqual([blob.events, data.events], [["load"], ["load"]]);
  const gone = module((node) => { node.src = "blob:https://game/revoked"; });
  await settle();
  assert.deepEqual(gone.events, ["error"]);
}

console.log("script-module-made: ok");
