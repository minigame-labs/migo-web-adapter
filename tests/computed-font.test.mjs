// getComputedStyle's font (src/computed-font.js): `font` expanded to its longhands, the longhands inherited, sizes in px.
// Cesium reads `font-size` of an element it styled with `style.font` to place a label's glyphs; the adapter answered "",
// so every offset was NaN and the label collection's bounding sphere with them.
// Run with `node tests/computed-font.test.mjs`.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  getFileSystemManager: () => ({ readFileSync() { throw new Error("none"); } }),
};
await import("../src/index.js");

const computed = (el) => getComputedStyle(el);
const div = (parent = document.body) => { const el = document.createElement("div"); parent.appendChild(el); return el; };

// The browser's defaults, at the root and below it.
{
  const el = div();
  const cs = computed(el);
  assert.equal(cs.getPropertyValue("font-size"), "16px");
  assert.equal(cs.getPropertyValue("font-weight"), "400");
  assert.equal(cs.getPropertyValue("font-style"), "normal");
  assert.equal(cs.getPropertyValue("font-variant"), "normal");
  assert.equal(cs.getPropertyValue("font-stretch"), "100%");
  assert.equal(cs.getPropertyValue("line-height"), "normal");
  assert.equal(cs.getPropertyValue("font-family"), '"Times New Roman"');
  assert.equal(cs.fontSize, "16px", "and as a property");
}

// `style.font`, the way Cesium styles the div it measures a label's font with.
{
  const el = div();
  el.style.font = "18px sans-serif";
  const cs = computed(el);
  assert.equal(cs.getPropertyValue("font-size"), "18px");
  assert.equal(cs.getPropertyValue("font-family"), "sans-serif");
  assert.equal(cs.getPropertyValue("font-weight"), "400");
  assert.equal(cs.getPropertyValue("line-height"), "normal");
  assert.equal(cs.getPropertyValue("font"), "18px sans-serif");
}

// The whole shorthand, a line height as a ratio, a family list with a name that has a space.
{
  const el = div();
  el.style.font = "italic small-caps bold condensed 12px/1.5 Arial, 'Helvetica Neue', sans-serif";
  const cs = computed(el);
  assert.equal(cs.fontStyle, "italic");
  assert.equal(cs.fontVariant, "small-caps");
  assert.equal(cs.fontWeight, "700");
  assert.equal(cs.fontStretch, "75%");
  assert.equal(cs.fontSize, "12px");
  assert.equal(cs.lineHeight, "18px", "a ratio computes to px");
  assert.equal(cs.fontFamily, 'Arial, "Helvetica Neue", sans-serif');
  assert.equal(cs.font, 'italic small-caps 700 75% 12px / 18px Arial, "Helvetica Neue", sans-serif');
  const spaced = div();
  spaced.style.font = "10px / 2 Open Sans";
  assert.equal(computed(spaced).fontFamily, '"Open Sans"');
  assert.equal(computed(spaced).lineHeight, "20px");
}

// A shorthand that is no font is no declaration: the inherited font stays.
{
  const el = div();
  el.style.font = "bold";
  assert.equal(computed(el).fontSize, "16px");
  assert.equal(computed(el).fontWeight, "400");
  el.style.font = "12px";
  assert.equal(computed(el).fontSize, "16px", "a size without a family is invalid");
}

// Longhands, and the units a size comes in.
{
  const parent = div();
  parent.style.fontSize = "20px";
  const child = div(parent);
  assert.equal(computed(child).fontSize, "20px", "inherited");
  child.style.fontSize = "1.5em";
  assert.equal(computed(child).fontSize, "30px", "em is the parent's");
  child.style.fontSize = "50%";
  assert.equal(computed(child).fontSize, "10px");
  child.style.fontSize = "2rem";
  assert.equal(computed(child).fontSize, "32px", "rem is the root's, which is 16px");
  child.style.fontSize = "12pt";
  assert.equal(computed(child).fontSize, "16px");
  child.style.fontSize = "0.75in";
  assert.equal(computed(child).fontSize, "72px");
  child.style.fontSize = "large";
  assert.equal(computed(child).fontSize, "18px", "a keyword");
  child.style.fontSize = "larger";
  assert.equal(computed(child).fontSize, "24px", "a fifth more than the parent's");
  child.style.fontSize = "smaller";
  assert.equal(computed(child).fontSize, "16.6667px");
  child.style.fontSize = "nonsense";
  assert.equal(computed(child).fontSize, "20px", "an invalid size is no declaration");
  child.style.fontSize = "";
  parent.style.fontWeight = "bold";
  assert.equal(computed(child).fontWeight, "700", "the weight inherits");
  child.style.fontWeight = "bolder";
  assert.equal(computed(child).fontWeight, "900");
  child.style.fontWeight = "lighter";
  assert.equal(computed(child).fontWeight, "400");
  child.style.fontWeight = "550";
  assert.equal(computed(child).fontWeight, "550");
  parent.style.lineHeight = "1.5";
  child.style.fontSize = "10px";
  assert.equal(computed(child).lineHeight, "15px", "a ratio inherits as a ratio");
  parent.style.lineHeight = "150%";
  assert.equal(computed(child).lineHeight, "30px", "a percentage inherits as the px it was at the parent");
}

// The page's style sheets, and the root's size for rem.
{
  const style = document.createElement("style");
  style.textContent = "html { font-size: 20px } .big { font: bold 2rem serif } .small { font-size: 0.5em }";
  document.head.appendChild(style);
  const big = div();
  big.className = "big";
  const cs = computed(big);
  assert.equal(cs.fontSize, "40px", "rem is the page's root size");
  assert.equal(cs.fontWeight, "700");
  assert.equal(cs.fontFamily, "serif");
  const small = div();
  small.className = "small";
  assert.equal(computed(small).fontSize, "10px", "half of the root's");
  style.remove ? style.remove() : document.head.removeChild(style);
}

console.log("computed-font: ok");
