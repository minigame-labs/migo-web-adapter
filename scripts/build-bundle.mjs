// Bundle the ESM adapter into a single IIFE file that the migo runtime can
// inject as a boot prelude script (no module loader needed at runtime).
//
// The adapter is idempotent (guarded by `globalThis.__migoWebAdapterInjected`),
// so the bundle is safe to evaluate even if the game also `import`s the
// ESM entry point afterwards.

import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

// The ECMAScript built-ins, taken once when the bundle is evaluated, before any page script: the bundle's code (esbuild's own
// helpers included) refers to these parameters and not to the realm's global names.
//
// A page's `class Map` (or `Set`, `Date`, `Error`, ...) is a binding of the realm's global lexical scope, which a bare `Map`
// anywhere in the realm finds before the global object's own -- the adapter's code included, and from the page's first line on
// (a ReferenceError until the declaration has run, the game's constructor afterwards). A browser's internals are native and
// never see the page's bindings; the adapter's are JS, so it holds the intrinsics itself, as the browser's do.
// tests/page-classes-shadow-intrinsics.test.mjs declares a class under each name and runs the adapter.
//
// `eval` is not here (a direct eval is not a function call), nor `undefined`, `NaN` and `Infinity` (they cannot be
// redeclared); a name the host lacks is undefined, as `typeof` would have said. Beside ECMAScript's are the platform's
// `URL` and `URLSearchParams`, which the runtime installs before any script runs (runtime-v8's `url` extension) and the
// adapter's code parses every address with -- location, history, an anchor's parts -- long after the page has loaded --
// and the Geometry Interfaces' `DOMRect` and `DOMRectReadOnly` (runtime-v8's geometry module), which an element's box and
// an observer's report are made of (src/dom-rect.js); a runtime from before them leaves them undefined.
const intrinsics = [
  "Object", "Function", "Array", "Number", "Boolean", "String", "Symbol", "BigInt", "Date", "Promise", "RegExp",
  "Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "AggregateError",
  "JSON", "Math", "Reflect", "Proxy", "Map", "Set", "WeakMap", "WeakSet", "WeakRef", "FinalizationRegistry",
  "ArrayBuffer", "SharedArrayBuffer", "DataView", "Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array",
  "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array", "BigInt64Array", "BigUint64Array",
  "Atomics", "Intl", "parseInt", "parseFloat", "isNaN", "isFinite", "encodeURIComponent", "decodeURIComponent",
  "encodeURI", "decodeURI", "escape", "unescape", "URL", "URLSearchParams", "DOMRect", "DOMRectReadOnly",
];

// The functions on them too, by the same reasoning: a page can put its own in their place. Box2dWeb 2.1a, in many a Crafty
// and enchant.js game, does: `Object.defineProperty = function (obj, p, cfg) {...}` for browsers of 2010, which defines
// accessors and drops a plain `value` -- and with it the `style` of every element the page made afterwards. `define` below
// puts a parameter, `Object_defineProperty`, where the code says `Object.defineProperty`. Not Promise's: they are called on
// it, and the page that replaces those replaces Promise.
const statics = Object.fromEntries(["Object", "Reflect", "JSON", "Math", "Number", "String", "Array"].flatMap((holder) => (
  Object.getOwnPropertyNames(globalThis[holder])
    .filter((name) => typeof globalThis[holder][name] === "function" && name !== "prototype")
    .map((name) => [`${holder}.${name}`, `${holder}_${name}`]))));

const { outputFiles: [{ text }] } = await build({
  entryPoints: [resolve(root, "src/index.js")],
  bundle: true,
  format: "iife",
  // Plain script: no module loader, runs as a top-level eval against the
  // host realm. The IIFE wraps the entire adapter so its internals stay
  // isolated; only the `globalThis.*` writes leak out, which is exactly
  // what we want.
  platform: "neutral",
  target: ["es2020"],
  write: false,
  define: statics,
  sourcemap: false,
  legalComments: "none",
});

// The parameters: the built-ins, and the functions on them that the code names.
const taken = Object.entries(statics).filter(([, name]) => new RegExp(`\\b${name}\\b`).test(text));
const parameters = [...intrinsics, ...taken.map(([, name]) => name)].join(", ");
const values = [...intrinsics, ...taken.map(([path]) => path)].map((path) => `globalThis.${path}`).join(", ");

// The first line makes the output self-describing if a developer looks at it.
// The bundle's code is strict, as the modules it is made of are -- esbuild writes them as a script without a word about it.
// Page code can tell: a sloppy function's `caller` is null where a strict one called it, which is what a page finds where a
// browser's own code did, and a sloppy arrow function or method there is an object whose `caller` and `arguments` throw.
// GameMaker's runner writes the stack of an error that way, and ended in a TypeError of its own each frame.
mkdirSync(resolve(root, "dist"), { recursive: true });
writeFileSync(resolve(root, "dist/migo-web-adapter.bundle.js"), `/* @minigame-labs/migo-web-adapter — IIFE bundle. Source: src/index.js */
(function (${parameters}) { "use strict";
${text}})(${values});
`);

console.log("built dist/migo-web-adapter.bundle.js");
