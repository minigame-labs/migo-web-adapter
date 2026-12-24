// A page's own `class Map` must not become the adapter's `Map`. Run with `node tests/page-classes-shadow-intrinsics.test.mjs`
// (it reads the built bundle: `npm run build` first).
//
// A classic <script> that declares a class at its top level (a game's `class Map`, `class Set`, `class Date`) makes a
// binding in the realm's global lexical scope, and the runtime runs every <script> as a Script in that scope (#998). A
// bare `Map` anywhere else in the realm -- the adapter's code included -- then finds the page's class first: a
// ReferenceError until the declaration has run (its temporal dead zone: Exit the Castle declares `class Map` at the end of
// main.js, so its first adapter call died with "Map is not defined"), and the game's constructor afterwards. A browser's
// own internals are native and never see the page's bindings; the adapter's are JS, so the bundle takes the ECMAScript
// intrinsics once, when it is evaluated (before any page script), and its code uses those.
//
// Contract: with a page that declares a class under every built-in name at the end of its script, the adapter does what
// it does in a realm where the page declared nothing -- before the declarations have run and after.

import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const bundlePath = resolve(dirname(fileURLToPath(import.meta.url)), "../dist/migo-web-adapter.bundle.js");
const bundleSrc = readFileSync(bundlePath, "utf8");

// The runtime's Geometry Interfaces rectangles (runtime-v8's geometry module), as far as the adapter uses them.
class DOMRectReadOnly {
  constructor(x = 0, y = 0, width = 0, height = 0) { Object.assign(this, { x, y, width, height }); }
}
class DOMRect extends DOMRectReadOnly {}

// A fresh realm with the adapter installed, over a minimal runtime.
function realm() {
  const storage = new Map();
  const sandbox = {
    console,
    queueMicrotask,
    setTimeout,
    clearTimeout,
    // The runtime's own (runtime-v8's `url` extension), there before any script runs.
    URL,
    URLSearchParams,
    DOMRect,
    DOMRectReadOnly,
    migo: {
      getWindowInfo: () => ({ windowWidth: 750, windowHeight: 1334, screenWidth: 750, screenHeight: 1334, pixelRatio: 2 }),
      getSystemInfoSync: () => ({ platform: "ios", system: "iOS 17", language: "en-US", version: "1.0.0", screenWidth: 750, screenHeight: 1334, pixelRatio: 2 }),
      onWindowResize: () => {},
      onError: () => {},
      createImage: () => ({ src: "", onload: null, onerror: null, width: 0, height: 0 }),
      createCanvas: () => ({ width: 0, height: 0, getContext: () => ({}), toDataURL: () => "data:," }),
      createInnerAudioContext: () => ({
        src: "", paused: true, onCanplay() {}, onPlay() {}, onPause() {}, onEnded() {}, onError() {}, play() {}, pause() {},
      }),
      onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
      getStorageInfoSync: () => ({ keys: [...storage.keys()] }),
      getStorageSync: (key) => storage.get(key) ?? "",
      setStorageSync: (key, value) => { storage.set(key, value); },
      removeStorageSync: (key) => { storage.delete(key); },
      clearStorageSync: () => { storage.clear(); },
      request: (options) => {
        queueMicrotask(() => options.success && options.success({ statusCode: 200, data: "ok", header: {} }));
        return { abort() {} };
      },
      connectSocket: () => ({ onOpen() {}, onMessage() {}, onClose() {}, onError() {}, send() {}, close() {} }),
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(bundleSrc, sandbox, { filename: bundlePath });
  return sandbox;
}

// What a page does with the adapter, one step each; a step's outcome is "ok" or the message it threw. The steps use no
// built-in by name: the page's classes shadow them all.
const steps = `
const steps = {
  elements() {
    const div = document.createElement("div");
    div.className = "a b";
    div.setAttribute("data-x", "1");
    div.classList.add("c");
    document.body.appendChild(div);
    if (document.querySelectorAll(".c").length !== 1) throw { message: "no element found" };
    div.cloneNode(true);
    div.innerHTML = "<span id='s'>x</span>";
    if (div.querySelector("#s") === null) throw { message: "innerHTML did not parse" };
    div.remove();
  },
  events() {
    const target = document.createElement("div");
    let heard = 0;
    target.addEventListener("ping", () => { heard += 1; });
    target.addEventListener("ping", () => { heard += 1; }, { once: true });
    target.dispatchEvent(new Event("ping"));
    target.dispatchEvent(new CustomEvent("ping", { detail: 1 }));
    if (heard !== 3) throw { message: "heard " + heard };
    window.addEventListener("resize", () => {});
    document.addEventListener("keydown", () => {});
  },
  timers() {
    const id = setTimeout(() => {}, 1000);
    clearTimeout(id);
    const frame = requestAnimationFrame(() => {});
    cancelAnimationFrame(frame);
    performance.now();
  },
  storage() {
    localStorage.setItem("k", "v");
    if (localStorage.getItem("k") !== "v") throw { message: "storage" };
    sessionStorage.setItem("k", "v");
    localStorage.removeItem("k");
  },
  canvas() {
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 8;
    canvas.getContext("2d");
  },
  image() {
    const image = new Image();
    image.onload = () => {};
    image.src = "data:image/png;base64,iVBORw0KGgo=";
  },
  blob() {
    const blob = new Blob(["hi"], { type: "text/plain" });
    const url = globalThis.URL.createObjectURL(blob);
    globalThis.URL.revokeObjectURL(url);
    new globalThis.URL("https://example.com/a?b=1").searchParams.get("b");
    new TextDecoder().decode(new TextEncoder().encode("x"));
    atob(btoa("x"));
  },
  forms() {
    const data = new FormData();
    data.append("a", "1");
    new Headers({ a: "1" }).get("a");
    new AbortController().abort();
  },
  observers() {
    new MutationObserver(() => {}).observe(document.body, { childList: true });
    new ResizeObserver(() => {});
    new IntersectionObserver(() => {});
  },
  styles() {
    const div = document.createElement("div");
    div.style.color = "red";
    div.style.setProperty("width", "10px");
    getComputedStyle(div).getPropertyValue("color");
    matchMedia("(min-width: 1px)");
  },
  network() {
    fetch("https://example.com/").then(() => {}, () => {});
    const xhr = new XMLHttpRequest();
    xhr.open("GET", "https://example.com/");
    xhr.onload = () => {};
    xhr.send();
    new WebSocket("wss://example.com/");
  },
  streams() {
    new ReadableStream();
    new TextEncoderStream();
  },
  crypto() {
    crypto.getRandomValues(new TextEncoder().encode("abcd"));
  },
  channels() {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {};
    channel.port2.postMessage(1);
  },
  indexeddb() {
    indexedDB.open("db", 1);
  },
  audio() {
    new Audio().play;
    document.createElement("audio");
  },
  fonts() {
    document.fonts.add(new FontFace("f", "url(a.woff2)"));
  },
  domparser() {
    new DOMParser().parseFromString("<div></div>", "text/html");
  },
  navigation() {
    history.pushState({ n: 1 }, "", "/level/2?mode=hard#top");
    if (location.pathname !== "/level/2" || location.search !== "?mode=hard" || location.hash !== "#top") throw { message: "location " + location.href };
    location.hash = "end";
    history.replaceState(null, "", "/");
  },
  anchors() {
    const a = document.createElement("a");
    a.href = "/assets/level.json?v=3#k";
    if (a.pathname !== "/assets/level.json" || a.search !== "?v=3" || a.hostname !== "game") throw { message: "anchor " + a.href };
    a.hash = "other";
    if (!a.href.endsWith("#other")) throw { message: "anchor hash " + a.href };
  },
  rects() {
    const div = document.createElement("div");
    document.body.appendChild(div);
    if (!(div.getBoundingClientRect() instanceof globalThis.DOMRect)) throw { message: "an element's box is not a DOMRect" };
  },
};
function runSteps() {
  const outcome = {};
  for (const name in steps) {
    try { steps[name](); outcome[name] = "ok"; } catch (error) { outcome[name] = "" + (error && error.message); }
  }
  return outcome;
}
`;

// The names a page may declare a class under: every ECMAScript built-in the adapter's code could name, the platform's
// URL and URLSearchParams, which it parses addresses with, and DOMRect and DOMRectReadOnly, which it answers boxes with. (`eval` is not one: a direct eval is not a function call, and
// `undefined`, `NaN`, `Infinity` cannot be redeclared.)
const builtins = [
  "Object", "Function", "Array", "Number", "Boolean", "String", "Symbol", "BigInt", "Date", "Promise", "RegExp",
  "Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "AggregateError",
  "JSON", "Math", "Reflect", "Proxy", "Map", "Set", "WeakMap", "WeakSet", "WeakRef", "FinalizationRegistry",
  "ArrayBuffer", "SharedArrayBuffer", "DataView", "Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array",
  "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array", "BigInt64Array", "BigUint64Array",
  "Atomics", "Intl", "parseInt", "parseFloat", "isNaN", "isFinite", "encodeURIComponent", "decodeURIComponent",
  "encodeURI", "decodeURI", "escape", "unescape", "URL", "URLSearchParams", "DOMRect", "DOMRectReadOnly",
];

// The page's script: the steps are hoisted, its classes come last (the page's own code reaches them only after).
const declarations = builtins
  .map((name) => `class ${name} { constructor() { throw { message: "the page's ${name} was used by the adapter" }; } }`)
  .join("\n");
const pageScript = `${steps}\n${declarations}\n`;

// Reference: nothing declared.
const plain = realm();
vm.runInContext(steps, plain);
const expected = vm.runInContext("runSteps()", plain);
const sane = Object.values(expected).filter((outcome) => outcome === "ok").length;
assert.ok(sane >= 10, `the reference realm should pass most steps, got ${JSON.stringify(expected)}`);
assert.equal(expected.navigation, "ok", "the reference realm navigates");
assert.equal(expected.anchors, "ok", "the reference realm reads an anchor's address");
assert.equal(expected.rects, "ok", "the reference realm answers an element's box with the runtime's DOMRect");

// The page's realm: its script has run to its declarations, and the steps run both before (temporal dead zone) and after.
const paged = realm();
vm.runInContext(`${steps}\nglobalThis.__early = runSteps();\n${declarations}\nglobalThis.__late = runSteps();\n`, paged);
const early = JSON.parse(JSON.stringify(paged.__early));
const late = JSON.parse(JSON.stringify(paged.__late));
assert.deepEqual(early, JSON.parse(JSON.stringify(expected)), "before the page's declarations have run");
assert.deepEqual(late, JSON.parse(JSON.stringify(expected)), "after the page's declarations have run");

// A page that declares them first (a classic script loaded before the adapter would be an unusual order, but the adapter's
// installation must not depend on it either).
const first = vm.createContext({ console, queueMicrotask, setTimeout, clearTimeout, URL, URLSearchParams, DOMRect, DOMRectReadOnly, migo: paged.migo });
vm.runInContext(declarations, first);
vm.runInContext(bundleSrc, first, { filename: bundlePath });
assert.equal(typeof first.document.createElement("div").tagName, "string", "the adapter installs under a page's classes");

// A page that puts its own functions on the built-ins. Box2dWeb 2.1a's `Object.defineProperty`, for browsers of 2010, defines
// accessors and drops a plain `value`; the others here refuse to be called at all.
const replaced = realm();
vm.runInContext(`${steps}
const { ownKeys } = Reflect;
for (const holder of [Reflect, JSON, Math, Number, String, Array, Object]) {
  for (const name of ownKeys(holder)) {
    if (typeof name !== "string" || typeof holder[name] !== "function" || name === "prototype" || name === "defineProperty") continue;
    holder[name] = () => { throw { message: "the page's " + name + " was used by the adapter" }; };
  }
}
Object.defineProperty = function (obj, p, cfg) {
  if (cfg.get instanceof Function) obj.__defineGetter__(p, cfg.get);
  if (cfg.set instanceof Function) obj.__defineSetter__(p, cfg.set);
};
steps.style = () => {
  for (const tag of ["div", "canvas", "img"]) document.createElement(tag).style.position = "relative";
};
globalThis.__replaced = runSteps();
`, replaced);
assert.deepEqual(JSON.parse(vm.runInContext("JSON", realm()).stringify(replaced.__replaced)),
  { ...JSON.parse(JSON.stringify(expected)), style: "ok" }, "with the page's functions on the built-ins");

console.log("PAGE CLASSES SHADOW INTRINSICS TEST PASSED");
