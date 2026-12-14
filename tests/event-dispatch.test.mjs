// Event dispatch (DOM 2.9): an event at a node travels the path of its ancestors -- for an element its parents, <body>, <html>,
// the document and the window -- down through the capture listeners and back up through the rest, the target's included; the
// event says where it is (`eventPhase`, `currentTarget`, `composedPath()`), a listener can end the trip (`stopPropagation`,
// `stopImmediatePropagation`, `cancelBubble`) or promise not to cancel it (`passive`), and `isTrusted` tells what the runtime
// made from what the user did from what a script made. The adapter dispatched at the one target and left every caller to walk
// the ancestors by hand, so an event a script dispatched with `bubbles: true` -- a virtual button's `keydown` at the document
// for the window's listeners, a delegated `click` -- reached none of them, `capture` was ignored, and `stopPropagation()` and
// `passive` did nothing.
import assert from "node:assert/strict";

const reported = [];
globalThis.reportError = (error) => reported.push(error);
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  getFileSystemManager: () => ({ readFileSync() { throw new Error("none"); } }),
};
await import("../src/index.js");
const { Event, CustomEvent, KeyboardEvent } = await import("../src/events.js");
const { markTrusted } = await import("../src/event-state.js");

let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n  " + ((e && e.stack) || e)); }
};

const div = (name) => { const el = document.createElement("div"); el.id = name; return el; };
const names = new Map();
const nameOf = (node) => (node === globalThis ? "window" : node === document ? "document" : node.id || (node === document.body ? "body" : node === document.documentElement ? "html" : "?"));

// outer > inner > leaf, in <body>.
const outer = div("outer");
const inner = div("inner");
const leaf = div("leaf");
inner.appendChild(leaf);
outer.appendChild(inner);
document.body.appendChild(outer);

function record(type, nodes, log, options) {
  for (const node of nodes) {
    node.addEventListener(type, function (event) {
      log.push(`${nameOf(node)}:${event.eventPhase}`);
      assert.equal(event.currentTarget, node, "currentTarget is the node whose listener runs");
      assert.equal(this, node, "`this` is that node");
    }, options);
  }
}

test("a bubbling event goes down through capture listeners and back up through the others: leaf, inner, outer, body, html, document, window", () => {
  const log = [];
  const all = [leaf, inner, outer, document.body, document.documentElement, document, globalThis];
  record("ping", all, log, { capture: true });
  record("ping", all, log, false);
  const event = new Event("ping", { bubbles: true });
  assert.equal(leaf.dispatchEvent(event), true);
  assert.deepEqual(log, [
    "window:1", "document:1", "html:1", "body:1", "outer:1", "inner:1", "leaf:2",
    "leaf:2", "inner:3", "outer:3", "body:3", "html:3", "document:3", "window:3",
  ]);
  assert.equal(event.target, leaf);
  assert.equal(event.eventPhase, 0, "no phase after the dispatch");
  assert.equal(event.currentTarget, null);
  assert.deepEqual(event.composedPath(), [], "no path after it");
});

test("an event that does not bubble makes the ancestors' capture turn only, and the target's own", () => {
  const log = [];
  const all = [leaf, inner, document, globalThis];
  record("quiet", all, log, true);
  record("quiet", all, log, false);
  leaf.dispatchEvent(new Event("quiet"));
  assert.deepEqual(log, ["window:1", "document:1", "inner:1", "leaf:2", "leaf:2"]);
});

test("composedPath() lists the nodes from the target to the window while the event is dispatched", () => {
  let path;
  leaf.addEventListener("path", (event) => { path = event.composedPath().map(nameOf); });
  leaf.dispatchEvent(new Event("path", { bubbles: true }));
  assert.deepEqual(path, ["leaf", "inner", "outer", "body", "html", "document", "window"]);
});

test("a window listener is called with the window, and an event dispatched at the window has it for its target", () => {
  let seen;
  const listener = function (event) { seen = [this === globalThis, event.target === globalThis, event.currentTarget === window, event.composedPath()[0] === window]; };
  window.addEventListener("w", listener);
  window.dispatchEvent(new Event("w"));
  window.removeEventListener("w", listener);
  assert.deepEqual(seen, [true, true, true, true]);
});

test("an event at the document reaches the window's listeners when it bubbles, and its target is the document", () => {
  const seen = [];
  const listener = (event) => seen.push(event.target === document);
  window.addEventListener("visibilitychange", listener);
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  document.dispatchEvent(new Event("visibilitychange"));
  window.removeEventListener("visibilitychange", listener);
  assert.deepEqual(seen, [true], "only the one that bubbles");
});

test("`load` at the document does not go on to the window", () => {
  let heard = 0;
  const listener = () => heard++;
  window.addEventListener("load", listener);
  document.dispatchEvent(new Event("load", { bubbles: true }));
  assert.equal(heard, 0);
  window.removeEventListener("load", listener);
});

test("stopPropagation() ends the trip after the node it was called on: its other listeners run, the next nodes' do not", () => {
  const log = [];
  inner.addEventListener("stop", () => log.push("inner-1"));
  inner.addEventListener("stop", (event) => { log.push("inner-2"); event.stopPropagation(); });
  inner.addEventListener("stop", () => log.push("inner-3"));
  outer.addEventListener("stop", () => log.push("outer"));
  leaf.addEventListener("stop", () => log.push("leaf"));
  leaf.dispatchEvent(new Event("stop", { bubbles: true }));
  assert.deepEqual(log, ["leaf", "inner-1", "inner-2", "inner-3"]);
});

test("stopPropagation() in a capture listener stops the event before the target", () => {
  const log = [];
  outer.addEventListener("cstop", (event) => { log.push("outer-capture"); event.stopPropagation(); }, true);
  leaf.addEventListener("cstop", () => log.push("leaf"));
  leaf.dispatchEvent(new Event("cstop", { bubbles: true }));
  assert.deepEqual(log, ["outer-capture"]);
});

test("stopImmediatePropagation() skips the listeners after it on the node, and the nodes after", () => {
  const log = [];
  inner.addEventListener("imm", (event) => { log.push("inner-1"); event.stopImmediatePropagation(); });
  inner.addEventListener("imm", () => log.push("inner-2"));
  outer.addEventListener("imm", () => log.push("outer"));
  leaf.dispatchEvent(new Event("imm", { bubbles: true }));
  assert.deepEqual(log, ["inner-1"]);
});

test("cancelBubble = true is stopPropagation(), and reads back true once it was called", () => {
  const log = [];
  inner.addEventListener("cb", (event) => { assert.equal(event.cancelBubble, false); event.cancelBubble = true; assert.equal(event.cancelBubble, true); });
  outer.addEventListener("cb", () => log.push("outer"));
  leaf.dispatchEvent(new Event("cb", { bubbles: true }));
  assert.deepEqual(log, []);
  const again = new Event("cb2");
  again.stopPropagation();
  assert.equal(again.cancelBubble, true);
  assert.equal(new Event("cb3").cancelBubble, false);
});

test("an event stopped before it is dispatched runs no listener; the flag is cleared when the dispatch ends", () => {
  const log = [];
  leaf.addEventListener("pre", () => log.push("leaf"));
  const event = new Event("pre", { bubbles: true });
  event.stopPropagation();
  leaf.dispatchEvent(event);
  assert.deepEqual(log, []);
  leaf.dispatchEvent(event);
  assert.deepEqual(log, ["leaf"], "the flag is cleared when a dispatch ends, so the second dispatch of it runs");
});

test("a passive listener cannot cancel the event; one that is not passive can; the dispatch answers whether none did", () => {
  const passive = new Event("p1", { cancelable: true });
  leaf.addEventListener("p1", (event) => { event.preventDefault(); assert.equal(event.defaultPrevented, false); }, { passive: true });
  assert.equal(leaf.dispatchEvent(passive), true);
  assert.equal(passive.defaultPrevented, false);
  const active = new Event("p2", { cancelable: true });
  leaf.addEventListener("p2", (event) => event.preventDefault(), { passive: false });
  assert.equal(leaf.dispatchEvent(active), false);
  assert.equal(active.defaultPrevented, true);
  const notCancelable = new Event("p3");
  leaf.addEventListener("p3", (event) => event.preventDefault());
  assert.equal(leaf.dispatchEvent(notCancelable), true);
});

test("returnValue = false cancels a cancelable event, and reads the opposite of defaultPrevented; srcElement is the target", () => {
  const event = new Event("rv", { cancelable: true });
  assert.equal(event.returnValue, true);
  leaf.addEventListener("rv", (e) => { e.returnValue = false; assert.equal(e.srcElement, leaf); });
  assert.equal(leaf.dispatchEvent(event), false);
  assert.equal(event.returnValue, false);
});

test("a listener is one per (function, capture): the same function added for both passes runs in both, and each is removed by its own flag", () => {
  const log = [];
  const f = (event) => log.push(event.eventPhase);
  outer.addEventListener("two", f, true);
  outer.addEventListener("two", f, false);
  outer.addEventListener("two", f, { capture: true });
  leaf.dispatchEvent(new Event("two", { bubbles: true }));
  assert.deepEqual(log, [1, 3], "the third is the first again");
  outer.removeEventListener("two", f, true);
  log.length = 0;
  leaf.dispatchEvent(new Event("two", { bubbles: true }));
  assert.deepEqual(log, [3]);
  outer.removeEventListener("two", f);
  log.length = 0;
  leaf.dispatchEvent(new Event("two", { bubbles: true }));
  assert.deepEqual(log, []);
});

test("`once` and `signal` still work with the options", () => {
  let n = 0;
  leaf.addEventListener("o", () => n++, { once: true, capture: true });
  leaf.dispatchEvent(new Event("o"));
  leaf.dispatchEvent(new Event("o"));
  assert.equal(n, 1);
  const controller = new AbortController();
  leaf.addEventListener("s", () => n++, { signal: controller.signal, capture: true });
  controller.abort();
  leaf.dispatchEvent(new Event("s"));
  assert.equal(n, 1);
});

test("at the target a capture listener runs before the others, whatever order they were added in", () => {
  const log = [];
  leaf.addEventListener("order", () => log.push("bubble"));
  leaf.addEventListener("order", () => log.push("capture"), true);
  leaf.dispatchEvent(new Event("order"));
  assert.deepEqual(log, ["capture", "bubble"]);
});

test("a listener that throws is reported and the rest run", () => {
  const before = reported.length;
  const log = [];
  leaf.addEventListener("throws", () => { throw new Error("boom"); });
  leaf.addEventListener("throws", () => log.push("after"));
  leaf.dispatchEvent(new Event("throws"));
  assert.deepEqual(log, ["after"]);
  assert.equal(reported.length, before + 1);
  assert.equal(reported[reported.length - 1].message, "boom");
});

test("dispatching an event while it is being dispatched throws InvalidStateError; it can be dispatched again after", () => {
  const event = new Event("again");
  let thrown;
  leaf.addEventListener("again", () => { try { leaf.dispatchEvent(event); } catch (e) { thrown = e; } });
  leaf.dispatchEvent(event);
  assert.equal(thrown && thrown.name, "InvalidStateError");
  thrown = undefined;
  leaf.dispatchEvent(event);
  assert.equal(thrown && thrown.name, "InvalidStateError", "and it was dispatchable again");
});

test("an event a script makes is not trusted; one the runtime marks is", () => {
  const event = new KeyboardEvent("keydown", { key: "a", bubbles: true });
  assert.equal(event.isTrusted, false);
  assert.equal(new Event("x").isTrusted, false);
  let during;
  leaf.addEventListener("t", (e) => { during = e.isTrusted; });
  leaf.dispatchEvent(new Event("t"));
  assert.equal(during, false);
  const trusted = markTrusted(new Event("t"));
  leaf.dispatchEvent(trusted);
  assert.equal(during, true);
});

test("a plain-object event is dispatched as one: it gets its target, current target and phase, and takes its own preventDefault", () => {
  const seen = [];
  leaf.addEventListener("plain", (event) => seen.push([event.target === leaf, event.currentTarget === leaf, event.eventPhase]));
  outer.addEventListener("plain", (event) => seen.push([event.target === leaf, event.currentTarget === outer, event.eventPhase]));
  const event = { type: "plain", bubbles: true, defaultPrevented: false, preventDefault() {} };
  leaf.dispatchEvent(event);
  assert.deepEqual(seen, [[true, true, 2], [true, true, 3]]);
  assert.equal(event.eventPhase, 0);
  assert.equal(event.currentTarget, null);
});

test("the Event constants and the phases are those of DOM", () => {
  assert.deepEqual([Event.NONE, Event.CAPTURING_PHASE, Event.AT_TARGET, Event.BUBBLING_PHASE], [0, 1, 2, 3]);
  assert.deepEqual([Event.prototype.NONE, new Event("x").BUBBLING_PHASE], [0, 3]);
  assert.equal(new Event("x").composed, false);
  assert.equal(new Event("x", { composed: true }).composed, true);
  assert.throws(() => new Event(), TypeError);
  assert.equal(new CustomEvent("c", { detail: 4 }).detail, 4);
});

test("the screen no page attached: an event at it goes to <body>, <html>, the document and the window; its listeners take the options", () => {
  const screen = globalThis.canvas;
  const log = [];
  const all = [screen, document.body, document, globalThis];
  record("tap", all, log, true);
  record("tap", all, log, false);
  screen.dispatchEvent(new Event("tap", { bubbles: true }));
  assert.deepEqual(log, ["window:1", "document:1", "body:1", "canvas:2", "canvas:2", "body:3", "document:3", "window:3"].map((s) => s.replace("canvas", nameOf(screen))));
  let n = 0;
  screen.addEventListener("once", () => n++, { once: true });
  screen.dispatchEvent(new Event("once"));
  screen.dispatchEvent(new Event("once"));
  assert.equal(n, 1, "a canvas's listeners take `once`");
});

test("a canvas runs its `on<type>` property after its listeners, as the runtime does, and for the runtime's own plain events", () => {
  const c = document.createElement("canvas");
  const log = [];
  c.addEventListener("webglcontextlost", () => log.push("listener"));
  c.onwebglcontextlost = () => log.push("handler");
  assert.equal(c.dispatchEvent({ type: "webglcontextlost", defaultPrevented: false }), true);
  assert.deepEqual(log, ["listener", "handler"]);
  c.onwebglcontextlost = null;
  log.length = 0;
  c.dispatchEvent(new Event("webglcontextlost"));
  assert.deepEqual(log, ["listener"]);
});

test("stopPropagation() at the screen keeps the document's and window's listeners from the event", () => {
  const screen = globalThis.canvas;
  const log = [];
  screen.addEventListener("halt", (event) => { log.push("screen"); event.stopPropagation(); });
  document.addEventListener("halt", () => log.push("document"));
  window.addEventListener("halt", () => log.push("window"));
  screen.dispatchEvent(new Event("halt", { bubbles: true }));
  assert.deepEqual(log, ["screen"]);
});

test("the window's and the document's on<type> properties run with their listeners, in the pass that is not capturing, as handlers do", () => {
  const log = [];
  window.onping2 = function (event) { log.push("window.on:" + (this === globalThis) + ":" + event.eventPhase); return false; };
  document.onping2 = function (event) { log.push("document.on:" + (this === document)); };
  window.addEventListener("ping2", () => log.push("window"), true);
  window.addEventListener("ping2", () => log.push("window-bubble"));
  const event = new Event("ping2", { bubbles: true, cancelable: true });
  assert.equal(leaf.dispatchEvent(event), false, "a handler that returns false cancels the event");
  assert.deepEqual(log, ["window", "document.on:true", "window-bubble", "window.on:true:3"]);
  const quiet = new Event("ping2", { cancelable: true });
  log.length = 0;
  leaf.dispatchEvent(quiet);
  assert.deepEqual(log, ["window"], "an event that does not bubble does not reach their handlers");
  window.onping2 = document.onping2 = null;
});

test("window.onerror is called with (message, filename, lineno, colno, error), and cancels the ErrorEvent when it returns true", async () => {
  const { ErrorEvent } = await import("../src/events.js");
  let args;
  window.onerror = (...a) => { args = a; return true; };
  const event = new ErrorEvent("error", { cancelable: true, message: "m", filename: "f.js", lineno: 3, colno: 4, error: "E" });
  assert.equal(window.dispatchEvent(event), false);
  assert.deepEqual(args, ["m", "f.js", 3, 4, "E"]);
  window.onerror = null;
});

if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log("event-dispatch: ok");
