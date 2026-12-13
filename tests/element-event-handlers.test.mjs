// Event handlers on elements (src/element-event-handlers.js): `element.onclick = fn` is one of the element's listeners and
// the content attribute `onclick="..."` makes the same handler from its text; <body>'s load-like handlers are the window's.
import assert from "node:assert/strict";

const reported = [];
globalThis.reportError = (error) => reported.push(error);
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ width: 390, height: 844, getContext() { return {}; } }),
};
await import("../src/index.js");

const make = (tag = "div") => { const el = document.createElement(tag); document.body.appendChild(el); return el; };

// The property: null until set, a function when set, run with the element as `this` and the event as its argument.
{
  const el = make();
  assert.equal(el.onclick, null);
  const seen = [];
  el.onclick = function (event) { seen.push([this === el, event.type]); };
  assert.equal(typeof el.onclick, "function");
  el.dispatchEvent(new Event("click"));
  assert.deepEqual(seen, [[true, "click"]]);
  // A value that is not a function is null; null removes the handler.
  el.onclick = {};
  assert.equal(el.onclick, null);
  el.dispatchEvent(new Event("click"));
  assert.equal(seen.length, 1);
}

// One of the listeners: in the order they were added, the handler where it was first set; replaced, not added again.
{
  const el = make();
  const order = [];
  el.addEventListener("keydown", () => order.push("first listener"));
  el.onkeydown = () => order.push("handler");
  el.addEventListener("keydown", () => order.push("last listener"));
  el.onkeydown = () => order.push("replaced handler");
  el.dispatchEvent(new Event("keydown"));
  assert.deepEqual(order, ["first listener", "replaced handler", "last listener"]);
  // Set to null and then again, it goes to the end.
  el.onkeydown = null;
  el.onkeydown = () => order.push("again");
  order.length = 0;
  el.dispatchEvent(new Event("keydown"));
  assert.deepEqual(order, ["first listener", "last listener", "again"]);
}

// `return false` cancels the event.
{
  const el = make();
  el.oncontextmenu = () => false;
  const event = new Event("contextmenu", { cancelable: true });
  el.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  el.oncontextmenu = () => true;
  const other = new Event("contextmenu", { cancelable: true });
  el.dispatchEvent(other);
  assert.equal(other.defaultPrevented, false);
}

// A handler that throws is reported and the others run.
{
  reported.length = 0;
  const el = make();
  let after = 0;
  el.onclick = () => { throw new Error("handler threw"); };
  el.addEventListener("click", () => { after++; });
  el.dispatchEvent(new Event("click"));
  assert.equal(after, 1);
  assert.equal(reported.length, 1);
  assert.equal(reported[0].message, "handler threw");
}

// The content attribute: the text is the body of a function of `event`; `this` is the element.
{
  const el = make("button");
  el.setAttribute("onclick", "globalThis.__attr = [this.tagName, event.type, typeof source]; return false");
  assert.equal(el.getAttribute("onclick").startsWith("globalThis.__attr"), true);
  assert.equal(typeof el.onclick, "function");
  const event = new Event("click", { cancelable: true });
  el.dispatchEvent(event);
  assert.deepEqual(globalThis.__attr, ["BUTTON", "click", "undefined"]);
  assert.equal(event.defaultPrevented, true, "the attribute's `return false` cancels the event");
  el.removeAttribute("onclick");
  assert.equal(el.onclick, null);
  globalThis.__attr = null;
  el.dispatchEvent(new Event("click"));
  assert.equal(globalThis.__attr, null);
  // The property assigned beside it is not the attribute.
  el.onclick = () => {};
  assert.equal(el.getAttribute("onclick"), null);
}

// A text that does not compile is reported and leaves no handler.
{
  reported.length = 0;
  const el = make();
  el.setAttribute("onclick", "this is not javascript (");
  assert.equal(el.onclick, null);
  assert.equal(reported.length, 1);
  assert.ok(reported[0] instanceof SyntaxError);
}

// The attribute set by the markup of a fragment (innerHTML, insertAdjacentHTML) is the handler too.
{
  const holder = make();
  holder.innerHTML = '<button id="go" onclick="globalThis.__go = (globalThis.__go || 0) + 1">go</button>';
  const button = holder.querySelector("#go");
  assert.equal(typeof button.onclick, "function");
  button.dispatchEvent(new Event("click"));
  button.dispatchEvent(new Event("click"));
  assert.equal(globalThis.__go, 2);
}

// <body>: its load-like handlers are the window's -- `<body onload="start()">` is window.onload, which the adapter calls.
{
  const body = document.body;
  assert.equal(body.onload, globalThis.onload);
  const fn = () => {};
  body.onload = fn;
  assert.equal(globalThis.onload, fn, "body.onload is window.onload");
  assert.equal(body.onload, fn);
  globalThis.onload = null;
  assert.equal(body.onload, null);
  body.setAttribute("onresize", "globalThis.__resized = true");
  assert.equal(typeof globalThis.onresize, "function", "the attribute makes the window's handler");
  globalThis.onresize = null;
  // Not reflected: body's own handlers (a key press that reaches the body).
  const keys = [];
  body.onkeydown = () => keys.push("key");
  body.dispatchEvent(new Event("keydown"));
  assert.deepEqual(keys, ["key"]);
  assert.equal(globalThis.onkeydown, null, "keydown is the body's own, not the window's");
  body.onkeydown = null;
}

// The names: every element has them as members of its prototype (a for-in over an element lists them, as a browser's does).
{
  const el = make();
  const names = [];
  for (const name in el) if (/^on/.test(name)) names.push(name);
  for (const name of ["onclick", "onmousedown", "onkeyup", "ontouchstart", "onpointerdown", "onwheel", "onload", "onerror"]) {
    assert.ok(names.includes(name), `${name} is a member of an element`);
  }
}

// A script element's `onload` is one of its listeners and runs once (it was called directly as well as as a listener).
{
  const script = document.createElement("script");
  let calls = 0;
  script.onload = () => { calls++; };
  script.dispatchEvent(new Event("load"));
  assert.equal(calls, 1);
}

// A host image (the runtime's, what createElement("img") and the parser make) runs its own `on<event>` property as the image
// decodes; the attribute's text is compiled into it: Feast Night writes `<img src=... onload="GAME()">` and starts from it.
{
  const holder = make();
  globalThis.__started = 0;
  holder.innerHTML = '<img id="started" src="data:image/png;base64,AAAA" onload="globalThis.__started += 1">';
  const img = holder.querySelector("#started");
  assert.equal(typeof img.onload, "function", "the attribute is the image's onload");
  img.onload();
  assert.equal(globalThis.__started, 1);
  img.removeAttribute("onload");
  assert.equal(img.onload, null);
  reported.length = 0;
  img.setAttribute("onerror", "this is not javascript (");
  assert.equal(reported.length, 1, "text that does not compile is reported");
}

console.log("element event handlers ok");
