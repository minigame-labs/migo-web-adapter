// The page's own objects have their members where WebIDL puts them: on the prototypes of their interfaces, of the kinds Chromium 159
// has them (fixtures/member-kinds-chromium.json: f a method, g a read-only attribute, gs one that can be set).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 720, windowHeight: 1280, screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  onWindowResize: () => {}, createImage: () => ({}),
  createCanvas: () => ({ width: 300, height: 150, toDataURL: () => "data:,", getContext() { return {}; } }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
await new Promise((resolve) => setTimeout(resolve, 20)); // DOMContentLoaded has fired: the page's next canvas is the screen
const inertCanvas = document.implementation.createHTMLDocument("early").createElement("canvas");
const pageCanvas = document.createElement("canvas");

const theirs = JSON.parse(fs.readFileSync(new URL("./fixtures/member-kinds-chromium.json", import.meta.url), "utf8"));
const kind = (d) => ("value" in d ? "f" : d.set ? "gs" : "g");

test("the objects have no members of their own, but the document's location", () => {
  const own = (object) => Object.getOwnPropertyNames(object).filter((name) => !name.startsWith("_"));
  assert.deepEqual([document, navigator, screen, history].map(own), [["location"], [], [], []]);
  assert.deepEqual(Object.keys(document), ["location"]);
});

test("they are instances of their interfaces, which have no constructor", () => {
  for (const [object, name] of [[document, "HTMLDocument"], [navigator, "Navigator"], [screen, "Screen"], [history, "History"]]) {
    assert.equal(Object.getPrototypeOf(object), globalThis[name].prototype, name);
    assert.equal(String(object), `[object ${name}]`);
    assert.throws(() => new globalThis[name](), TypeError);
  }
});

for (const name of Object.keys(theirs)) {
  test(`${name}'s members are of Chromium's kinds`, () => {
    const ours = Object.getOwnPropertyDescriptors(globalThis[name].prototype);
    const apart = Object.keys(ours).filter((member) => theirs[name][member] && theirs[name][member] !== kind(ours[member]));
    // The page is not shown in a window it could be resized out of: its fullscreen attributes have no setters, which do nothing there.
    assert.deepEqual(apart, name === "Document" ? ["fullscreenEnabled", "fullscreenElement", "fullscreen"].filter((member) => apart.includes(member)) : []);
  });
}

test("one redefined on the interface is the object's", () => {
  const change = (Interface, member, descriptor, read) => {
    const was = Object.getOwnPropertyDescriptor(Interface.prototype, member);
    Object.defineProperty(Interface.prototype, member, { ...descriptor, configurable: true });
    const answer = read();
    Object.defineProperty(Interface.prototype, member, was);
    return answer;
  };
  assert.equal(change(Document, "domain", { get: () => "player03.com" }, () => document.domain), "player03.com");
  assert.equal(change(Navigator, "userAgent", { get: () => "mine" }, () => navigator.userAgent), "mine");
  assert.equal(change(Document, "createElement", { value: () => "made" }, () => document.createElement("div")), "made");
  assert.equal(document.domain, "game");
});

test("a member asked of something else is an illegal invocation", () => {
  const get = (Interface, name) => Object.getOwnPropertyDescriptor(Interface.prototype, name).get;
  assert.throws(() => get(Document, "URL").call({}), /^TypeError: Illegal invocation$/);
  assert.throws(() => Document.prototype.createElement.call({}, "a"), /^TypeError: Illegal invocation$/);
  assert.throws(() => Navigator.prototype.userAgent, /^TypeError: Illegal invocation$/);
});

test("a read-only one is not the page's to set, a handler holds functions and objects", () => {
  assert.throws(() => { document.URL = "x"; }, TypeError);
  assert.throws(() => { navigator.userAgent = "x"; }, TypeError);
  document.onclick = 5;
  assert.equal(document.onclick, null);
  let heard = 0;
  document.onclick = () => { heard++; };
  document.dispatchEvent(new Event("click"));
  document.onclick = null;
  document.dispatchEvent(new Event("click"));
  assert.equal(heard, 1);
  assert.equal(navigator.onLine, true);
});

test("a document made from text answers for itself", () => {
  const other = document.implementation.createHTMLDocument("other");
  other.body.appendChild(other.createElement("p"));
  assert.deepEqual([other.title, other.URL, other.hidden, other.defaultView, other.createElement("p").ownerDocument === other], ["other", "about:blank", true, null, true]);
  assert.deepEqual([document.hidden, document.visibilityState], [false, "visible"], "and the page's for itself");
  assert.deepEqual([inertCanvas === globalThis.canvas, pageCanvas === globalThis.canvas], [false, true], "nor is its canvas the screen");
  // DOMPurify takes the lookups off the page's document and calls them on the one it parsed into.
  const { getElementsByTagName, createElement } = document;
  assert.equal(getElementsByTagName.call(other, "p").length, 1);
  assert.equal(createElement.call(other, "p").ownerDocument, other);
  assert.equal(document.getElementsByTagName("p").length, 0);
  // What it does not have is not the page's.
  assert.throws(() => other.elementFromPoint(1, 1), TypeError);
  assert.equal(other.fonts, undefined);
});

test("the screen", () => assert.deepEqual([screen.width, screen.colorDepth, screen.pixelDepth, screen instanceof EventTarget, screen.onchange], [720, 24, 24, true, null]));

test("what a script cannot put in the window's members' place", () => {
  // window-readonly-chromium.json: whether giving the window's member another value took (window-readonly-probe.js).
  const members = JSON.parse(fs.readFileSync(new URL("./fixtures/window-readonly-chromium.json", import.meta.url), "utf8"));
  const theirs = {}, own = {};
  const give = new Function("name", "value", "globalThis[name] = value; return globalThis[name] === value;"); // a page's script: sloppy
  for (const [name, member] of Object.entries(members)) {
    if (member === null || member.replaced === undefined || !(name in globalThis)) continue;
    theirs[name] = member.replaced;
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    own[name] = give(name, { mine: true });
    Object.defineProperty(globalThis, name, before);
  }
  assert.ok(Object.keys(own).length > 25, `${Object.keys(own).length} asked about`);
  assert.deepEqual(own, theirs);
  assert.throws(() => { "use strict"; globalThis.navigator = {}; }, TypeError);
  assert.equal(give("document", {}), false);
  // Cordova's way: the page's navigator is still the browser's.
  new Function(`function Mine() {} Mine.prototype = window.navigator; window.navigator = new Mine();`)();
  assert.equal(typeof navigator.userAgent, "string");
});
