// The document's walk (src/document-load.js): what DOMContentLoaded and `load` wait for. The files of a module come in
// tasks of their own, as the runtime's do: Node's loader is given them by a hook that takes its time.
import assert from "node:assert/strict";
import { register } from "node:module";

const FILES = {
  "main.js": `import "./part.js"; log("main " + document.readyState); window.onload = () => log("onload"); addEventListener("load", () => log("listener"));`,
  "part.js": `log("part");`,
  "waits.js": `log("waits"); await new Promise((resolve) => addEventListener("load", resolve)); log("after its await");`,
  "throws.js": `log("throws"); throw new RangeError("from the module");`,
};
const hooks = `
const files = ${JSON.stringify(FILES)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("https://game/")) return { url: specifier, shortCircuit: true };
  if (context.parentURL && context.parentURL.startsWith("https://game/")) return { url: new URL(specifier, context.parentURL).href, shortCircuit: true };
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (!url.startsWith("https://game/")) return next(url, context);
  await new Promise((resolve) => setTimeout(resolve, 40));
  return { format: "module", source: files[new URL(url).pathname.slice(1)], shortCircuit: true };
}`;
register("data:text/javascript," + encodeURIComponent(hooks));

const said = [];
globalThis.log = (what) => said.push(what);
globalThis[Symbol.for("migo.evaluateScript")] = (code) => (0, eval)(code);
globalThis[Symbol.for("migo.provideModule")] = (url, source) => "data:text/javascript," + encodeURIComponent(source);

class HostImage {
  constructor() { this.complete = true; this.told = {}; }
  get src() { return this.source ?? ""; }
  set src(value) { this.source = value; this.complete = false; }
  addEventListener(type, listener) { (this.told[type] ??= []).push(listener); }
  removeEventListener() {}
  arrive() { this.complete = true; for (const listener of this.told.load ?? []) listener.call(this, { type: "load", target: this }); this.onload?.({ type: "load" }); }
}
const canvas = { width: 720, height: 1280, style: {}, getContext: () => null, addEventListener() {}, removeEventListener() {} };
globalThis.migo = {
  createCanvas: () => canvas,
  createImage: () => new HostImage(),
  getWindowInfo: () => ({ windowWidth: 360, windowHeight: 640, screenWidth: 360, screenHeight: 640, pixelRatio: 2 }),
  getSystemInfoSync: () => ({ windowWidth: 360, windowHeight: 640, screenWidth: 360, screenHeight: 640, pixelRatio: 2, platform: "linux", language: "en" }),
  getFileSystemManager: () => ({
    readFileSync(file) {
      const name = String(file).replace(/^\.?\//, "");
      if (name === "classic.js") return `log("classic " + document.readyState);`;
      if (name in FILES) return FILES[name];
      throw new Error("no such file");
    },
  }),
};
globalThis.reportError = (error) => log("reported " + error.name);
await import("../src/index.js");

document.addEventListener("DOMContentLoaded", () => log("DOMContentLoaded"));
document.addEventListener("readystatechange", () => log("state " + document.readyState));
const script = (src, module) => {
  const node = document.createElement("script");
  if (module) node.type = "module";
  node.src = src;
  node.onload = () => log("loaded " + src);
  node.onerror = () => log("failed " + src);
  document.body.appendChild(node);
};
script("classic.js", false);
script("main.js", true);
script("waits.js", true);
script("throws.js", true);
script("missing.js", false);
const image = document.createElement("img");
image.src = "picture.png";
document.body.appendChild(image);
new Image(); // given no source, it has nothing to load

const settle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await settle(600);

const at = (what) => {
  const i = said.indexOf(what);
  assert.notEqual(i, -1, `"${what}" was said: ${said.join(" | ")}`);
  return i;
};
assert.equal(said[0], "classic loading", "a classic script runs as the page is put together");
assert.ok(at("state interactive") < at("part"), "a module runs once the elements are there");
assert.ok(at("part") < at("main interactive"));
for (const ran of ["main interactive", "waits", "throws", "failed missing.js", "loaded main.js", "loaded waits.js", "loaded throws.js"]) {
  assert.ok(at(ran) < at("DOMContentLoaded"), `DOMContentLoaded comes after "${ran}": ${said.join(" | ")}`);
}
assert.ok(at("reported RangeError") < at("loaded throws.js"), "what a module throws is reported, then it has loaded");
assert.equal(document.readyState, "interactive", "an image is loading");
assert.ok(!said.includes("onload"), "and `load` waits for it");

image.arrive();
await settle(100);
assert.ok(at("state complete") < at("onload"), "a module's window.onload hears it");
at("listener");
at("after its await");
assert.equal(said.filter((what) => what === "onload").length, 1);

// What the page asks for from then on holds nothing.
script("main.js?again", true);
new Image().src = "late.png";
await settle(200);
assert.equal(said.filter((what) => what === "DOMContentLoaded").length, 1);
assert.equal(document.readyState, "complete");
console.log("document-load ok");
process.exit(0);
