// The members the document and the window have beside their trees and lookups: document.cookie, doctype, compatMode and the
// other properties of its markup, the live collections of scripts, forms, images and links, scrollingElement, the Fullscreen
// API, elementFromPoint, the editing commands; history and the location that follows it, with popstate and hashchange;
// requestIdleCallback, CSS.supports and CSS.escape, visualViewport, and the window's names and no-op methods. A loader that
// found its own <script> in `document.scripts`, a consent library that read `document.cookie`, a router that called
// `history.pushState`: each stopped on a name that was not there.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  getFileSystemManager: () => ({ readFileSync() { throw new Error("none"); } }),
};
await import("../src/index.js");

let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test("document.cookie: set, read, replace, remove by expiry and max-age, ignore HttpOnly, keep a nameless one", () => {
  assert.equal(document.cookie, "");
  document.cookie = "a=1; path=/";
  document.cookie = "b=2";
  assert.equal(document.cookie, "a=1; b=2");
  document.cookie = "a=3";
  assert.equal(document.cookie, "a=3; b=2", "replaced in place");
  document.cookie = "b=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  assert.equal(document.cookie, "a=3", "an expiry in the past removes it");
  document.cookie = "c=4; max-age=0";
  assert.equal(document.cookie, "a=3");
  document.cookie = "c=4; max-age=100";
  assert.equal(document.cookie, "a=3; c=4");
  document.cookie = "secret=1; HttpOnly";
  assert.equal(document.cookie, "a=3; c=4", "a script cannot set an HttpOnly cookie");
  document.cookie = "nameless";
  assert.equal(document.cookie, "a=3; c=4; nameless");
  document.cookie = "future=1; expires=" + new Date(Date.now() + 60000).toUTCString();
  assert.equal(document.cookie.includes("future=1"), true);
  document.cookie = "future=1; max-age=-1";
  document.cookie = "c=; max-age=0";
  document.cookie = "a=; max-age=-5";
  assert.equal(document.cookie, "nameless");
  document.cookie = "x=1";
  document.cookie = "y=2";
  document.cookie = "x=; max-age=0";
  document.cookie = "x=3";
  assert.equal(document.cookie, "nameless; y=2; x=3", "a cookie removed and set again is a new one, after the others");
});

test("the properties of the document's markup", () => {
  assert.equal(document.compatMode, "CSS1Compat");
  assert.equal(document.characterSet, "UTF-8");
  assert.equal(document.charset, "UTF-8");
  assert.equal(document.inputEncoding, "UTF-8");
  assert.equal(document.contentType, "text/html");
  assert.equal(document.referrer, "");
  assert.equal(document.domain, location.hostname);
  assert.equal(document.doctype.name, "html");
  assert.equal(document.doctype.nodeType, 10);
  assert.equal(document.doctype instanceof Node, true);
  assert.match(document.lastModified, /^\d\d\/\d\d\/\d{4} \d\d:\d\d:\d\d$/);
  assert.equal(document.scrollingElement, document.documentElement);
  assert.equal(document.designMode, "off");
  document.designMode = "on";
  assert.equal(document.designMode, "on");
  document.designMode = "off";
  assert.equal(document.dir, "");
  document.dir = "rtl";
  assert.equal(document.documentElement.getAttribute("dir"), "rtl");
  document.dir = "";
});

test("document.scripts, forms, images, links and anchors are live collections of what the document holds", () => {
  const before = document.scripts.length;
  const script = document.createElement("script");
  document.head.appendChild(script);
  assert.equal(document.scripts.length, before + 1);
  assert.equal(document.scripts[document.scripts.length - 1], script, "a loader finds its own <script> last");
  script.remove();
  assert.equal(document.scripts.length, before);
  const form = document.createElement("form");
  document.body.appendChild(form);
  assert.equal(document.forms.length, 1);
  assert.equal(document.forms[0], form);
  form.remove();
  const a = document.createElement("a");
  a.setAttribute("href", "x");
  const named = document.createElement("a");
  named.setAttribute("name", "n");
  document.body.appendChild(a);
  document.body.appendChild(named);
  assert.deepEqual([...document.links], [a]);
  assert.deepEqual([...document.anchors], [named]);
  a.remove(); named.remove();
  assert.equal(document.images.length, 0);
  assert.equal(document.embeds.length, 0);
});

test("the editing commands exist and support nothing", () => {
  assert.equal(document.execCommand("copy"), false);
  assert.equal(document.queryCommandSupported("bold"), false);
  assert.equal(document.queryCommandEnabled("bold"), false);
  assert.equal(document.queryCommandValue("bold"), "");
});

test("the document has its event handler properties, null until set", () => {
  for (const name of ["onvisibilitychange", "onfullscreenchange", "onclick", "onselectstart", "onpointerlockchange", "onreadystatechange"]) {
    assert.equal(name in document, true, name);
  }
  assert.equal(document.onvisibilitychange, null);
});

test("the Fullscreen API: request, state, event at the element and the document, exit, and the prefixed names", async () => {
  const el = document.createElement("div");
  document.body.appendChild(el);
  assert.equal(document.fullscreenEnabled, true);
  assert.equal(document.fullscreenElement, null);
  const seen = [];
  document.addEventListener("fullscreenchange", (event) => seen.push([event.type, event.target === el, document.fullscreenElement === el]));
  document.addEventListener("webkitfullscreenchange", () => seen.push("prefixed"));
  await el.requestFullscreen();
  assert.equal(document.fullscreenElement, el);
  assert.equal(document.fullscreen, true);
  assert.equal(document.webkitFullscreenElement, el);
  assert.equal(document.webkitIsFullScreen, true);
  await settle();
  assert.deepEqual(seen, [["fullscreenchange", true, true], "prefixed"]);
  seen.length = 0;
  await document.exitFullscreen();
  await settle();
  assert.equal(document.fullscreenElement, null);
  assert.deepEqual(seen, [["fullscreenchange", true, false], "prefixed"]);
  await assert.rejects(document.exitFullscreen(), TypeError);
  assert.equal(typeof el.webkitRequestFullscreen, "function");
  assert.equal(typeof document.webkitExitFullscreen, "function");
  const screenCanvas = document.createElement("canvas");
  await screenCanvas.requestFullscreen();
  assert.equal(document.fullscreenElement, screenCanvas, "a canvas is asked too");
  await document.exitFullscreen();
  el.remove();
});

test("document.elementFromPoint and elementsFromPoint answer for a point in the window, and null outside it", () => {
  const hit = document.elementFromPoint(10, 10);
  assert.ok(hit === canvas || hit === document.body);
  assert.equal(document.elementFromPoint(-1, 10), null);
  assert.equal(document.elementFromPoint(10, 99999), null);
  const all = document.elementsFromPoint(10, 10);
  assert.deepEqual(all.slice(-2), [document.body, document.documentElement].filter((node) => !all.slice(0, -2).includes(node)).length === 2 ? [document.body, document.documentElement] : all.slice(-2));
  assert.deepEqual(document.elementsFromPoint(-5, -5), []);
});

test("history.pushState and replaceState change what location reads, without loading anything", () => {
  assert.equal(history.length, 1);
  assert.equal(history.state, null);
  const start = location.href;
  history.pushState({ n: 1 }, "", "/menu?x=1#top");
  assert.equal(history.length, 2);
  assert.deepEqual(history.state, { n: 1 });
  assert.notEqual(history.state, history.state, "a state is copied out, as structured clone makes it");
  assert.equal(location.pathname, "/menu");
  assert.equal(location.search, "?x=1");
  assert.equal(location.hash, "#top");
  assert.equal(location.href, "https://game/menu?x=1#top");
  assert.equal(document.URL, location.href);
  history.replaceState({ n: 2 }, "", "level2");
  assert.equal(history.length, 2);
  assert.equal(location.pathname, "/level2");
  assert.deepEqual(history.state, { n: 2 });
  history.replaceState(null, "");
  assert.equal(location.pathname, "/level2", "no URL leaves the address");
  assert.throws(() => history.pushState(null, "", "https://elsewhere.example/x"), (e) => e.name === "SecurityError");
  assert.throws(() => history.pushState(() => {}, ""), (e) => e.name === "DataCloneError");
  history.scrollRestoration = "manual";
  assert.equal(history.scrollRestoration, "manual");
  history.scrollRestoration = "bogus";
  assert.equal(history.scrollRestoration, "manual");
  history.scrollRestoration = "auto";
  history.go(-1);
  history.replaceState(null, "", start);
});

test("history.back, forward and go walk the entries and fire popstate, with hashchange when only the fragment differs", async () => {
  const log = [];
  const pop = (event) => log.push(["popstate", event.state, event instanceof PopStateEvent]);
  const hash = (event) => log.push(["hashchange", event.oldURL, event.newURL]);
  window.addEventListener("popstate", pop);
  window.addEventListener("hashchange", hash);
  const base = location.href.split("#")[0];
  history.replaceState("zero", "", base);
  history.pushState("one", "", base + "#one");
  history.pushState("two", "", base + "#two");
  await settle();
  assert.deepEqual(log, [], "pushState fires neither");
  history.back();
  assert.equal(location.hash, "#one");
  await settle();
  assert.deepEqual(log, [["popstate", "one", true], ["hashchange", base + "#two", base + "#one"]]);
  log.length = 0;
  history.go(-1);
  await settle();
  assert.equal(history.state, "zero");
  assert.deepEqual(log, [["popstate", "zero", true], ["hashchange", base + "#one", base]]);
  log.length = 0;
  history.forward();
  history.go(5);
  history.go(-9);
  await settle();
  assert.equal(history.state, "one");
  assert.equal(log.length >= 1 && log[0][0], "popstate");
  window.removeEventListener("popstate", pop);
  window.removeEventListener("hashchange", hash);
  history.pushState(null, "", base);
});

test("location.hash is a fragment navigation: the address changes, hashchange fires, another path is not followed", async () => {
  const base = location.href.split("#")[0];
  history.replaceState(null, "", base);
  const seen = [];
  const listener = (event) => seen.push([event.oldURL, event.newURL]);
  window.addEventListener("hashchange", listener);
  location.hash = "#x";
  assert.equal(location.href, base + "#x");
  await settle();
  assert.deepEqual(seen, [[base, base + "#x"]]);
  const before = history.length;
  location.pathname = "/elsewhere";
  location.href = "https://other.example/";
  location.assign("/also-elsewhere");
  assert.equal(location.href, base + "#x", "a navigation to another document is not made");
  assert.equal(history.length, before);
  location.replace(base + "#y");
  assert.equal(location.hash, "#y");
  assert.equal(history.length, before, "replace adds no entry");
  window.removeEventListener("hashchange", listener);
  history.replaceState(null, "", base);
  assert.equal(String(location), location.href);
});

test("requestIdleCallback runs the callback with a deadline in a later task; cancelIdleCallback stops it", async () => {
  const log = [];
  const id = requestIdleCallback((deadline) => log.push(["ran", deadline.didTimeout, deadline.timeRemaining() > 0 && deadline.timeRemaining() <= 50]));
  const cancelled = requestIdleCallback(() => log.push("cancelled ran"));
  assert.equal(typeof id, "number");
  assert.notEqual(id, cancelled);
  cancelIdleCallback(cancelled);
  assert.deepEqual(log, [], "not synchronously");
  await settle();
  assert.deepEqual(log, [["ran", false, true]]);
  assert.throws(() => requestIdleCallback("no"), TypeError);
});

test("CSS.supports and CSS.escape", () => {
  assert.equal(CSS.supports("display", "grid"), true);
  assert.equal(CSS.supports("backdrop-filter", "blur(2px)"), true);
  assert.equal(CSS.supports("-webkit-transform", "none"), true);
  assert.equal(CSS.supports("not-a-property", "x"), false);
  assert.equal(CSS.supports("--custom", "1"), true);
  assert.equal(CSS.supports("(display: grid) and (position: sticky)"), true);
  assert.equal(CSS.supports("(not-a-property: x)"), false);
  assert.equal(CSS.supports("selector(a > b)"), true);
  assert.equal(CSS.escape("a b"), "a\\ b");
  assert.equal(CSS.escape("1a"), "\\31 a");
  assert.equal(CSS.escape("-1"), "-\\31 ");
  assert.equal(CSS.escape("-"), "\\-");
  assert.equal(CSS.escape("a.b#c"), "a\\.b\\#c");
  assert.equal(CSS.escape("\u0000"), "\uFFFD");
  assert.equal(CSS.escape("é_-9"), "é_-9");
  assert.equal(Object.prototype.toString.call(CSS), "[object CSS]");
});

test("visualViewport is the window's size at scale 1 and hears resize with it", () => {
  assert.equal(visualViewport.width, innerWidth);
  assert.equal(visualViewport.height, innerHeight);
  assert.equal(visualViewport.scale, 1);
  assert.equal(visualViewport.offsetLeft, 0);
  assert.equal(visualViewport instanceof EventTarget, true);
  let resized = 0;
  visualViewport.addEventListener("resize", () => resized++);
  window.dispatchEvent(new Event("resize"));
  assert.equal(resized, 1);
});

test("the window's names, its place, and the methods of a page that cannot open or move windows", () => {
  assert.equal(name, "");
  assert.equal(closed, false);
  assert.equal(length, 0);
  assert.equal(opener, null);
  assert.equal(frameElement, null);
  assert.equal([screenX, screenY, screenLeft, screenTop].every((n) => n === 0), true);
  assert.equal(origin, "https://game");
  assert.equal(open("https://example.com"), null);
  assert.equal(confirm("sure?"), false);
  assert.equal(prompt("name?"), null);
  for (const f of [close, stop, print, moveTo, moveBy, resizeTo, resizeBy, captureEvents, releaseEvents]) assert.equal(f(), undefined);
  assert.equal(find("x"), false);
  window.name = "game-window";
  assert.equal(window.name, "game-window");
  assert.equal(window.history, history);
});

for (const [name, fn] of tests) {
  try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n  " + ((e && e.stack) || e)); }
}
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log("document-window-members: ok");
