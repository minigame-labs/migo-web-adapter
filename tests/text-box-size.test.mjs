// A box that is its text (src/layout.js textBoxSize, element.js offsetWidth / offsetHeight): an absolutely positioned,
// fixed, floated or inline-block element of `width: auto`, or an inline one, holding only text, is as big as its text in
// its font -- the sizes Chromium 155 gives. Pages measure web fonts by it: lime (OpenFL, HaxeFlixel) and WebFont Loader
// poll an off-page span's offsetWidth until the web font's arrival changes it. Every element was the window's width,
// so the width never changed, each font timed out, and a game that waited without an end never started. Run with `node tests/text-box-size.test.mjs`.
import assert from "node:assert/strict";

// A 2D context whose advance is half the font's size a character -- 0.6 of it in the family "Pixel" once it has
// been registered -- and whose font is 0.9 of its size above the baseline and 0.25 below.
const registered = new Set();
const fonts = [];
const sizeOf = (font) => parseFloat(/([0-9.]+)px/.exec(font)[1]);
const context = () => ({
  font: "10px sans-serif",
  measureText(text) {
    fonts.push(this.font);
    const size = sizeOf(this.font);
    const per = registered.has("Pixel") && /Pixel/.test(this.font) ? 0.6 : 0.5;
    const spacing = parseFloat(this.letterSpacing) || 0;
    return { width: Array.from(text).length * (size * per + spacing), fontBoundingBoxAscent: 0.9 * size, fontBoundingBoxDescent: 0.25 * size };
  },
});
const hostCanvas = () => ({
  _w: 300, _h: 150, style: {}, getContext: (type) => (type === "2d" ? context() : null), toDataURL: () => "data:,",
  get width() { return this._w; }, set width(v) { this._w = v; },
  get height() { return this._h; }, set height(v) { this._h = v; },
  setAttribute() {}, getAttribute: () => null, removeAttribute() {},
});
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "zh-CN", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  loadFont(path, family) { if (/missing/.test(path)) return null; registered.add(family); return family; },
  createImage: () => ({}), createCanvas: hostCanvas,
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
const { document } = globalThis;
assert.equal(globalThis.innerWidth, 390);

const make = (tag, style, text) => {
  const el = document.createElement(tag);
  Object.assign(el.style, style);
  el.textContent = text;
  document.body.appendChild(el);
  return el;
};

const task = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

// The page's fonts: `@font-face` rules, whose files the adapter fetches at once.
const sheet = document.createElement("style");
sheet.textContent = "@font-face { font-family: 'Pixel'; src: url(pixel.ttf); } @font-face { font-family: 'Gone'; src: url(missing.ttf); }";
document.head.appendChild(sheet);
await task(20);
assert.ok(registered.has("Pixel"), "the rule's file is registered before any text needs it");

// An older lime's wait (lime.app.Preloader.loadFont), word for word what it does: the width in the fallback family, the
// width in the font, and then every 50 ms until the two differ, for as long as it takes.
const lime = make("span", {
  position: "absolute", left: "-10000px", top: "-10000px", fontSize: "300px", fontFamily: "sans-serif",
  fontVariant: "normal", fontStyle: "normal", fontWeight: "normal", letterSpacing: "0",
}, "giItT1WQy@!-/#");
const fallback = lime.offsetWidth;
assert.equal(fallback, 2100, "fourteen characters at 150px: a box off the page's left side has room for one line of them");
assert.equal(lime.offsetHeight, 345, "one line of the font's ascent and descent");
lime.style.fontFamily = "'Pixel', sans-serif";
assert.equal(lime.offsetWidth, fallback, "the first text laid out in a face is in the fallback family, as while a browser fetches it");
assert.match(fonts.at(-1), /^300px sans-serif$/);
await task(20);
assert.equal(lime.offsetWidth, 2520, "then the font is there and the width changes, which is what lime waits for");
assert.match(fonts.at(-1), /^300px .*Pixel.*sans-serif$/, "measured in the element's own font");

// A face whose file is not there stays out of use; one the page loads itself is in use once it has.
lime.style.fontFamily = "'Gone', 'Pixel', sans-serif";
lime.offsetWidth;
await task(20);
assert.equal(lime.offsetWidth, 2520);
assert.ok(!/Gone/.test(fonts.at(-1)));
sheet.textContent += " @font-face { font-family: 'Pixel Two'; src: url(two.ttf); }";
await document.fonts.load("20px 'Pixel Two'");
await task(20);
await document.fonts.load("20px 'Pixel Two'");
make("span", { fontFamily: "'Pixel Two'" }, "a").offsetWidth;
assert.match(fonts.at(-1), /Pixel Two/, "document.fonts.load() is a page asking for the face");

// An inline span: its text's advance and its font's height, its padding and borders added; it has no client box.
const inline = make("span", { padding: "3px 5px", border: "2px solid red", fontSize: "20px", fontFamily: "sans-serif" }, "Hello world");
assert.equal(inline.offsetWidth, 110 + 10 + 4);
assert.equal(inline.offsetHeight, 23 + 6 + 4, "an inline box is its font's ascent and descent high, not its line height");
assert.equal(inline.clientWidth, 0);

// An inline-block's height is its line height; its client box is without its border.
const block = make("span", { display: "inline-block", lineHeight: "30px", fontSize: "20px", border: "2px solid red" }, "Hello");
assert.deepEqual([block.offsetHeight, block.clientHeight, block.offsetWidth, block.clientWidth], [34, 30, 54, 50]);
assert.equal(make("div", { cssFloat: "left", fontSize: "20px" }, "Hello").offsetWidth, 50, "a float shrinks to its text");
assert.equal(make("span", { position: "absolute", fontSize: "20px", letterSpacing: "5px" }, "Hello").offsetWidth, 75);

// White space collapses, and none is at the line's ends.
assert.equal(make("span", { position: "absolute", fontSize: "20px" }, "  a \n  b  ").offsetWidth, 30);

// Text wider than the room its box has breaks into lines, and the box is as wide as the room: the window's 390 px
// without the body's 8 px margin, or without the box's own inset and margins. Sixty words of 100 px with a space of 20.
document.body.style.margin = "8px";
const long = "words ".repeat(60).trim();
const size = (style, text = long) => { const el = make("span", { fontSize: "40px", ...style }, text); return [el.offsetWidth, el.offsetHeight]; };
assert.deepEqual(size({ position: "absolute" }), [382, 20 * 46], "three words a line");
assert.deepEqual(size({ position: "absolute", left: "100px" }), [290, 30 * 46]);
assert.deepEqual(size({ position: "absolute", right: "100px" }), [290, 30 * 46]);
assert.deepEqual(size({ position: "absolute", left: "100px", margin: "20px" }), [250, 30 * 46]);
assert.deepEqual(size({ position: "absolute", left: "-10000px" }), [60 * 120 - 20, 46]);
assert.deepEqual(size({ position: "absolute", whiteSpace: "nowrap" }), [60 * 120 - 20, 46]);
assert.deepEqual(size({ position: "absolute" }, "W".repeat(60)), [1200, 46], "a word has no place to break");
assert.deepEqual(size({ position: "absolute" }, "abcd-".repeat(12)), [382, 4 * 46], "a hyphen has");
assert.deepEqual(size({ position: "absolute", left: "100px", right: "50px" }, "hi"), [240, 46], "between two insets it fills what is there");

// Sizes of its own.
assert.deepEqual(size({ position: "absolute", width: "100px", padding: "10px" }, "Hello"), [120, 66]);
assert.deepEqual(size({ position: "absolute", width: "100px", padding: "10px", boxSizing: "border-box" }, "Hi"), [100, 66]);
assert.deepEqual(size({ position: "absolute", maxWidth: "110px" }, "Hello world"), [110, 92]);
assert.deepEqual(size({ position: "absolute", minWidth: "300px", minHeight: "200px" }, "Hello"), [300, 200]);
assert.deepEqual(size({ position: "absolute", height: "77px" }, "Hello"), [100, 77]);

// The font is the element's computed one, inherited where it is not its own.
const parent = make("div", { fontStyle: "italic", fontWeight: "bold", fontSize: "12px", fontFamily: "serif" }, "");
const child = document.createElement("span");
child.textContent = "ab";
parent.appendChild(child);
assert.equal(child.offsetWidth, 12);
assert.equal(fonts.at(-1), "italic 700 12px serif");
assert.equal(child.getBoundingClientRect().width, 12);

// Any other element is what it was: the window's size.
assert.equal(make("div", { fontSize: "20px" }, "Hello").offsetWidth, 390, "a block in the flow is as wide as its container");
assert.equal(make("span", { position: "absolute", whiteSpace: "pre" }, "Hello").offsetWidth, 390);
const holder = make("span", { position: "absolute" }, "Hello");
holder.appendChild(document.createElement("b"));
assert.equal(holder.offsetWidth, 390, "an element child: the box is not only text");
assert.equal(make("span", { display: "none" }, "Hello").offsetWidth, 0, "one that is not displayed has no box");
const detached = document.createElement("span");
detached.style.position = "absolute";
detached.textContent = "Hello";
assert.equal(detached.offsetWidth, 390, "not in the document");
assert.equal(make("span", { position: "absolute" }, "   ").offsetWidth, 390, "white space only");

console.log("text-box-size: ok");
