// Custom elements (src/custom-elements.js): what a page's classes hear, and when, as Chromium 155 has it.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {}, createImage: () => ({}), createCanvas: () => ({ width: 0, height: 0, getContext: () => ({}), toDataURL: () => "data:," }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
const reported = [];
globalThis.reportError = (error) => { reported.push(error.message); }; // the runtime's
await import("../src/index.js");
const { document, customElements, HTMLElement, HTMLUnknownElement } = globalThis;

const log = [];
const heard = () => log.splice(0).join(" ");
const make = (observed = []) => class extends HTMLElement {
  static observedAttributes = observed;
  constructor() { super(); this.made = true; log.push(`new:${this.localName}[${this.getAttributeNames()}](${this.childNodes.length})`); }
  connectedCallback() { log.push(`in:${this.id || this.localName}(${this.childNodes.length})`); }
  disconnectedCallback() { log.push(`out:${this.id || this.localName}`); }
  attributeChangedCallback(name, before, now) { log.push(`${name}:${before}>${now}`); }
};

// Defined first: made by its constructor, told of its attributes and of the document.
class First extends make(["position"]) {}
customElements.define("x-first", First);
assert.equal(customElements.get("x-first"), First);
assert.equal(customElements.getName(First), "x-first");
{
  const element = document.createElement("X-First");
  assert.ok(element instanceof First && element instanceof HTMLElement && element.made);
  assert.deepEqual([element.tagName, element.localName, heard()], ["X-FIRST", "x-first", "new:x-first[](0)"]);
  element.setAttribute("position", "1 2 3");
  element.setAttribute("other", "x");
  element.setAttribute("position", "1 2 3");
  element.removeAttribute("position");
  element.removeAttribute("position");
  assert.equal(heard(), "position:null>1 2 3 position:1 2 3>1 2 3 position:1 2 3>null");
  document.body.appendChild(element);
  assert.equal(heard(), "in:x-first(0)");
  element.remove();
  assert.equal(heard(), "out:x-first");
  assert.ok(new First() instanceof First);
  assert.equal(heard(), "new:x-first[](0)");
}

// In markup: made whole -- its attributes, its children -- and then the class's, outer first; and all of it before the next
// line of the script.
document.body.innerHTML = '<x-first id="a" position="0 1 0"><x-first id="b"></x-first>text</x-first><p>after</p>';
assert.equal(heard(), "new:x-first[id,position](2) position:null>0 1 0 in:a(2) new:x-first[id](0) in:b(0)");
{
  const [a, b] = [document.getElementById("a"), document.getElementById("b")];
  assert.ok(a instanceof First && b.made && b.parentNode === a);
  a.replaceWith(b);
  assert.equal(heard(), "out:b in:b(0) out:a", "each is told all of its own");
  const detached = document.createElement("div");
  detached.innerHTML = "<x-first></x-first>";
  assert.deepEqual([heard(), detached.firstChild instanceof First], ["new:x-first[](0)", true], "in the document or out of it");
  const fragment = document.createElement("template");
  fragment.innerHTML = "<x-first></x-first>";
  assert.deepEqual([heard(), fragment.content.firstChild instanceof First], ["", false], "a template's stay as they are");
  customElements.upgrade(fragment.content);
  assert.deepEqual([heard(), detached.firstChild instanceof First], ["", true]);
  assert.equal(fragment.content.firstChild instanceof First, false);
  const copy = b.cloneNode(true);
  assert.ok(copy instanceof First && copy !== b);
  assert.equal(heard(), "new:x-first[id](0)");
  const template = document.createElement("template");
  template.innerHTML = '<x-first position="9"></x-first>';
  document.body.replaceChildren(document.importNode(template.content, true));
  assert.equal(heard(), "new:x-first[position](0) position:null>9 out:b in:x-first(0)");
}

// Defined after: what is in the document is upgraded then, what is not when it enters it.
{
  const waiting = customElements.whenDefined("x-later");
  assert.equal(customElements.whenDefined("x-later"), waiting);
  document.body.innerHTML = '<x-later id="one" size="4"><b></b></x-later>';
  const outside = document.createElement("x-later");
  outside.id = "two";
  outside.kept = 7;
  const one = document.getElementById("one");
  assert.equal(document.querySelector("x-later:defined"), null);
  assert.ok(one instanceof HTMLElement && !(one instanceof HTMLUnknownElement));
  heard();
  class Later extends make(["size"]) {}
  customElements.define("x-later", Later);
  assert.equal(heard(), "new:x-later[id,size](1) size:null>4 in:one(1)");
  assert.equal(document.getElementById("one"), one, "the element it was");
  assert.ok(one instanceof Later && one.made);
  assert.equal(document.querySelector("x-later:defined"), one);
  assert.equal(await waiting, Later);
  document.body.appendChild(outside);
  assert.equal(heard(), "new:x-later[id](0) in:two(0)");
  assert.deepEqual([outside.kept, outside instanceof Later], [7, true]);
}

// A constructor that throws is reported; what a page gets is an unknown element, or the one it had.
{
  document.body.innerHTML = "";
  heard();
  class Broken extends HTMLElement { constructor() { super(); throw new Error("no"); } }
  document.body.innerHTML = "<x-broken></x-broken>";
  customElements.define("x-broken", Broken);
  assert.ok(document.createElement("x-broken") instanceof HTMLUnknownElement);
  class Full extends HTMLElement { constructor() { super(); this.setAttribute("a", "b"); } }
  customElements.define("x-full", Full);
  assert.ok(document.createElement("x-full") instanceof HTMLUnknownElement);
  class Loud extends HTMLElement { connectedCallback() { throw new Error("loud"); } }
  customElements.define("x-loud", Loud);
  document.body.innerHTML = '<x-loud></x-loud><x-first id="z"></x-first>';
  assert.equal(heard(), "new:x-first[id](0) in:z(0)", "the rest are told all the same");
  assert.deepEqual(reported, ["no", "no", "Failed to execute 'createElement' on 'Document': The result must not have attributes", "loud"]);
}

// What it refuses.
const refused = (run, name) => assert.throws(run, (error) => error.name === name, name);
refused(() => customElements.define("nodash", class extends HTMLElement {}), "SyntaxError");
refused(() => customElements.define("X-Upper", class extends HTMLElement {}), "SyntaxError");
refused(() => customElements.define("font-face", class extends HTMLElement {}), "SyntaxError");
refused(() => customElements.define("x-first", class extends HTMLElement {}), "NotSupportedError");
refused(() => customElements.define("x-second", First), "NotSupportedError");
refused(() => customElements.define("x-button", class extends HTMLElement {}, { extends: "button" }), "NotSupportedError");
refused(() => customElements.define("x-arrow", () => {}), "TypeError");
refused(() => new globalThis.CustomElementRegistry(), "TypeError");
await assert.rejects(customElements.whenDefined("nodash"), (error) => error.name === "SyntaxError");
assert.equal(customElements.get("x-none"), undefined);
assert.equal(Object.prototype.toString.call(customElements), "[object CustomElementRegistry]");

// A class written for ES5 constructs through Reflect, as the usual shim has it.
function Old() { return Reflect.construct(HTMLElement, [], Old); }
Old.prototype = Object.create(HTMLElement.prototype, { constructor: { value: Old } });
Old.prototype.connectedCallback = () => log.push("old");
customElements.define("x-old", Old);
document.body.appendChild(document.createElement("x-old"));
assert.equal(heard(), "old");

// A page may put a function of its own in the place of every interface, as A-Frame 1.4's document-register-element does: an
// attribute an interface reflects is still its own to read, and a copy is still made by the interface.
{
  const were = new Map();
  for (const name of ["HTMLScriptElement", "HTMLInputElement", "HTMLDivElement", "HTMLAudioElement", "HTMLElement", "Text"]) {
    const { prototype } = globalThis[name];
    were.set(prototype, prototype.constructor);
    prototype.constructor = function () { throw new Error("the page's"); };
  }
  const script = document.createElement("script");
  script.src = "a.js";
  const input = document.createElement("input");
  input.type = "text";
  assert.deepEqual([script.getAttribute("src"), input.getAttribute("type")], ["a.js", "text"]);
  const div = document.createElement("div");
  div.innerHTML = "<b>one</b><i>two</i>";
  assert.equal(div.cloneNode(true).innerHTML, "<b>one</b><i>two</i>");
  for (const [prototype, constructor] of were) prototype.constructor = constructor;
}

console.log("custom elements: all passed");
