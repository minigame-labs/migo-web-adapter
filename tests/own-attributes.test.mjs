// A page's own getAttribute, setAttribute or removeAttribute on an element is not what the element's attributes are
// (src/own-attributes.js): hasAttribute, selectors, reflected properties and the markup read them where they are kept.
import assert from "node:assert/strict";

function host() {
  const kept = {};
  return {
    width: 300, height: 150, style: {}, getContext: () => null,
    setAttribute(name, value) { kept[name] = String(value); },
    getAttribute(name) { return kept[name] ?? null; },
    removeAttribute(name) { delete kept[name]; },
    addEventListener() {}, removeEventListener() {},
  };
}
globalThis.migo = {
  createCanvas: host, createImage: () => ({ addEventListener() {}, removeEventListener() {} }),
  createInnerAudioContext: () => new Proxy({}, { get: (target, key) => (key in target ? target[key] : () => {}), set: (target, key, value) => { target[key] = value; return true; } }),
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize() {}, onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
};
await import("../src/index.js");
const { document } = globalThis;

for (const tag of ["div", "a", "canvas", "img", "audio", "input"]) {
  document.createElement("canvas"); // the first is the screen
  const element = document.createElement(tag);
  document.body.appendChild(element);
  const { setAttribute, getAttribute } = element;
  const calls = [];
  // As A-Frame's entities have it: a component's data for its attribute.
  element.getAttribute = (name) => { calls.push(`get ${name}`); return { active: true }; };
  element.setAttribute = (name) => { calls.push(`set ${name}`); };
  element.removeAttribute = (name) => { calls.push(`remove ${name}`); };

  assert.equal(element.hasAttribute("camera"), false, `${tag}: it has none`);
  assert.equal(document.querySelector("[camera]"), null, tag);
  setAttribute.call(element, "camera", "");
  assert.equal(element.hasAttribute("camera"), true, tag);
  assert.equal(document.querySelector("[camera]"), element, `${tag}: a selector finds the attribute`);
  assert.equal(document.querySelectorAll("[camera='']").length, 1, `${tag}: with its own value`);
  assert.equal(element.id, "", tag);
  element.id = "one";
  assert.equal(document.getElementById("one"), element, tag);
  if (element.toggleAttribute) {
    assert.equal(element.toggleAttribute("camera"), false, tag);
    assert.equal(element.hasAttribute("camera"), false, `${tag}: taken away`);
  }
  if (tag === "div") {
    element.title = "hint";
    assert.equal(element.title, "hint", "a reflected property");
    element.classList.add("lit");
    assert.equal(document.querySelector(".lit"), element);
    for (const text of [`id="one"`, `title="hint"`, `class="lit"`]) assert.ok(element.outerHTML.includes(text), element.outerHTML);
  }
  assert.deepEqual(calls, [], `${tag}: the page's methods are the page's to call`);
  assert.deepEqual(element.getAttribute("camera"), { active: true });
  assert.equal(getAttribute.call(element, "id"), "one");
  element.remove();
}
console.log("own-attributes ok");
process.exit(0);
