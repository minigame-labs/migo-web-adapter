// A style has every property a browser's has before it is set, reading "" -- how libraries feature-detect -- while what
// is set stays own and enumerable (cssText, Object.keys, the cascade). And Web Animations' getAnimations(): none run here.

import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ width: 0, height: 0, style: {}, getContext: () => ({}), toDataURL: () => "data:," }),
  getFileSystemManager: () => ({ readFileSync: () => "" }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
const { document } = globalThis;
const div = document.createElement("div");
const style = div.style;

// GSAP's _checkPropPrefix: the unprefixed name, if the style has it.
const checkPropPrefix = (property, element) => {
  const s = element.style;
  if (property in s) return property;
  const upper = property.charAt(0).toUpperCase() + property.substr(1);
  for (const prefix of ["O", "Moz", "ms", "Ms", "Webkit"]) if (prefix + upper in s) return prefix + upper;
  return null;
};
for (const p of ["transform", "transformOrigin", "perspective", "filter", "opacity", "backfaceVisibility", "willChange"]) {
  assert.equal(checkPropPrefix(p, div), p, p);
}
assert.equal("notAProperty" in style, false);
assert.equal("MozTransform" in style, false, "no vendor prefixes");

// Unset: "", not undefined, by either name; not own, not enumerable, not declared.
assert.equal(style.transform, "");
assert.equal(style["background-color"], "");
assert.equal(style.cssFloat, "");
assert.deepEqual(Object.keys(style), []);
assert.equal(style.length, 0);
assert.equal(style.cssText, "");
const forIn = [];
for (const k in style) forIn.push(k);
assert.ok(!forIn.includes("transform"), "the properties are not enumerable");

// Set: an own enumerable property with the value written, as before; read back by either name.
style.transform = "translate(10px, 0px)";
assert.ok(Object.prototype.hasOwnProperty.call(style, "transform"));
assert.deepEqual(Object.keys(style), ["transform"]);
assert.equal(style.cssText, "transform: translate(10px, 0px);");
style["background-color"] = "red";
assert.equal(style.backgroundColor, "red");
assert.equal(style.getPropertyValue("background-color"), "red");
style.float = "left";
assert.equal(style.cssFloat, "left");
assert.equal(style.float, "left");
style.zIndex = 3;
assert.equal(style.zIndex, "3", "a number is its digits");
assert.equal(style.getPropertyValue("z-index"), "3");
// Removed: back to "".
style.removeProperty("transform");
assert.equal(style.transform, "");
assert.ok(!Object.keys(style).includes("transform"));
style.cssText = "opacity: 0.5";
assert.equal(style.opacity, "0.5");
assert.equal(style.backgroundColor, "");
// Each element has its own declaration.
assert.equal(document.createElement("span").style.opacity, "");

// getComputedStyle still reads what was set.
div.style.cssText = "transform: scale(2)";
document.body.appendChild(div);
assert.equal(getComputedStyle(div).transform, "matrix(2, 0, 0, 2, 0, 0)");

// Web Animations: nothing runs, on an element, its subtree or the document.
assert.deepEqual(div.getAnimations(), []);
assert.deepEqual(div.getAnimations({ subtree: true }), []);
assert.deepEqual(document.getAnimations(), []);

// Another name of a property reads and writes that property (answers: Chromium 159). enchant.js scales its stage by
// `style[prefix + "Transform"]`; kept as a declaration of its own, no layout read it.
{
  const el = document.createElement("div");
  const s = el.style;
  s.webkitTransform = "scale(2)";
  s.WebkitTransition = "all 1s";
  assert.equal(s.item(0), "transform");
  assert.deepEqual([s.transform, s.webkitTransform, s.WebkitTransform, s["-webkit-transform"], s.getPropertyValue("-webkit-transform")], Array(5).fill("scale(2)"));
  assert.deepEqual(["webkitTransform", "WebkitTransform", "-webkit-transform", "wordWrap", "word-wrap", "webkitLineClamp", "WebkitLineClamp", "-webkit-line-clamp"].filter((name) => !(name in s)), []);
  assert.deepEqual(["-moz-transform", "MozTransform", "msTransform", "webkit-transform"].filter((name) => name in s), []);
  assert.equal(Object.keys(s).includes("webkitTransform"), false);
  s.setProperty("-webkit-transform", "scale(4)", "important");
  assert.deepEqual([s.getPropertyPriority("transform"), s.getPropertyPriority("-webkit-transform"), s.removeProperty("-webkit-transform"), s.transform], ["important", "important", "scale(4)", ""]);
  s.cssText = "-webkit-transform: scale(2); word-wrap: break-word; -webkit-line-clamp: 3";
  assert.equal(s.cssText, "transform: scale(2); overflow-wrap: break-word; -webkit-line-clamp: 3;");
  assert.deepEqual([s.webkitLineClamp, s.WebkitLineClamp], ["3", "3"]);

  // What stands later wins, whichever name either is by; and the layout reads it.
  s.cssText = "position: absolute; left: 0; top: 0; width: 100px; height: 50px; -webkit-transform-origin: 0 0; transform: scale(3); -webkit-transform: scale(2)";
  document.body.appendChild(el);
  assert.deepEqual([el.getBoundingClientRect().width, el.getBoundingClientRect().height], [200, 100]);
  const sheet = document.createElement("style");
  sheet.textContent = ".aliased { position: absolute; left: 0; top: 0; width: 10px; height: 10px; -webkit-transform-origin: 0 0; -webkit-transform: scale(5); -webkit-margin-start: 7px }";
  document.head.appendChild(sheet);
  const ruled = document.createElement("div");
  ruled.className = "aliased";
  document.body.appendChild(ruled);
  assert.deepEqual([ruled.getBoundingClientRect().left, ruled.getBoundingClientRect().width], [7, 50]);
}

console.log("css-properties ok");
