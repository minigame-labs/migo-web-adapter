// Where things are laid out, in CSS pixels of the window: what the composite (display.js) draws a canvas into, and what the
// observers (resize-observer.js, intersection-observer.js) measure. Its own module so the three need not import each other.
// Every value is what the cascade gives the element (style-sheets.js: its style attribute over the page's style sheets),
// over what a browser's own style sheet gives it (`body { margin: 8px }`, a canvas inline, a <div> a block).
//
// A canvas is laid out where CSS puts it in its document: inside each of its ancestors, from the root down. A game's page
// centres its canvas with its ancestors far more often than with the canvas's own style -- a body that is a flex or grid
// container centring what it holds, a wrapper with `margin: 0 auto`, a `text-align: center`, the body's own margin -- and
// the canvas's own box alone put Six and Seven (js13k 2026), which Chromium shows at 120, 505 in a 720 x 1280 window, at
// the window's corner. What is laid out is the canvas's line of ancestors and the canvas, each the one box its parent
// holds, with the other items of its flex containers: the boxes beside them in a block -- a heading above the canvas, the
// text of a score -- are not, as the adapter lays out no text. Within that, the layout is CSS's:
// - block flow: a block fills its containing block's width, its `auto` margins share what is left (`margin: 0 auto`
//   centres it); a block's first child's top margin and its last child's bottom margin join the block's own when nothing
//   lies between them (margin collapsing); an inline-level box (a canvas is one) sits on a line of its block, placed by
//   `text-align` and resting on the line's baseline, with the font's descent beneath it (the line box is that much
//   taller than the canvas: 4 px at 16 px);
// - a flex container's items, on the lines it breaks them into: their main sizes from their own, their flex basis or their content, grown or
//   shrunk to fit, placed by `justify-content`, their gap, order and auto margins -- the header and the footer beside the
//   area a game fills. A text in one beside the canvas's counts as one line of no width. The canvas's cross size stretched to the line (`align-items: normal`) or placed by
//   `align-items` / `align-self`; the line as tall as the container when the container's height is definite or its
//   min-height / max-height clamps it;
// - a grid container's one item, in an implicit grid of one auto track each way: the tracks stretched to the container
//   or sized to the item and placed by `justify-content` / `align-content` (`place-content`), the item placed in its cell
//   by `justify-self` / `align-self` (`place-items`; a canvas, being replaced, starts rather than stretches by default);
// - `position`: relative offsets, absolute boxes in their positioned ancestor's padding box (or the window), fixed boxes
//   in the window, each at its insets, or where it would have been in the flow when they are `auto`, with auto margins
//   centring one placed by both of its insets (`inset: 0; margin: auto`);
// - `translate`, `rotate`, `scale` and `transform`, about the `transform-origin`, the canvas's own and its ancestors': a
//   box they turn, skew or mirror is where its four corners land (`placementOf`), and its box is what holds them;
// - `aspect-ratio`, and a width or height of `-webkit-fill-available` (`stretch`).
// Lengths: px, %, vw, vh, vmin, vmax (and their s/d/l forms), em, rem, and calc(), min(), max() and clamp() of them. A
// document is laid out in no-quirks mode: the adapter's document says it is one ("CSS1Compat").
//
// Laid out against Chromium 159, the canvases of 400 js13k games (a sample of every seventh, 344 canvases in no-quirks
// pages) land where Chromium puts them, but for those a box beside their ancestors in a block moves: a heading above.
import { animatedValues, updateStyles } from "./animated-values.js";
import { attributeValue } from "./own-attributes.js";
import { cascadedValue, cascadesAreVolatile, cascadeVersion, withCascadePass } from "./style-sheets.js";
import { CSSStyleDeclaration, stylePriorityGeneration } from "./css-style.js";
import { computedFont } from "./computed-font.js";
import { layoutFamilies } from "./font-face.js";
import { flatChildren, flatParent, isSlotted } from "./shadow-tree.js";

const NUMBER = String.raw`([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)`;
const CSS_LENGTH = new RegExp(String.raw`^\s*${NUMBER}\s*(px|%|[sdl]?vw|[sdl]?vh|[sdl]?vmin|[sdl]?vmax|em|rem|in|cm|mm|q|pt|pc)?\s*$`, "i");
const MATH_FUNCTION = /^\s*(?:calc|min|max|clamp)\(/i;

// ---- the user agent's style sheet, for what the layout reads -----------------------------------------------------------

const BLOCK_ELEMENTS = new Set(["HTML", "BODY", "DIV", "SECTION", "MAIN", "ARTICLE", "HEADER", "FOOTER", "NAV", "ASIDE", "P",
  "H1", "H2", "H3", "H4", "H5", "H6", "HGROUP", "CENTER", "FORM", "FIGURE", "FIGCAPTION", "UL", "OL", "DL", "DD", "DT",
  "BLOCKQUOTE", "PRE", "ADDRESS", "FIELDSET", "LEGEND", "DETAILS", "SUMMARY", "DIALOG", "MENU", "SEARCH", "HR"]);
const ONE_EM_ABOVE_AND_BELOW = new Set(["P", "PRE", "UL", "OL", "DL", "BLOCKQUOTE", "FIGURE"]);

// What a document has for its own use and shows nothing of (HTML 15.3.1).
const UNDISPLAYED = new Set(["AREA", "BASE", "DATALIST", "HEAD", "LINK", "META", "NOSCRIPT", "PARAM", "SCRIPT", "STYLE", "TEMPLATE", "TITLE"]);

function userAgentValue(element, key) {
  const tag = String(element.tagName || "").toUpperCase();
  switch (key) {
    case "display":
      if (UNDISPLAYED.has(tag)) return "none";
      return BLOCK_ELEMENTS.has(tag) ? "block" : tag === "LI" ? "list-item" : tag === "TABLE" ? "table" : tag === "SLOT" ? "contents" : "inline";
    case "marginTop": case "marginBottom":
      return tag === "BODY" ? "8px" : ONE_EM_ABOVE_AND_BELOW.has(tag) ? "1em" : "";
    case "marginLeft": case "marginRight":
      return tag === "BODY" ? "8px" : tag === "BLOCKQUOTE" || tag === "FIGURE" ? "40px" : "";
    case "paddingLeft":
      return tag === "UL" || tag === "OL" ? "40px" : "";
    default:
      return "";
  }
}

const valueOf = (element, key) => {
  const value = cascadedValue(element, key);
  if (value === undefined || value === null || value === "") return userAgentValue(element, key);
  return typeof value === "number" ? String(value) : String(value).trim();
};
const keywordOf = (element, key) => valueOf(element, key).toLowerCase();

/// What an element's own `zoom` multiplies its lengths by (CSS Viewport 1): a number or a percentage above 0; anything else
/// is 1.
export function zoomFactor(text) {
  if (text === "") return 1;
  const factor = numberOf(text, NO_VIEW, 16);
  return factor !== null && factor > 0 ? factor : 1;
}
const NO_VIEW = { width: 0, height: 0, rootFontSize: 16 };

/// What the lengths of `element` are multiplied by where it is drawn (`currentCSSZoom`): its `zoom` and that of everything
/// it is in; 1 for one that is not displayed.
export function zoomOf(element) {
  if (!element.isConnected) return 1;
  let zoom = 1;
  for (let node = element; node && typeof node === "object" && node.nodeType !== 9 && node.nodeType !== 11; node = flatParent(node)) {
    if (keywordOf(node, "display") === "none") return 1;
    zoom *= zoomFactor(valueOf(node, "zoom"));
  }
  return zoom;
}

// One dimension in px: `n` of `unit`, a percentage of `basis` (null when it resolves to nothing). A `view` with a `zoom`
// gives the lengths of an element drawn that many times as large: all but a percentage, whose basis is.
function pixelsOf(n, unit, basis, view, fontSize) {
  if (unit === "%") return basis === null || basis === undefined ? null : (n / 100) * basis;
  const px = absolutePixelsOf(n, unit, view, fontSize);
  return px === null ? null : px * (view.zoom ?? 1);
}
function absolutePixelsOf(n, unit, view, fontSize) {
  switch (unit.toLowerCase().replace(/^[sdl](?=v)/, "")) {
    case "": case "px": return n;
    case "vw": return (n / 100) * view.width;
    case "vh": return (n / 100) * view.height;
    case "vmin": return (n / 100) * Math.min(view.width, view.height);
    case "vmax": return (n / 100) * Math.max(view.width, view.height);
    case "em": return n * fontSize;
    case "rem": return n * view.rootFontSize;
    case "in": return n * 96;
    case "cm": return (n * 96) / 2.54;
    case "mm": return (n * 96) / 25.4;
    case "q": return (n * 96) / 101.6;
    case "pt": return (n * 4) / 3;
    case "pc": return n * 16;
    default: return null;
  }
}

const MATH_TOKEN = /\s*(?:([a-z-]+)\(|((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?|([()+\-*/,]))/iy;

/// A math function -- `calc()`, `min()`, `max()`, `clamp()`, nested -- as { length } (px) or { number }, or null when it
/// is not one that can be resolved: a unit `dimension` does not know, a percentage of nothing, a type error. `dimension`
/// has the number of what the function is a length of, px or another, for so many of a unit.
function mathOf(text, dimension) {
  const tokens = [];
  MATH_TOKEN.lastIndex = 0;
  const source = String(text);
  while (MATH_TOKEN.lastIndex < source.length) {
    const at = MATH_TOKEN.lastIndex;
    const m = MATH_TOKEN.exec(source);
    if (!m) { if (/^\s*$/.test(source.slice(at))) break; return null; }
    if (m[1] !== undefined) tokens.push({ fn: m[1].toLowerCase() });
    else if (m[2] !== undefined) {
      if (m[3] === undefined) tokens.push({ number: Number(m[2]) });
      else {
        const length = dimension(Number(m[2]), m[3]);
        if (length === null) return null;
        tokens.push({ length });
      }
    } else tokens.push({ op: m[4] });
  }
  let i = 0;
  const peek = () => tokens[i];
  const isOp = (t, op) => t && t.op === op;
  // A sign directly before a number or a parenthesis, where no value precedes it, is the value's own.
  function factor() {
    const t = tokens[i++];
    if (!t) throw 0;
    if (t.number !== undefined) return { number: t.number };
    if (t.length !== undefined) return { length: t.length };
    if (isOp(t, "-") || isOp(t, "+")) {
      const v = factor();
      return t.op === "+" ? v : v.length !== undefined ? { length: -v.length } : { number: -v.number };
    }
    if (isOp(t, "(")) { const v = sum(); if (!isOp(tokens[i++], ")")) throw 0; return v; }
    if (t.fn) {
      const args = [sum()];
      while (isOp(peek(), ",")) { i++; args.push(sum()); }
      if (!isOp(tokens[i++], ")")) throw 0;
      const kind = args[0].length !== undefined ? "length" : "number";
      if (args.some((a) => (a.length !== undefined ? "length" : "number") !== kind)) throw 0;
      const values = args.map((a) => a[kind]);
      let v;
      if (t.fn === "calc" && values.length === 1) v = values[0];
      else if (t.fn === "min") v = Math.min(...values);
      else if (t.fn === "max") v = Math.max(...values);
      else if (t.fn === "clamp" && values.length === 3) v = Math.max(values[0], Math.min(values[1], values[2]));
      else throw 0;
      return { [kind]: v };
    }
    throw 0;
  }
  function product() {
    let v = factor();
    while (isOp(peek(), "*") || isOp(peek(), "/")) {
      const op = tokens[i++].op;
      const w = factor();
      if (op === "*") {
        if (v.number !== undefined && w.number !== undefined) v = { number: v.number * w.number };
        else if (v.number !== undefined) v = { length: v.number * w.length };
        else if (w.number !== undefined) v = { length: v.length * w.number };
        else throw 0;
      } else {
        if (w.number === undefined || w.number === 0) throw 0;
        v = v.number !== undefined ? { number: v.number / w.number } : { length: v.length / w.number };
      }
    }
    return v;
  }
  function sum() {
    let v = product();
    while (isOp(peek(), "+") || isOp(peek(), "-")) {
      const sign = tokens[i++].op === "+" ? 1 : -1;
      const w = product();
      if ((v.length !== undefined) !== (w.length !== undefined)) throw 0;
      v = v.length !== undefined ? { length: v.length + sign * w.length } : { number: v.number + sign * w.number };
    }
    return v;
  }
  try {
    const v = factor();
    return i === tokens.length ? v : null;
  } catch {
    return null;
  }
}

/// A CSS length the layout can resolve against `basis` (what 100% is; null when a percentage resolves to nothing, as one
/// of an indefinite height does), or null -- `auto`, a keyword, what it cannot resolve.
function lengthOf(value, basis, view, fontSize) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (MATH_FUNCTION.test(String(value))) {
    const v = mathOf(value, (n, unit) => pixelsOf(n, unit, basis, view, fontSize));
    if (!v) return null;
    return v.length !== undefined ? v.length : v.number === 0 ? 0 : null;
  }
  const match = CSS_LENGTH.exec(String(value));
  if (!match) return null;
  return pixelsOf(Number(match[1]), match[2] || "px", basis, view, fontSize);
}

/// `text`, a CSS length on `element`, in px, a percentage being of `basis`; null where it is none.
export function lengthIn(element, text, basis = null) {
  const root = globalThis.document && globalThis.document.documentElement;
  const view = { width: +globalThis.innerWidth || 0, height: +globalThis.innerHeight || 0, rootFontSize: (root && parseFloat(computedFont(root).fontSize)) || 16 };
  return lengthOf(text, basis, view, parseFloat(computedFont(element).fontSize) || 16);
}

const TIME_UNITS = { ms: 1, s: 1000 };
const CSS_TIME = new RegExp(String.raw`^\s*${NUMBER}(ms|s)\s*$`, "i");

/// `text`, a CSS time or a math function giving one, in milliseconds; null where it is none.
export function timeIn(text) {
  if (MATH_FUNCTION.test(text)) {
    const v = mathOf(text, (n, unit) => (unit.toLowerCase() in TIME_UNITS ? n * TIME_UNITS[unit.toLowerCase()] : null));
    return v && v.length !== undefined ? v.length : null;
  }
  const match = CSS_TIME.exec(text);
  return match === null ? null : Number(match[1]) * TIME_UNITS[match[2].toLowerCase()];
}

/// `text`, a CSS number or a math function giving one, on `element`; null where it is none.
export function numberIn(element, text) {
  return numberOf(text, { width: +globalThis.innerWidth || 0, height: +globalThis.innerHeight || 0, rootFontSize: 16 }, parseFloat(computedFont(element).fontSize) || 16);
}

/// A CSS number, or a percentage as one (`scale: 50%`), or a math function giving one; null when it is not.
function numberOf(value, view, fontSize) {
  const text = String(value).trim();
  if (MATH_FUNCTION.test(text)) {
    const v = mathOf(text, (n, unit) => pixelsOf(n, unit, null, view, fontSize));
    return v && v.number !== undefined ? v.number : null;
  }
  const n = text.endsWith("%") ? Number(text.slice(0, -1)) / 100 : Number(text);
  return text !== "" && Number.isFinite(n) ? n : null;
}

const BORDER_STYLES = new Set(["none", "hidden", "dotted", "dashed", "solid", "double", "groove", "ridge", "inset", "outset"]);
const BORDER_WIDTHS = { thin: 1, medium: 3, thick: 5 };

// The tokens of a value, split at the spaces outside parentheses: `translate(calc(50% - 4px), 0) scale(2)` is two.
function tokensOf(value, separator = /\s/) {
  const out = [];
  let depth = 0;
  let current = "";
  for (const ch of String(value)) {
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && separator.test(ch)) {
      if (current.trim() !== "") out.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim() !== "") out.push(current.trim());
  return out;
}

/// A side's border, its `width` in px and its `style`: its `border-<side>-width`, else what `border-<side>`,
/// `border-width` or `border` give it -- 0 when its style is none, as no style is. As it is drawn it is a whole number of the
/// screen's pixels, the part of one left over dropped, and one where it is less than that (CSS Borders 4, 3.3).
const borderOf = (element, side, view, fontSize) => {
  const { width } = borderSideOf(element, side, view, fontSize);
  const ratio = +globalThis.devicePixelRatio > 0 ? +globalThis.devicePixelRatio : 1;
  return width > 0 ? Math.max(1, Math.floor(width * ratio + 1e-6)) / ratio : 0;
};
function borderSideOf(element, side, view, fontSize) {
  const named = (keyword) => BORDER_WIDTHS[keyword] * (view.zoom ?? 1);
  const Side = side[0].toUpperCase() + side.slice(1);
  const sideIndex = { top: 0, right: 1, bottom: 2, left: 3 }[side];
  const pick = (list) => list[[0, 1, 2, 3].map((i) => (list.length === 1 ? 0 : list.length === 2 ? i % 2 : list.length === 3 ? (i === 3 ? 1 : i) : i))[sideIndex]];
  let width = null;
  let style = null;
  for (const token of tokensOf(valueOf(element, "border"))) {
    const lower = token.toLowerCase();
    if (BORDER_STYLES.has(lower)) style = lower;
    else if (lower in BORDER_WIDTHS) width = named(lower);
    else if (lengthOf(token, null, view, fontSize) !== null) width = lengthOf(token, null, view, fontSize);
  }
  const widths = tokensOf(valueOf(element, "borderWidth"));
  if (widths.length) width = pick(widths);
  const styles = tokensOf(valueOf(element, "borderStyle"));
  if (styles.length) style = pick(styles).toLowerCase();
  for (const token of tokensOf(valueOf(element, `border${Side}`))) {
    const lower = token.toLowerCase();
    if (BORDER_STYLES.has(lower)) style = lower;
    else if (lower in BORDER_WIDTHS) width = named(lower);
    else if (lengthOf(token, null, view, fontSize) !== null) width = lengthOf(token, null, view, fontSize);
  }
  const ownWidth = valueOf(element, `border${Side}Width`);
  if (ownWidth !== "") width = ownWidth;
  const ownStyle = keywordOf(element, `border${Side}Style`);
  if (ownStyle !== "") style = ownStyle;
  if (style === null || style === "none" || style === "hidden") return { width: 0, style: style ?? "none" };
  if (width === null) return { width: named("medium"), style };
  if (typeof width === "number") return { width: Math.max(0, width), style };
  const lower = String(width).toLowerCase();
  if (lower in BORDER_WIDTHS) return { width: named(lower), style };
  return { width: Math.max(0, lengthOf(width, null, view, fontSize) ?? 0), style };
}

// `justify-content: safe center` and the rest: the alignment, without its overflow keyword.
const alignmentOf = (value) => String(value || "").toLowerCase().replace(/\b(safe|unsafe|legacy)\b/g, "").trim().split(/\s+/).pop() || "";

/// What the layout reads of an element, from the cascade and the user agent's style sheet: each value found when it is
/// first asked for, since most of what is beside a canvas is asked for little more than its size.
class BoxStyle {
  // `above` is the element it is in, one with no box of its own as well: what `zoom` counts from.
  constructor(element, parent, view, above) {
    this.element = element;
    this.zoom = (above ? above.zoom : 1) * zoomFactor(valueOf(element, "zoom"));
    this.view = this.zoom === 1 ? view : { ...view, zoom: this.zoom };
    this.tag = String(element.tagName || "").toUpperCase();
    this.replaced = isCanvas(element);
    const displayTokens = keywordOf(element, "display").split(/\s+/).filter(Boolean);
    const display = displayTokens.length ? displayTokens : ["inline"];
    this.none = display.includes("none");
    this.contents = display.includes("contents");
    this.inner = display.some((t) => t.includes("flex") || t === "-webkit-box") ? "flex"
      : display.some((t) => t.includes("grid")) ? "grid"
        : display.some((t) => t === "inline-block" || t === "flow-root" || t.includes("table")) ? "flow-root" : "flow";
    this.shrinks = display.some((t) => t.includes("table"));
    const position = keywordOf(element, "position") || "static";
    this.position = position === "sticky" ? "relative" : position;
    this.inFlow = this.position !== "absolute" && this.position !== "fixed";
    const float = keywordOf(element, "float");
    this.float = float === "left" || float === "right" ? float : "none";
    this.outer = display.some((t) => t.startsWith("inline")) ? "inline" : "block";
    if (parent && (parent.inner === "flex" || parent.inner === "grid")) this.outer = "block";
    if (!this.inFlow || this.float !== "none") this.outer = "block";
  }
  raw(key) { return valueOf(this.element, key); }
  length(key, basis) {
    const value = valueOf(this.element, key);
    return value === "" ? null : lengthOf(value, basis, this.view, this.fontSize);
  }
  isAuto(key) { const v = keywordOf(this.element, key); return v === "" || v === "auto"; }
}

const lazily = (name, find) => Object.defineProperty(BoxStyle.prototype, name, {
  configurable: true,
  get() {
    const value = find(this, this.element);
    Object.defineProperty(this, name, { value, writable: true, enumerable: true, configurable: true });
    return value;
  },
});
lazily("fontSize", (s, element) => parseFloat(computedFont(element).fontSize) || 16);
lazily("drawnFontSize", (s) => s.fontSize * s.zoom);
// A canvas's size of its own, as large as it is drawn.
lazily("natural", (s, element) => ({ w: Math.max(0, +element.width || 0) * s.zoom, h: Math.max(0, +element.height || 0) * s.zoom }));
lazily("boxSizing", (s, element) => (keywordOf(element, "boxSizing") === "border-box" ? "border-box" : "content-box"));
lazily("overflow", (s, element) => keywordOf(element, "overflow") || keywordOf(element, "overflowX") || keywordOf(element, "overflowY"));
lazily("border", (s, element) => ({ top: borderOf(element, "top", s.view, s.fontSize), right: borderOf(element, "right", s.view, s.fontSize),
  bottom: borderOf(element, "bottom", s.view, s.fontSize), left: borderOf(element, "left", s.view, s.fontSize) }));
// The flex container's direction, from `flex-direction` or `flex-flow`.
lazily("flow", (s, element) => tokensOf(keywordOf(element, "flexFlow")));
lazily("direction", (s, element) => keywordOf(element, "flexDirection") || s.flow.find((t) => t.startsWith("row") || t.startsWith("column")) || "row");
lazily("column", (s) => s.direction.startsWith("column"));
lazily("reverse", (s) => s.direction.endsWith("reverse"));
lazily("wraps", (s, element) => (keywordOf(element, "flexWrap") || s.flow.find((t) => t.includes("wrap")) || "nowrap") !== "nowrap");
lazily("order", (s, element) => Math.trunc(Number(keywordOf(element, "order"))) || 0);
// The box alignment properties, with `place-content`, `place-items` and `place-self` expanded (align first, then
// justify, which is the align value when there is one value).
for (const [what, unset] of [["Content", "normal"], ["Items", "normal"], ["Self", "auto"]]) {
  lazily(`align${what}`, (s, element) => alignmentOf(keywordOf(element, `align${what}`) || tokensOf(keywordOf(element, `place${what}`))[0] || unset));
  lazily(`justify${what}`, (s, element) => {
    const [align, justify] = tokensOf(keywordOf(element, `place${what}`));
    return alignmentOf(keywordOf(element, `justify${what}`) || justify || align || unset);
  });
}
// `flex`, `flex-grow`, `flex-shrink`, `flex-basis`.
lazily("flex", (s, element) => {
  let grow = 0;
  let shrink = 1;
  let basis = "auto";
  const flex = tokensOf(keywordOf(element, "flex"));
  if (flex.length === 1 && flex[0] === "none") shrink = 0;
  else if (flex.length === 1 && flex[0] === "auto") grow = 1;
  else if (flex.length) {
    const numbers = flex.filter((t) => /^[0-9.]+$/.test(t));
    if (numbers.length) { grow = Number(numbers[0]); basis = "0px"; }
    if (numbers.length > 1) shrink = Number(numbers[1]);
    const length = flex.find((t) => !/^[0-9.]+$/.test(t));
    if (length) basis = length;
  }
  const ownGrow = keywordOf(element, "flexGrow");
  if (ownGrow !== "" && Number.isFinite(Number(ownGrow))) grow = Number(ownGrow);
  const ownShrink = keywordOf(element, "flexShrink");
  if (ownShrink !== "" && Number.isFinite(Number(ownShrink))) shrink = Number(ownShrink);
  const ownBasis = keywordOf(element, "flexBasis");
  if (ownBasis !== "") basis = ownBasis;
  return { grow, shrink, basis };
});
lazily("grow", (s) => s.flex.grow);
lazily("shrink", (s) => s.flex.shrink);
lazily("basis", (s) => s.flex.basis);
lazily("templated", (s, element) => valueOf(element, "gridTemplateColumns") !== "" || valueOf(element, "gridTemplateRows") !== ""
  || valueOf(element, "gridTemplate") !== "" || valueOf(element, "gridTemplateAreas") !== "");
lazily("verticalAlign", (s, element) => keywordOf(element, "verticalAlign") || "baseline");
lazily("lineHeight", (s, element) => keywordOf(element, "lineHeight") || "normal");
// `aspect-ratio`: a ratio (width / height) and whether `auto` puts a replaced element's own ahead of it; or null.
lazily("aspectRatio", (s, element) => {
  const tokens = keywordOf(element, "aspectRatio").replace(/\s*\/\s*/g, "/").split(/\s+/).filter(Boolean);
  const written = tokens.find((t) => t !== "auto");
  if (!written) return null;
  const [a, b = "1"] = written.split("/");
  const ratio = Number(a) / Number(b);
  return Number.isFinite(ratio) && ratio > 0 ? { ratio, auto: tokens.includes("auto") } : null;
});

const styleOf = (element, parent, view, above = parent) => new BoxStyle(element, parent, view, above);

/// The line's alignment of inline content in `element`: `text-align`, inherited, with <center> and a block's `align`
/// attribute centring as `-webkit-center` does -- its blocks too.
function textAlignOf(element) {
  for (let node = element; node && typeof node === "object" && node.nodeType !== 9; node = flatParent(node)) {
    const value = String(cascadedValue(node, "textAlign") || "").trim().toLowerCase();
    if (value && value !== "inherit" && value !== "unset" && value !== "match-parent") {
      if (value === "initial" || value === "revert") return "left";
      return value;
    }
    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "CENTER") return "-webkit-center";
    const align = typeof node.getAttribute === "function" && ["DIV", "P", "H1", "H2", "H3", "H4", "H5", "H6"].includes(tag)
      ? String(attributeValue(node, "align") || "").toLowerCase() : "";
    if (align === "center" || align === "middle") return "-webkit-center";
    if (align === "right") return "-webkit-right";
    if (align === "left") return "-webkit-left";
  }
  return "left";
}

// A line's content too wide for it starts at the line's start, whatever its alignment (CSS Text 3, 7.1).
const lineShare = (align, free) => {
  if (free < 0) return 0;
  switch (align) {
    case "center": case "-webkit-center": return free / 2;
    case "right": case "end": case "-webkit-right": return free;
    default: return 0;
  }
};

/// A line's strut, in px above and below its baseline: the font's ascent and descent, with the half-leading of a
/// `line-height` that is not `normal` on either side. A canvas rests on the baseline, so the descent is the gap beneath
/// it a browser shows.
function strutOf(s) {
  const ascent = Math.round(s.drawnFontSize * 0.891);
  const descent = Math.round(s.drawnFontSize * 0.25);
  if (s.lineHeight === "normal") return { above: ascent, below: descent };
  const height = /^[0-9.]+$/.test(s.lineHeight) ? Number(s.lineHeight) * s.drawnFontSize
    : lengthOf(s.lineHeight, s.drawnFontSize, { ...NO_VIEW, zoom: s.zoom }, s.fontSize);
  if (height === null) return { above: ascent, below: descent };
  const half = (height - (ascent + descent)) / 2;
  return { above: ascent + half, below: descent + half };
}

// Two adjoining margins as one: the largest positive one plus the most negative one.
const collapse = (a, b) => Math.max(0, a, b) + Math.min(0, a, b);

// Where an item goes in `free` space: its alignment's share of it.
function share(alignment, free, start = "start") {
  switch (alignment) {
    case "center": case "space-around": case "space-evenly": return free / 2;
    case "end": case "flex-end": case "self-end": case "last": case "right": case "bottom": return free;
    case "start": case "flex-start": case "self-start": case "left": case "top": case "baseline": case "first":
    case "space-between": case "stretch": case "normal":
      return start === "end" ? free : 0;
    default: return start === "end" ? free : 0;
  }
}

// Where the first of `n` items goes in `free` space from the edge their line starts at, and what goes between two of them.
function distribute(alignment, free, n, reverse) {
  switch (alignment) {
    case "center": return { lead: free / 2, between: 0 };
    case "flex-end": return { lead: free, between: 0 };
    case "end": case "right": return { lead: reverse ? 0 : free, between: 0 };
    case "start": case "left": return { lead: reverse ? free : 0, between: 0 };
    case "space-between": return { lead: 0, between: n > 1 ? Math.max(0, free) / (n - 1) : 0 };
    case "space-around": return { lead: Math.max(0, free) / n / 2, between: Math.max(0, free) / n };
    case "space-evenly": return { lead: Math.max(0, free) / (n + 1), between: Math.max(0, free) / (n + 1) };
    default: return { lead: 0, between: 0 };
  }
}

// ---- the layout ---------------------------------------------------------------------------------------------------------

/// The canvas's line of ancestors, root first, with the elements that are `display: contents` (no box of their own)
/// left out; null when one of them, or the canvas, is `display: none`.
function chainOf(canvas, view) {
  if (!isSlotted(canvas)) return null;
  const elements = [];
  for (let node = canvas; node && typeof node === "object" && node.nodeType !== 9 && node.nodeType !== 11; node = flatParent(node)) {
    elements.push(node);
  }
  elements.reverse();
  const styles = [];
  let above = null;
  for (const element of elements) {
    const s = styleOf(element, styles[styles.length - 1] || null, view, above);
    above = s;
    if (s.none) return null;
    if (s.contents && element !== canvas) continue;
    styles.push(s);
  }
  return styles;
}

/// Lays out the chain and answers the canvas's content box. `view` is the window: its width and height and the root's
/// font size.
function layOut(chain, view) {
  const last = chain.length - 1;
  const canvas = chain[last];
  const results = new Array(chain.length);

  const paddingOf = (s, basis) => ({
    top: s.length("paddingTop", basis) ?? 0, right: s.length("paddingRight", basis) ?? 0,
    bottom: s.length("paddingBottom", basis) ?? 0, left: s.length("paddingLeft", basis) ?? 0,
  });
  // A margin, null when `auto`; percentages are of the containing block's width, for every side.
  const marginOf = (s, side, basis) => (s.raw(side).toLowerCase() === "auto" ? null : s.length(side, basis) ?? 0);
  const edgesOf = (s, basis) => {
    const padding = paddingOf(s, basis);
    return {
      padding,
      h: padding.left + padding.right + s.border.left + s.border.right,
      v: padding.top + padding.bottom + s.border.top + s.border.bottom,
    };
  };
  // `width: -webkit-fill-available` (`stretch`): the containing block's size less the margins, as a block's auto width
  // is; null when it is something else.
  const STRETCH = new Set(["stretch", "-webkit-fill-available", "-moz-available", "fill-available"]);
  const stretchedOf = (s, key, cb, margins) => {
    if (!STRETCH.has(s.raw(key).toLowerCase())) return null;
    const size = key === "width" ? cb.width : cb.height;
    if (size === null || size === undefined) return null;
    const [a, b] = key === "width" ? [margins.left, margins.right] : [margins.top, margins.bottom];
    return Math.max(0, size - (a ?? 0) - (b ?? 0));
  };
  // A width or height property as the border box it gives, or null.
  const sizeOf = (s, key, basis, edges) => {
    const value = s.length(key, basis);
    if (value === null) return null;
    return s.boxSizing === "border-box" ? Math.max(value, edges) : Math.max(0, value) + edges;
  };
  const clampOf = (s, axis, size, basis, edges) => {
    const min = sizeOf(s, axis === "w" ? "minWidth" : "minHeight", basis, edges);
    const max = sizeOf(s, axis === "w" ? "maxWidth" : "maxHeight", basis, edges);
    let out = size;
    if (max !== null) out = Math.min(out, max);
    if (min !== null) out = Math.max(out, min);
    return out;
  };

  /// The canvas's border box, given what its container settles: `forced` sizes (a stretch, a flex item's resolved main
  /// size) and the containing block's width and height (null when indefinite). One size given keeps the canvas's shape;
  /// min and max sizes are applied as CSS 2.1 applies them to a replaced element (10.4).
  function replacedBox(s, cb, forced = {}) {
    const edges = edgesOf(s, cb.width);
    const { natural } = s;
    const ownRatio = natural.w > 0 && natural.h > 0 ? natural.w / natural.h : 0;
    // `aspect-ratio` over the canvas's own shape, unless it is `auto <ratio>` (the canvas's own, which it always has).
    const ratio = s.aspectRatio && !(s.aspectRatio.auto && ownRatio > 0) ? s.aspectRatio.ratio : ownRatio;
    const content = (border, e) => (border === null ? null : Math.max(0, border - e));
    let w = forced.w !== undefined ? content(forced.w, edges.h) : content(sizeOf(s, "width", cb.width, edges.h), edges.h);
    let h = forced.h !== undefined ? content(forced.h, edges.v) : content(sizeOf(s, "height", cb.height, edges.v), edges.v);
    const limit = (key, basis, e) => content(sizeOf(s, key, basis, e), e);
    const minW = limit("minWidth", cb.width, edges.h) ?? 0;
    const maxW = Math.max(minW, limit("maxWidth", cb.width, edges.h) ?? Infinity);
    const minH = limit("minHeight", cb.height, edges.v) ?? 0;
    const maxH = Math.max(minH, limit("maxHeight", cb.height, edges.v) ?? Infinity);
    if (w === null && h === null) {
      // Both from the canvas: the table of 10.4, which keeps its shape where it can.
      w = natural.w; h = natural.h;
      if (ratio > 0) {
        const overW = w > maxW, underW = w < minW, overH = h > maxH, underH = h < minH;
        if (overW && overH) {
          if (maxW / w <= maxH / h) { h = Math.max(minH, maxW * h / w); w = maxW; } else { w = Math.max(minW, maxH * w / h); h = maxH; }
        } else if (underW && underH) {
          if (minW / w <= minH / h) { w = Math.min(maxW, minH * w / h); h = minH; } else { h = Math.min(maxH, minW * h / w); w = minW; }
        } else if (underW && overH) { w = minW; h = maxH; }
        else if (overW && underH) { w = maxW; h = minH; }
        else if (overW) { h = Math.max(maxW * h / w, minH); w = maxW; }
        else if (underW) { h = Math.min(minW * h / w, maxH); w = minW; }
        else if (overH) { w = Math.max(maxH * w / h, minW); h = maxH; }
        else if (underH) { w = Math.min(minH * w / h, maxW); h = minH; }
      } else {
        w = Math.min(maxW, Math.max(minW, w)); h = Math.min(maxH, Math.max(minH, h));
      }
    } else if (h === null) {
      w = Math.min(maxW, Math.max(minW, w));
      h = Math.min(maxH, Math.max(minH, ratio > 0 ? w / ratio : natural.h));
    } else if (w === null) {
      h = Math.min(maxH, Math.max(minH, h));
      w = Math.min(maxW, Math.max(minW, ratio > 0 ? h * ratio : natural.w));
    } else {
      w = Math.min(maxW, Math.max(minW, w)); h = Math.min(maxH, Math.max(minH, h));
    }
    return { w: w + edges.h, h: h + edges.v };
  }

  /// The width element `i`'s border box takes when nothing constrains it: its content's (max-content), percentages of
  /// what is not laid out yet counting as `auto`.
  function maxContentWidth(i) {
    const s = chain[i];
    if (i === last) return replacedBox(s, { width: null, height: null }).w;
    const edges = edgesOf(s, null);
    const own = sizeOf(s, "width", null, edges.h);
    if (own !== null) return clampOf(s, "w", own, null, edges.h);
    return clampOf(s, "w", contentWidth(i), null, edges.h);
  }

  /// A canvas's automatic minimum size as a flex item, on the container's main axis: its content size suggestion (its own
  /// size, or what its definite cross size -- its property's, or the line's it is stretched to, `stretched` -- gives
  /// through its shape), no more than its specified size suggestion (its main size property, when definite), held to its
  /// max size.
  function replacedMinimum(s, column, inner, stretched) {
    const edges = edgesOf(s, inner.width);
    const { natural } = s;
    const ownRatio = natural.w > 0 && natural.h > 0 ? natural.w / natural.h : 0;
    const ratio = s.aspectRatio && !(s.aspectRatio.auto && ownRatio > 0) ? s.aspectRatio.ratio : ownRatio;
    const contentOf = (key, basis, e) => { const v = sizeOf(s, key, basis, e); return v === null ? null : Math.max(0, v - e); };
    const cross = stretched !== undefined ? Math.max(0, stretched - (column ? edges.h : edges.v))
      : column ? contentOf("width", inner.width, edges.h) : contentOf("height", inner.height, edges.v);
    let content = column ? natural.h : natural.w;
    if (ratio > 0 && cross !== null) content = column ? cross / ratio : cross * ratio;
    const specified = column ? contentOf("height", inner.height, edges.v) : contentOf("width", inner.width, edges.h);
    if (specified !== null) content = Math.min(content, specified);
    const max = column ? contentOf("maxHeight", inner.height, edges.v) : contentOf("maxWidth", inner.width, edges.h);
    if (max !== null) content = Math.min(content, max);
    return content + (column ? edges.v : edges.h);
  }

  /// The width of element `i`'s content and edges, whatever its own width says: a flex item's automatic minimum size.
  function contentWidth(i) {
    if (i === last) return maxContentWidth(i);
    const s = chain[i];
    const child = chain[i + 1];
    let content = child.inFlow
      ? maxContentWidth(i + 1) + (marginOf(child, "marginLeft", null) ?? 0) + (marginOf(child, "marginRight", null) ?? 0) : 0;
    if (s.inner === "flex") {
      const widths = besideOf(i).map((t) => sizeBeside(t, { width: null, height: null }, "w") + outerEdges(t, null).h);
      content = s.column ? Math.max(content, ...widths) : widths.reduce((sum, w) => sum + w, content) + gapOf(s, null) * widths.length;
    }
    return content + edgesOf(s, null).h;
  }

  // ---- the boxes beside the chain's in a flex container ----

  /// The items of the flex container `i` beside the chain's own, in the document's order, each with its place in it
  /// (`at`: below 0 before the chain's item, above it after).
  const besides = new Map();
  function besideOf(i) {
    let list = besides.get(i);
    if (list === undefined) besides.set(i, list = itemsOf(chain[i], chain[i + 1].element));
    return list;
  }

  /// The in-flow boxes `parent` holds but for `own`'s: its element children, through those that are `display: contents`.
  /// What is in the items is read for a hundred elements and no further: a page that rewrites its score every frame is
  /// laid out every frame, and a menu of five hundred took 10 ms of each on a desktop.
  let unread = 100;
  function itemsOf(parent, own = null) {
    const items = [];
    let at = -1;
    const walk = (element, above) => {
      for (const node of flatChildren(element)) {
        if (node === own) at = 1;
        if (node === own || !node || (node.nodeType !== 1 && !isCanvas(node))) continue;
        if (own === null && unread-- <= 0) return;
        if (beside !== null) beside.add(node);
        const t = styleOf(node, parent, view, above);
        if (t.none) continue;
        if (t.contents) { walk(node, t); continue; }
        if (t.inFlow) items.push(Object.assign(t, { at }));
      }
    };
    walk(parent.element, parent);
    return items;
  }

  const outerEdges = (t, basis) => {
    const side = (name) => marginOf(t, name, basis) ?? 0;
    return { h: side("marginLeft") + side("marginRight"), v: side("marginTop") + side("marginBottom") };
  };

  // The gap between two items of a flex container on its main axis, or between two of its lines.
  const gapOf = (s, basis, rows = s.column) => {
    const [row, column = row] = tokensOf(keywordOf(s.element, "gap"));
    return Math.max(0, lengthOf(keywordOf(s.element, rows ? "rowGap" : "columnGap") || (rows ? row : column), basis, s.view, s.fontSize) ?? 0);
  };

  /// One side (`axis`: "w" or "h") of the border box of a box that is not on the chain: what its style gives it, else what
  /// the boxes in it take, a text counting as one line of no width (the adapter lays out no text). `least` asks for the
  /// narrowest its content goes.
  function sizeBeside(t, cb, axis, least = false) {
    if (t.replaced) {
      // A canvas as wide as a share of its container asks for no width of it (CSS Sizing 3, 5.2.2).
      if (least && axis === "w" && /%/.test(t.raw("width") + t.raw("maxWidth"))) {
        const { h: edges } = edgesOf(t, null);
        return clampOf(t, "w", edges, null, edges);
      }
      return replacedBox(t, cb)[axis];
    }
    const edges = edgesOf(t, cb.width);
    const across = () => sizeOf(t, "width", cb.width, edges.h);
    if (axis === "w") return clampOf(t, "w", across() ?? contentBeside(t, "w", null, least) + edges.h, cb.width, edges.h);
    let h = sizeOf(t, "height", cb.height, edges.v);
    if (h === null) {
      const w = across();
      h = w !== null && t.aspectRatio ? Math.max(0, w - edges.h) / t.aspectRatio.ratio + edges.v
        : contentBeside(t, "h", w === null ? null : Math.max(0, w - edges.h)) + edges.v;
    }
    return clampOf(t, "h", h, cb.height, edges.v);
  }

  /// One side of what is in `t`, whose content is `width` wide (null when that is not known).
  function contentBeside(t, axis, width, least = false) {
    const items = itemsOf(t);
    const sizes = items.map((item) => sizeBeside(item, { width, height: null }, axis, least) + outerEdges(item, width)[axis === "w" ? "h" : "v"]);
    const added = (list) => list.reduce((sum, size) => sum + size, 0);
    const widest = (list) => list.reduce((most, size) => Math.max(most, size), 0);
    if (t.inner === "flex") {
      return (t.column ? "h" : "w") === axis ? added(sizes) + gapOf(t, null) * Math.max(0, sizes.length - 1) : widest(sizes);
    }
    const inline = (item) => item.outer === "inline" || item.float !== "none";
    const line = sizes.filter((_, i) => inline(items[i]));
    const blocks = sizes.filter((_, i) => !inline(items[i]));
    if (axis === "w") return Math.max(least ? widest(line) : added(line), widest(blocks));
    const strut = strutOf(t);
    const written = line.length > 0
      || Array.from(flatChildren(t.element)).some((node) => node.nodeType === 3 && /[^\t\n\f\r ]/.test(String(node.data ?? "")));
    return (written ? Math.max(widest(line), strut.above + strut.below) : 0) + added(blocks);
  }

  /// The main sizes of the items of one flex line in `room` (CSS Flexbox 9.7): each { base, edges, grow, shrink, min, max },
  /// `used` being what their margins and the gaps take. Sets each one's `size`. An item's `floor`, its automatic minimum
  /// size, is asked for only when the item comes out smaller than it can be (`ceiling`): it takes a walk of its content.
  function flexLengths(items, room, used) {
    for (;;) {
      shareOut(items, room, used);
      const doubtful = items.filter((item) => item.floor !== null && item.size < item.ceiling);
      if (doubtful.length === 0) return;
      doubtful.forEach(heldToContent);
    }
  }
  function heldToContent(item) {
    if (item.floor === null) return;
    item.min = Math.max(item.min, Math.min(item.floor(), item.ceiling));
    item.max = Math.max(item.min, item.max);
    item.floor = null;
  }
  function shareOut(items, room, used) {
    const held = (item, size) => Math.max(item.min, Math.min(item.max, size));
    const growing = items.reduce((sum, item) => sum + held(item, item.base), used) < room;
    for (const item of items) {
      item.factor = growing ? item.grow : item.shrink;
      const fitted = held(item, item.base);
      item.frozen = item.factor === 0 || (growing ? item.base > fitted : item.base < fitted);
      item.size = fitted;
    }
    let first = null;
    for (;;) {
      const open = items.filter((item) => !item.frozen);
      if (open.length === 0) return;
      let free = items.reduce((left, item) => left - (item.frozen ? item.size : item.base), room - used);
      first ??= free;
      const factors = open.reduce((sum, item) => sum + item.factor, 0);
      if (factors < 1 && Math.abs(first * factors) < Math.abs(free)) free = first * factors;
      const weight = (item) => (growing ? item.factor : item.factor * Math.max(0, item.base - item.edges));
      const weights = open.reduce((sum, item) => sum + weight(item), 0);
      let violation = 0;
      for (const item of open) {
        const wanted = weights > 0 ? item.base + free * weight(item) / weights : item.base;
        item.size = held(item, wanted);
        item.over = item.size - wanted;
        violation += item.over;
      }
      for (const item of open) if (violation === 0 || (violation > 0 ? item.over > 0 : item.over < 0)) item.frozen = true;
    }
  }

  /// Lays out element `i` in its containing block `cb` ({ width, height }: height null when indefinite), with its width
  /// found as `how` says when its own is auto ("fill" the containing block, or "shrink" to its content), or `forced` by
  /// its container. Records and answers { w, h } (its border box), its margins, the margins that collapse through it,
  /// and where its child's border box is within it.
  function layout(i, cb, how, forced = {}) {
    const s = chain[i];
    const margins = {
      top: marginOf(s, "marginTop", cb.width), right: marginOf(s, "marginRight", cb.width),
      bottom: marginOf(s, "marginBottom", cb.width), left: marginOf(s, "marginLeft", cb.width),
    };
    const r = { w: 0, h: 0, margins, child: null, collapsedTop: margins.top ?? 0, collapsedBottom: margins.bottom ?? 0, cb };
    results[i] = r;
    if (i === last) {
      Object.assign(r, replacedBox(s, cb, forced));
      return r;
    }
    const edges = edgesOf(s, cb.width);
    r.edges = edges;
    let w = forced.w;
    if (w === undefined) {
      w = stretchedOf(s, "width", cb, margins) ?? sizeOf(s, "width", cb.width, edges.h);
      if (w === null) {
        // Filling the containing block, or shrunk to the content -- whose minimum is its maximum here: a canvas.
        w = how === "fill" ? Math.max(edges.h, cb.width - (margins.left ?? 0) - (margins.right ?? 0)) : maxContentWidth(i);
      }
      w = clampOf(s, "w", w, cb.width, edges.h);
    }
    let h = forced.h !== undefined ? forced.h : stretchedOf(s, "height", cb, margins) ?? sizeOf(s, "height", cb.height, edges.v);
    if (h === null && s.aspectRatio) {
      // The height its width and `aspect-ratio` give: of the content box with `auto`, else of the box `box-sizing` names.
      const contentBox = s.aspectRatio.auto || s.boxSizing === "content-box";
      h = contentBox ? Math.max(0, w - edges.h) / s.aspectRatio.ratio + edges.v : Math.max(edges.v, w / s.aspectRatio.ratio);
    }
    if (h !== null && forced.h === undefined) h = clampOf(s, "h", h, cb.height, edges.v);
    const inner = { width: Math.max(0, w - edges.h), height: h === null ? null : Math.max(0, h - edges.v) };
    // The height a min-height or max-height holds an auto-height box to, once its content is known.
    const settle = (contentHeight) => clampOf(s, "h", contentHeight + edges.v, cb.height, edges.v);
    const child = chain[i + 1];
    const pad = edges.padding;
    const startX = s.border.left + pad.left;
    const startY = s.border.top + pad.top;

    if (!child.inFlow) {
      // Out of flow: the child lays itself out in its own containing block, and this box is as tall as nothing.
      r.w = w;
      r.h = h ?? settle(0);
      r.child = { x: startX, y: startY };
      if (s.inner === "flex" || s.inner === "grid") r.child.alignIn = { inner: { width: inner.width, height: r.h - edges.v }, s };
      return r;
    }

    if (s.inner === "flex") {
      layoutFlexItem(i, s, w, h, inner, edges, startX, startY, settle, r);
    } else if (s.inner === "grid") {
      layoutGridItem(i, s, w, h, inner, edges, startX, startY, settle, r);
    } else if (child.outer === "inline") {
      // An inline-level child on a line of this block: placed by text-align, resting on the baseline.
      const c = layout(i + 1, { width: inner.width, height: inner.height }, "shrink");
      const cm = c.margins;
      const outerW = c.w + (cm.left ?? 0) + (cm.right ?? 0);
      const outerH = c.h + (cm.top ?? 0) + (cm.bottom ?? 0);
      const strut = strutOf(s);
      let top = -outerH;
      if (child.verticalAlign === "top") top = -strut.above;
      else if (child.verticalAlign === "middle") top = -(s.drawnFontSize * 0.25) - outerH / 2;
      else if (child.verticalAlign === "bottom") top = strut.below - outerH;
      const lineTop = Math.min(top, -strut.above);
      const lineBottom = Math.max(top + outerH, strut.below);
      r.child = { x: startX + lineShare(textAlignOf(s.element), inner.width - outerW) + (cm.left ?? 0), y: startY + (top - lineTop) + (cm.top ?? 0) };
      r.w = w;
      r.h = h ?? settle(lineBottom - lineTop);
    } else {
      // A block child in this block's flow.
      const floated = child.float !== "none";
      const c = layout(i + 1, { width: inner.width, height: inner.height }, floated || child.shrinks ? "shrink" : "fill");
      const cm = c.margins;
      let x = cm.left ?? 0;
      const free = inner.width - c.w - (cm.left ?? 0) - (cm.right ?? 0);
      if (floated) x = child.float === "right" ? inner.width - c.w - (cm.right ?? 0) : x;
      else if (cm.left === null && cm.right === null) x = Math.max(0, free / 2);
      else if (cm.left === null) x = Math.max(0, free);
      else if (textAlignOf(s.element) === "-webkit-center" && !cm.left && !cm.right) x = Math.max(0, free / 2);
      else if (textAlignOf(s.element) === "-webkit-right" && !cm.left && !cm.right) x = Math.max(0, free);
      // The child's top margin joins this block's when nothing separates them: this block is in a flow (not the root, not
      // a flex or grid item, not out of flow, not a new formatting context) and has no top border or padding.
      const joins = (edge) => i > 0 && s.inner === "flow" && s.outer === "block" && s.inFlow && s.float === "none"
        && !floated && (s.overflow === "" || s.overflow === "visible" || s.overflow === "clip")
        && chain[i - 1].inner === "flow" && (edge === "top" ? s.border.top + pad.top === 0 : s.border.bottom + pad.bottom === 0 && h === null);
      let y;
      let above;
      if (joins("top")) {
        r.collapsedTop = collapse(margins.top ?? 0, c.collapsedTop);
        y = 0;
        above = 0;
      } else {
        y = c.collapsedTop;
        above = c.collapsedTop;
      }
      let below = c.collapsedBottom;
      if (joins("bottom")) {
        r.collapsedBottom = collapse(margins.bottom ?? 0, c.collapsedBottom);
        below = 0;
      }
      r.child = { x: startX + x, y: startY + y };
      r.w = w;
      r.h = h ?? settle(Math.max(0, above + c.h + below));
    }
    return r;
  }

  function layoutFlexItem(i, s, w, h, inner, edges, startX, startY, settle, r) {
    const child = chain[i + 1];
    const replaced = i + 1 === last;
    const cbChild = { width: inner.width, height: inner.height };
    const margin = (side) => marginOf(child, side, inner.width);
    const m = { top: margin("marginTop"), right: margin("marginRight"), bottom: margin("marginBottom"), left: margin("marginLeft") };
    const mainStart = s.column ? "top" : "left";
    const mainEnd = s.column ? "bottom" : "right";
    const crossStart = s.column ? "left" : "top";
    const crossEnd = s.column ? "right" : "bottom";
    const mainMargins = (m[mainStart] ?? 0) + (m[mainEnd] ?? 0);
    const crossMargins = (m[crossStart] ?? 0) + (m[crossEnd] ?? 0);
    const alignment = child.alignSelf === "auto" ? s.alignItems : child.alignSelf;
    const crossKey = s.column ? "width" : "height";
    const stretches = (alignment === "normal" || alignment === "stretch") && child.isAuto(crossKey)
      && m[crossStart] !== null && m[crossEnd] !== null;
    // The line's cross size when the container's is definite: the item stretched to it has that size from the start (a
    // canvas then takes its main size from it, keeping its shape).
    const containerCross = s.column ? inner.width : inner.height;
    const definiteCross = s.wraps ? null : containerCross;
    const forced = {};
    if (stretches && definiteCross !== null) forced[s.column ? "w" : "h"] = Math.max(0, definiteCross - crossMargins);
    // The item's main size: its own, its flex basis, or its content's.
    const basisValue = child.basis === "auto" || child.basis === "content" ? null
      : lengthOf(child.basis, s.column ? inner.height : inner.width, child.view, child.fontSize);
    if (basisValue !== null) {
      const e = edgesOf(child, inner.width);
      forced[s.column ? "h" : "w"] = child.boxSizing === "border-box" ? basisValue : basisValue + (s.column ? e.v : e.h);
    }
    let item = layout(i + 1, cbChild, "shrink", { ...forced });
    let itemMain = s.column ? item.h : item.w;
    // The line: the chain's item and those beside it, in their order.
    const main = s.column ? "h" : "w";
    const cross = s.column ? "w" : "h";
    const edgeKey = s.column ? "v" : "h";
    const mainBasis = s.column ? inner.height : inner.width;
    const [minKey, maxKey] = s.column ? ["minHeight", "maxHeight"] : ["minWidth", "maxWidth"];
    // `floor`: not below its content, a flex item's automatic minimum size, no more than a size it is given -- none for a
    // scroll container. An item sized by its content is no smaller than that already (`base`).
    const entry = (t, base, margins, autos, byContent, content) => {
      const edges = edgesOf(t, inner.width)[edgeKey];
      const own = t.raw(minKey).toLowerCase();
      const automatic = (own === "" || own === "auto") && ["", "visible", "clip"].includes(t.overflow);
      const min = sizeOf(t, minKey, mainBasis, edges) ?? edges;
      const given = sizeOf(t, s.column ? "height" : "width", mainBasis, edges);
      return { base, margins, autos, edges, min, max: Math.max(min, sizeOf(t, maxKey, mainBasis, edges) ?? Infinity),
        floor: automatic ? content : null, ceiling: given ?? (byContent ? base : Infinity), grow: t.grow, shrink: t.shrink, order: t.order, cross: 0 };
    };
    const least = (t) => contentBeside(t, main, s.column ? inner.width : null, true) + edgesOf(t, inner.width)[edgeKey];
    const ours = entry(child, itemMain, mainMargins, [m[mainStart] === null, m[mainEnd] === null], false,
      () => (replaced ? replacedMinimum(child, s.column, inner, forced[cross]) : least(child)));
    const crossCounts = s.wraps || containerCross === null;
    let line = besideOf(i).map((t) => {
      const outer = outerEdges(t, inner.width);
      const edges = edgesOf(t, inner.width);
      const given = t.basis === "auto" || t.basis === "content" ? null : lengthOf(t.basis, mainBasis, t.view, t.fontSize);
      const base = given === null ? sizeBeside(t, cbChild, main) : t.boxSizing === "border-box" ? Math.max(given, edges[edgeKey]) : given + edges[edgeKey];
      const auto = (side) => marginOf(t, `margin${side}`, inner.width) === null;
      const autos = s.column ? [auto("Top"), auto("Bottom")] : [auto("Left"), auto("Right")];
      return Object.assign(entry(t, base, outer[edgeKey], autos, given === null && !t.replaced, () => (t.replaced ? replacedMinimum(t, s.column, inner) : least(t))),
        { at: t.at, cross: crossCounts ? sizeBeside(t, cbChild, cross) + outer[s.column ? "h" : "v"] : 0 });
    });
    line.splice(line.filter((t) => t.at < 0).length, 0, ours);
    line.sort((a, b) => a.order - b.order);
    const gap = gapOf(s, mainBasis);
    const taken = () => line.reduce((sum, t) => sum + t.margins, gap * (line.length - 1));
    const wanted = (t) => {
      if (t.base < t.ceiling) heldToContent(t);
      return Math.max(t.min, Math.min(t.max, t.base)) + t.margins;
    };
    // The lines the items break into where the container wraps them, and the one the chain's item is on.
    const lines = [line];
    if (s.wraps && mainBasis !== null) {
      lines.length = 0;
      let room = 0;
      for (const t of line) {
        if (lines.length === 0 || wanted(t) > room) { lines.push([]); room = mainBasis; }
        lines[lines.length - 1].push(t);
        room -= wanted(t) + gap;
      }
      line = lines.find((items) => items.includes(ours));
    }
    // The container's main size, and the space the items grow into or shrink out of.
    const innerMain = mainBasis ?? (settle(line.reduce((sum, t) => sum + wanted(t), gap * (line.length - 1))) - edges.v);
    flexLengths(line, innerMain, taken());
    if (Math.abs(ours.size - itemMain) > 1e-6) {
      forced[main] = ours.size;
      if (replaced && !stretches && child.isAuto(crossKey)) delete forced[cross];
      item = layout(i + 1, cbChild, "shrink", { ...forced });
      itemMain = item[main];
      ours.size = itemMain;
    }
    const free = line.reduce((left, t) => left - t.size, innerMain - taken());
    // The line's cross size: the container's when definite, else the item's, held to the container's min and max.
    let itemCross = s.column ? item.w : item.h;
    ours.cross = itemCross + crossMargins;
    const crosses = lines.map((items) => Math.max(0, ...items.map((t) => t.cross)));
    const crossGap = gapOf(s, containerCross, !s.column);
    const crossTaken = crosses.reduce((sum, size) => sum + size, crossGap * (lines.length - 1));
    const innerCross = containerCross ?? settle(crossTaken) - edges.v;
    let lineCross = innerCross;
    let lineAt = 0;
    if (s.wraps) {
      // The lines share what is left across them, as `align-content` says: stretched, or placed.
      const left = innerCross - crossTaken;
      const at = lines.indexOf(line);
      const widened = s.alignContent === "normal" || s.alignContent === "stretch" ? Math.max(0, left) / lines.length : 0;
      const { lead, between } = widened > 0 ? { lead: 0, between: 0 } : distribute(s.alignContent, left, lines.length, false);
      lineCross = crosses[at] + widened;
      lineAt = crosses.slice(0, at).reduce((sum, size) => sum + size + widened + crossGap + between, lead);
    }
    if (stretches && (s.column ? item.w : item.h) !== lineCross - crossMargins) {
      // Stretched to a line its container's min-height made: the item's cross size alone changes.
      forced[s.column ? "w" : "h"] = Math.max(0, lineCross - crossMargins);
      item = layout(i + 1, cbChild, "shrink", { ...forced, [s.column ? "h" : "w"]: itemMain });
      itemCross = s.column ? item.w : item.h;
    }
    // Placing it: auto margins take the free space first, then justify-content and align-self share it.
    const autoMain = line.reduce((sum, t) => sum + t.autos[0] + t.autos[1], 0);
    const perAuto = autoMain > 0 && free > 0 ? free / autoMain : 0;
    const { lead, between } = perAuto > 0 ? { lead: 0, between: 0 } : distribute(s.justifyContent, free, line.length, s.reverse);
    const before = line.slice(0, line.indexOf(ours));
    let mainOffset = before.reduce((sum, t) => sum + t.size + t.margins + perAuto * (t.autos[0] + t.autos[1]) + gap + between, lead);
    // From the edge the line starts at: the far one when the direction is reversed.
    const near = s.reverse ? mainEnd : mainStart;
    mainOffset += (m[near] ?? 0) + (m[near] === null ? perAuto : 0);
    if (s.reverse) mainOffset = innerMain - mainOffset - itemMain;
    const crossFree = lineCross - itemCross - crossMargins;
    const autoCross = (m[crossStart] === null ? 1 : 0) + (m[crossEnd] === null ? 1 : 0);
    let crossOffset;
    if (autoCross > 0) crossOffset = m[crossStart] === null ? Math.max(0, crossFree) / autoCross : 0;
    else crossOffset = share(alignment, crossFree);
    crossOffset += lineAt + (m[crossStart] ?? 0);
    item.margins = { top: m.top ?? 0, right: m.right ?? 0, bottom: m.bottom ?? 0, left: m.left ?? 0 };
    r.child = s.column ? { x: startX + crossOffset, y: startY + mainOffset } : { x: startX + mainOffset, y: startY + crossOffset };
    r.w = w;
    r.h = h ?? (s.column ? innerMain : innerCross) + edges.v;
  }

  function layoutGridItem(i, s, w, h, inner, edges, startX, startY, settle, r) {
    const child = chain[i + 1];
    const replaced = i + 1 === last;
    const margin = (side) => marginOf(child, side, inner.width);
    const m = { top: margin("marginTop"), right: margin("marginRight"), bottom: margin("marginBottom"), left: margin("marginLeft") };
    const justify = child.justifySelf === "auto" ? s.justifyItems : child.justifySelf;
    const align = child.alignSelf === "auto" ? s.alignItems : child.alignSelf;
    const stretchesOf = (alignment, key, a, b) => child.isAuto(key) && a !== null && b !== null
      && (alignment === "stretch" || (alignment === "normal" && !replaced));
    // The column: one auto track, stretched over the container unless justify-content places it.
    const columnStretches = s.templated || s.justifyContent === "normal" || s.justifyContent === "stretch";
    const forced = {};
    const stretchW = stretchesOf(justify, "width", m.left, m.right);
    if (stretchW && columnStretches) forced.w = Math.max(0, inner.width - (m.left ?? 0) - (m.right ?? 0));
    let item = layout(i + 1, { width: inner.width, height: inner.height }, "shrink", { ...forced });
    const columnW = columnStretches ? inner.width : item.w + (m.left ?? 0) + (m.right ?? 0);
    const columnX = columnStretches ? 0 : share(s.justifyContent, inner.width - columnW);
    // The row: stretched over a container of definite height unless align-content places it.
    const rowStretches = s.templated || s.alignContent === "normal" || s.alignContent === "stretch";
    const itemOuterH = item.h + (m.top ?? 0) + (m.bottom ?? 0);
    const containerInnerH = inner.height ?? (settle(itemOuterH) - edges.v);
    const rowH = rowStretches ? containerInnerH : itemOuterH;
    const rowY = rowStretches ? 0 : share(s.alignContent, containerInnerH - rowH);
    if (stretchesOf(align, "height", m.top, m.bottom) && item.h !== rowH - (m.top ?? 0) - (m.bottom ?? 0)) {
      forced.h = Math.max(0, rowH - (m.top ?? 0) - (m.bottom ?? 0));
      item = layout(i + 1, { width: inner.width, height: inner.height }, "shrink", { ...forced });
    }
    const place = (alignment, free, a, b) => {
      if (a === null && b === null) return Math.max(0, free) / 2;
      if (a === null) return Math.max(0, free);
      if (b === null) return 0;
      return share(alignment === "normal" ? "start" : alignment, free);
    };
    const x = columnX + place(justify, columnW - item.w - (m.left ?? 0) - (m.right ?? 0), m.left, m.right) + (m.left ?? 0);
    const y = rowY + place(align, rowH - item.h - (m.top ?? 0) - (m.bottom ?? 0), m.top, m.bottom) + (m.top ?? 0);
    item.margins = { top: m.top ?? 0, right: m.right ?? 0, bottom: m.bottom ?? 0, left: m.left ?? 0 };
    r.child = { x: startX + x, y: startY + y };
    r.w = w;
    r.h = h ?? containerInnerH + edges.v;
  }

  /// Lays out an absolutely or fixed positioned element `i` in its containing block, `block` ({ width, height }), and
  /// answers where in it its border box goes, or null on an axis where both insets are auto (it stays where the flow would
  /// have put it).
  function layoutPositioned(i, block) {
    const s = chain[i];
    const inset = {
      top: s.length("top", block.height), right: s.length("right", block.width),
      bottom: s.length("bottom", block.height), left: s.length("left", block.width),
    };
    const replaced = i === last;
    const forced = {};
    if (!replaced && s.isAuto("width") && inset.left !== null && inset.right !== null) {
      const ml = marginOf(s, "marginLeft", block.width) ?? 0;
      const mr = marginOf(s, "marginRight", block.width) ?? 0;
      forced.w = Math.max(0, block.width - inset.left - inset.right - ml - mr);
    }
    if (!replaced && s.isAuto("height") && inset.top !== null && inset.bottom !== null) {
      const mt = marginOf(s, "marginTop", block.width) ?? 0;
      const mb = marginOf(s, "marginBottom", block.width) ?? 0;
      forced.h = Math.max(0, block.height - inset.top - inset.bottom - mt - mb);
    }
    const r = layout(i, { width: block.width, height: block.height }, "shrink", forced);
    // Auto margins share the space both insets leave; on the inline axis, space that is negative goes to the end margin
    // alone (CSS 2.1, 10.3.7), on the block axis to both (10.6.4).
    const axis = (start, end, size, total, a, b, inline) => {
      if (start === null && end === null) return null;
      let ma = a ?? 0;
      if (start !== null && end !== null && (a === null || b === null)) {
        const free = total - start - end - size - (a ?? 0) - (b ?? 0);
        if (a === null && b === null) ma = free >= 0 || !inline ? free / 2 : 0;
        else if (a === null) ma = free;
      }
      return start !== null ? start + ma : total - end - (b ?? 0) - size;
    };
    const m = r.margins;
    return {
      x: axis(inset.left, inset.right, r.w, block.width, m.left, m.right, true),
      y: axis(inset.top, inset.bottom, r.h, block.height, m.top, m.bottom, false),
    };
  }

  // Pass 1, the sizes, from the root down; out-of-flow boxes in their containing blocks, found on the way.
  const windowBlock = { width: view.width, height: view.height };
  const offsets = new Array(chain.length);
  const blockOf = new Array(chain.length);
  {
    const root = chain[0];
    if (root.inFlow) {
      layout(0, windowBlock, root.replaced ? "shrink" : "fill");
    } else {
      blockOf[0] = { index: -1, ...windowBlock };
      offsets[0] = layoutPositioned(0, windowBlock);
    }
  }
  // The out-of-flow descendants are laid out after their parent is: their containing block is an ancestor's padding box
  // (the nearest positioned one's), or the window's.
  for (let i = 1; i < chain.length; i++) {
    const s = chain[i];
    if (s.inFlow) continue;
    let index = -1;
    if (s.position === "absolute") {
      for (let a = i - 1; a >= 0; a--) if (chain[a].position !== "static" || containsFixed(chain[a].element)) { index = a; break; }
    } else {
      for (let a = i - 1; a >= 0; a--) if (containsFixed(chain[a].element)) { index = a; break; }
    }
    const block = index === -1 ? windowBlock : (() => {
      const a = results[index];
      return { width: a.w - chain[index].border.left - chain[index].border.right, height: a.h - chain[index].border.top - chain[index].border.bottom };
    })();
    blockOf[i] = { index, ...block };
    // It, and the in-flow chain below it.
    offsets[i] = layoutPositioned(i, block);
  }

  // Pass 2, the positions: each border box in the window, from the root down.
  const X = new Array(chain.length);
  const Y = new Array(chain.length);
  for (let i = 0; i < chain.length; i++) {
    const s = chain[i];
    const r = results[i];
    const parent = i > 0 ? results[i - 1] : null;
    let x;
    let y;
    if (s.inFlow) {
      if (i === 0) {
        // The root in the window: its auto margins share what its width leaves, as a block's do.
        const free = view.width - r.w - (r.margins.left ?? 0) - (r.margins.right ?? 0);
        const m = r.margins;
        x = m.left === null && m.right === null ? Math.max(0, free) / 2 : m.left === null ? Math.max(0, free) : m.left;
        y = m.top ?? 0;
      } else { x = X[i - 1] + parent.child.x; y = Y[i - 1] + parent.child.y; }
    } else {
      const block = blockOf[i];
      const origin = block.index === -1 ? { x: 0, y: 0 }
        : { x: X[block.index] + chain[block.index].border.left, y: Y[block.index] + chain[block.index].border.top };
      // Where the flow would have put it: at its parent's content edge, aligned there as an only flex or grid item would be.
      let staticX = i > 0 ? X[i - 1] + parent.child.x : 0;
      let staticY = i > 0 ? Y[i - 1] + parent.child.y : 0;
      if (i > 0 && parent.child.alignIn) {
        const { inner, s: container } = parent.child.alignIn;
        const flex = container.inner === "flex";
        const justify = flex ? container.justifyContent : (s.justifySelf === "auto" ? container.justifyItems : s.justifySelf);
        const align = s.alignSelf === "auto" ? container.alignItems : s.alignSelf;
        const freeX = inner.width - r.w - (r.margins.left ?? 0) - (r.margins.right ?? 0);
        const freeY = inner.height - r.h - (r.margins.top ?? 0) - (r.margins.bottom ?? 0);
        if (flex && container.column) {
          staticY += share(justify, freeY, container.reverse ? "end" : "start");
          staticX += share(align === "normal" || align === "stretch" ? "start" : align, freeX);
        } else if (flex) {
          staticX += share(justify, freeX, container.reverse ? "end" : "start");
          staticY += share(align === "normal" || align === "stretch" ? "start" : align, freeY);
        } else {
          staticX += share(justify === "normal" || justify === "stretch" ? "start" : justify, freeX);
          staticY += share(align === "normal" || align === "stretch" ? "start" : align, freeY);
        }
      }
      const offset = offsets[i];
      x = offset.x !== null ? origin.x + offset.x : staticX + (r.margins.left ?? 0);
      y = offset.y !== null ? origin.y + offset.y : staticY + (r.margins.top ?? 0);
    }
    if (s.position === "relative") {
      const cb = r.cb || windowBlock;
      const left = s.length("left", cb.width);
      const right = s.length("right", cb.width);
      const top = s.length("top", cb.height);
      const bottom = s.length("bottom", cb.height);
      x += left !== null ? left : right !== null ? -right : 0;
      y += top !== null ? top : bottom !== null ? -bottom : 0;
    }
    X[i] = x;
    Y[i] = y;
  }

  // An element's margins as they were used: an `auto` one is what the flow left it beside its box, and 0 above and below.
  const usedMargins = (i) => {
    const { left, right, top, bottom } = results[i].margins;
    let before = 0;
    let after = 0;
    if (!chain[i].inFlow) {
      // What its containing block leaves beside its insets.
      const { index, width, height } = blockOf[i];
      const x = index === -1 ? 0 : X[index] + chain[index].border.left;
      const y = index === -1 ? 0 : Y[index] + chain[index].border.top;
      const inset = (side, basis) => chain[i].length(side, basis) ?? 0;
      return {
        left: left ?? Math.max(0, X[i] - x - inset("left", width)), top: top ?? Math.max(0, Y[i] - y - inset("top", height)),
        right: right ?? Math.max(0, x + width - inset("right", width) - X[i] - results[i].w),
        bottom: bottom ?? Math.max(0, y + height - inset("bottom", height) - Y[i] - results[i].h),
      };
    }
    if ((left === null || right === null) && i > 0) {
      const outer = chain[i - 1];
      const padding = paddingOf(outer, results[i - 1].cb ? results[i - 1].cb.width : view.width);
      before = Math.max(0, X[i] - (X[i - 1] + outer.border.left + padding.left) - (left ?? 0));
      after = Math.max(0, X[i - 1] + results[i - 1].w - outer.border.right - padding.right - (X[i] + results[i].w) - (right ?? 0));
    }
    return { top: top ?? 0, right: right ?? after, bottom: bottom ?? 0, left: left ?? before };
  };

  // The canvas's content box, then the transforms, its own first and then each ancestor's, about each one's origin. Its
  // corners are carried through them, so a box a rotation or a skew turns ends as the four points a browser draws it
  // at, and its box is what holds them (getBoundingClientRect's).
  const r = results[last];
  const edges = edgesOf(canvas, r.cb ? r.cb.width : view.width);
  const left = X[last] + canvas.border.left + edges.padding.left;
  const top = Y[last] + canvas.border.top + edges.padding.top;
  const ownWidth = Math.max(0, r.w - edges.h);
  const ownHeight = Math.max(0, r.h - edges.v);
  // Top left, top right, bottom left, bottom right.
  const cornersOf = (x, y, w, h) => [[x, y], [x + w, y], [x, y + h], [x + w, y + h]];
  let corners = cornersOf(left, top, ownWidth, ownHeight);
  // Each element's border box, carried through its own transform and its ancestors' the same way: what its background
  // covers.
  const borders = chain.map((_, i) => cornersOf(X[i], Y[i], results[i].w, results[i].h));
  for (let i = last; i >= 0; i--) {
    const m = transformOf(chain[i], results[i].w, results[i].h);
    if (!m) continue;
    const [ox, oy] = originOf(chain[i], results[i].w, results[i].h);
    const cx = X[i] + ox;
    const cy = Y[i] + oy;
    const through = ([px, py]) => [cx + m.a * (px - cx) + m.c * (py - cy) + m.e, cy + m.b * (px - cx) + m.d * (py - cy) + m.f];
    corners = corners.map(through);
    for (let j = i; j <= last; j++) borders[j] = borders[j].map(through);
  }
  return {
    ...placed(corners, ownWidth, ownHeight),
    borderBoxes: borders.map((own, i) => ({ element: chain[i].element, zoom: chain[i].zoom, x: X[i], y: Y[i], ...placed(own, results[i].w, results[i].h),
      padding: paddingOf(chain[i], results[i].cb ? results[i].cb.width : view.width), border: chain[i].border, margin: usedMargins(i) })),
  };
}

/// A box of `width` x `height` whose corners -- top left, top right, bottom left, bottom right -- are drawn at `corners`.
function placed(corners, width, height) {
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const [[x0, y0], [x1, y1], [x2, y2]] = corners;
  return {
    left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top,
    // Drawn into its box as it stands: neither turned, skewed nor mirrored.
    upright: y1 === y0 && x2 === x0 && x1 >= x0 && y2 >= y0,
    corners: { x0, y0, x1, y1, x2, y2 }, contentWidth: width, contentHeight: height,
  };
}

const IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/// m . n, for 2D matrices { a, b, c, d, e, f } (x' = a x + c y + e, y' = b x + d y + f); a part n leaves out is the
/// identity's.
function multiply(m, n) {
  const { a = 1, b = 0, c = 0, d = 1, e = 0, f = 0 } = n;
  return {
    a: m.a * a + m.c * b, b: m.b * a + m.d * b,
    c: m.a * c + m.c * d, d: m.b * c + m.d * d,
    e: m.a * e + m.c * f + m.e, f: m.b * e + m.d * f + m.f,
  };
}

/// A CSS <angle> (deg, rad, grad, turn; a unitless zero) in radians, or null.
function angleOf(value) {
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(deg|rad|grad|turn)?$/i.exec(String(value ?? "").trim());
  if (!match) return null;
  const n = Number(match[1]);
  switch ((match[2] || "").toLowerCase()) {
    case "deg": return (n * Math.PI) / 180;
    case "rad": return n;
    case "grad": return (n * Math.PI) / 200;
    case "turn": return n * 2 * Math.PI;
    default: return n === 0 ? 0 : null;
  }
}

/// A turn by `t` radians, clockwise on the screen. A quarter turn's sine and cosine are exactly 0 and +-1, as a
/// browser's are, so the box it turns is a box again, not one a rounding error skews.
function rotation(t) {
  const exact = (v) => (Math.abs(v) < 1e-12 ? 0 : Math.abs(Math.abs(v) - 1) < 1e-12 ? Math.sign(v) : v);
  const cos = exact(Math.cos(t));
  const sin = exact(Math.sin(t));
  return { a: cos, b: sin, c: -sin, d: cos };
}

const CONTAINS_FIXED = /\b(?:transform|translate|rotate|scale|perspective|filter|backdrop-filter)\b/;

/// Whether an element is the containing block of what is absolutely positioned and fixed in it, whatever its `position`
/// (CSS Transforms 1, Filter Effects 1, CSS Containment 1): it is moved, filtered or contained, or says it will be.
export function containsFixed(element) {
  for (const key of ["transform", "translate", "rotate", "scale", "perspective", "filter", "backdropFilter"]) {
    const value = keywordOf(element, key);
    if (value !== "" && value !== "none" && value !== "initial" && value !== "unset") return true;
  }
  return CONTAINS_FIXED.test(keywordOf(element, "willChange")) || /\b(?:layout|paint|strict|content)\b/.test(keywordOf(element, "contain"));
}

/// An element's `translate`, `rotate`, `scale` and `transform`, in that order (CSS Transforms 2), as one 2D matrix
/// ({ a, b, c, d, e, f }: x' = a x + c y + e, y' = b x + d y + f, about the origin), or null when they move nothing.
/// Percentages of a translation are of the element's border box. A 3D function's depth, and a turn about any axis but
/// the one the screen faces, are left out.
function transformOf(s, width, height) {
  const { element, view, zoom } = s;
  let m = IDENTITY;
  let moved = false;
  const then = (n) => {
    m = multiply(m, n);
    moved = true;
  };
  const along = (value, basis) => lengthOf(value, basis, view, s.fontSize) ?? 0;
  const translate = tokensOf(keywordOf(element, "translate"));
  if (translate.length && translate[0] !== "none") then({ e: along(translate[0], width), f: along(translate[1] ?? "0", height) });
  const rotate = tokensOf(keywordOf(element, "rotate"));
  if (rotate.length && rotate[0] !== "none") {
    // `<angle>`, `z <angle>`, or `0 0 <z> <angle>` with z > 0 (a negative axis turns the other way).
    const axis = rotate.slice(0, -1);
    const angle = angleOf(rotate[rotate.length - 1]);
    const zAxis = axis.length === 3 && Number(axis[0]) === 0 && Number(axis[1]) === 0 ? Math.sign(Number(axis[2])) : 0;
    const sense = axis.length === 0 || (axis.length === 1 && axis[0] === "z") ? 1 : zAxis;
    if (angle !== null && sense !== 0) then(rotation(sense * angle));
  }
  const scale = tokensOf(keywordOf(element, "scale"));
  if (scale.length && scale[0] !== "none") {
    const sx = numberOf(scale[0], view, s.fontSize);
    const sy = scale.length > 1 ? numberOf(scale[1], view, s.fontSize) : sx;
    if (sx !== null && sy !== null) then({ a: sx, d: sy });
  }
  const transform = keywordOf(element, "transform");
  if (transform !== "" && transform !== "none") {
    for (const fn of tokensOf(transform)) {
      const open = fn.indexOf("(");
      if (open <= 0 || !fn.endsWith(")")) return null;
      const name = fn.slice(0, open);
      const parts = tokensOf(fn.slice(open + 1, -1), /[\s,]/);
      const number = (t, fallback) => (t === undefined ? fallback : numberOf(t, view, s.fontSize) ?? NaN);
      const angle = (t) => (t === undefined ? 0 : angleOf(t) ?? NaN);
      switch (name.toLowerCase()) {
        case "translate": then({ e: along(parts[0], width), f: along(parts[1] ?? "0", height) }); break;
        case "translate3d": then({ e: along(parts[0], width), f: along(parts[1], height) }); break;
        case "translatex": then({ e: along(parts[0], width) }); break;
        case "translatey": then({ f: along(parts[0], height) }); break;
        case "scale": case "scale3d": { const sx = number(parts[0], 1); then({ a: sx, d: number(parts[1], sx) }); break; }
        case "scalex": then({ a: number(parts[0], 1) }); break;
        case "scaley": then({ d: number(parts[0], 1) }); break;
        case "rotate": case "rotatez": { const t = angleOf(parts[0]); if (t !== null) then(rotation(t)); break; }
        case "skew": then({ c: Math.tan(angle(parts[0])), b: Math.tan(angle(parts[1])) }); break;
        case "skewx": then({ c: Math.tan(angle(parts[0])) }); break;
        case "skewy": then({ b: Math.tan(angle(parts[0])) }); break;
        case "matrix": {
          const [a, b, c, d, e, f] = parts.map((t) => number(t, NaN));
          if ([a, b, c, d, e, f].every(Number.isFinite)) then({ a, b, c, d, e: e * zoom, f: f * zoom });
          break;
        }
        case "matrix3d": {
          // Column-major; the plane the screen shows is its x and y rows of the first, second and fourth columns.
          const v = parts.map((t) => number(t, NaN));
          if (v.length === 16 && [v[0], v[1], v[4], v[5], v[12], v[13]].every(Number.isFinite)) {
            then({ a: v[0], b: v[1], c: v[4], d: v[5], e: v[12] * zoom, f: v[13] * zoom });
          }
          break;
        }
        default: break;
      }
    }
  }
  if (![m.a, m.b, m.c, m.d, m.e, m.f].every(Number.isFinite)) return null;
  const still = m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1 && m.e === 0 && m.f === 0;
  return moved && !still ? m : null;
}

/// The `transform-origin`, from the border box's top left corner: its centre by default.
function originOf(s, width, height) {
  const { view } = s;
  const tokens = tokensOf(keywordOf(s.element, "transformOrigin"));
  let x = width / 2;
  let y = height / 2;
  const keyword = { left: ["x", 0], right: ["x", 1], top: ["y", 0], bottom: ["y", 1] };
  const plain = [];
  for (const token of tokens) {
    if (token in keyword) {
      const [axis, f] = keyword[token];
      if (axis === "x") x = f * width; else y = f * height;
    } else if (token === "center") {
      plain.push(null);
    } else {
      plain.push(token);
    }
  }
  if (plain.length && tokens.every((t) => !(t in keyword))) {
    if (plain[0] !== null) x = lengthOf(plain[0], width, view, s.fontSize) ?? x;
    if (plain.length > 1 && plain[1] !== null) y = lengthOf(plain[1], height, view, s.fontSize) ?? y;
  }
  return [x, y];
}

// Whether the page sized `canvas` by CSS: its `width` or `height` is set, and not to `auto`.
function sizedByCss(canvas) {
  return ["width", "height"].some((name) => {
    const value = cascadedValue(canvas, name);
    const text = value === undefined || value === null ? "" : String(value).trim().toLowerCase();
    return text !== "" && text !== "auto";
  });
}

/// Where the screen is in the page, as `placementOf` has it, or null when it fills the window. Where CSS puts it, once it is in
/// the document; but two of a page's that has no CSS size are not simply as large as their pixels:
///
/// - one of the window's shape fills it, however many pixels it has: a game drawing at a resolution of its own leaves the
///   scaling to the platform, whose screen is the window;
/// - one that reaches past the window is shown whole and in its shape: the page is as it is laid out, its rectangles and the
///   places of its events too, and the window shows it smaller (`view`), as a phone's browser zooms out to a page's width.
///   The rectangle must not say the smaller size: Unity gives its canvas the pixels its rectangle has, each frame, and
///   shrank to 3 x 3.
///
/// Every one without a CSS size filled the window: a Crafty game of 960 x 576 was drawn over a portrait one, out of shape.
/// `view` is null, or how the window shows the page: from the point (`left`, `top`) of it on, `zoom` times its size.
export function screenPlacement(canvas, innerWidth, innerHeight) {
  if (sizedByCss(canvas)) return { ...placementOf(canvas, innerWidth, innerHeight), view: null };
  // A runtime without boxes shows it over the whole window.
  if (typeof canvas._presentInBox !== "function") return null;
  const shape = canvas.width * innerHeight, window = canvas.height * innerWidth;
  if (!canvas.isConnected || !(shape > 0) || Math.abs(shape - window) <= window / 100) return null;
  const place = placementOf(canvas, innerWidth, innerHeight);
  const reach = (start, size, room) => (Math.max(room, start + size) - Math.min(0, start)) / room;
  const larger = Math.max(reach(place.left, place.width, innerWidth), reach(place.top, place.height, innerHeight));
  if (larger <= 1) return { ...place, view: null };
  // Where a window that much larger would have it, one in the middle of this window being in the middle of that; all of it.
  const width = innerWidth * larger, height = innerHeight * larger;
  const out = placementOf(canvas, width, height);
  const within = (start, size, room) => Math.max(0, Math.min(start, room - size));
  return { ...place, view: { left: place.left - within(out.left, place.width, width), top: place.top - within(out.top, place.height, height), zoom: 1 / larger } };
}

/// How the window shows the page of `screen`: `screenPlacement`'s `view`.
export function pageView(screen, innerWidth, innerHeight) {
  return screen && typeof screen._presentInBox === "function" ? screenPlacement(screen, innerWidth, innerHeight)?.view ?? null : null;
}

/// Where `canvas` is laid out, in CSS pixels of the window: its content box, where CSS puts it in its document (see the
/// top of this module). A canvas that is not in a document is laid out as the root of what holds it.
export function boxOf(canvas, innerWidth, innerHeight) {
  const box = laidOut(canvas, innerWidth, innerHeight);
  return { left: box.left, top: box.top, width: box.width, height: box.height };
}

/// Where `canvas` is drawn, in CSS pixels of the window: its box (`boxOf`); whether it is drawn into that box as it
/// stands -- `upright`, neither turned, skewed nor mirrored by a transform; and, for one that is not, the window points
/// its content box's top left, top right and bottom left corners land at (`corners`: x0, y0, x1, y1, x2, y2) and that
/// content box's size before the transforms (`contentWidth`, `contentHeight`).
export function placementOf(canvas, innerWidth, innerHeight) {
  const box = laidOut(canvas, innerWidth, innerHeight);
  return {
    left: box.left, top: box.top, width: box.width, height: box.height, upright: box.upright,
    corners: box.corners ? { ...box.corners } : null, contentWidth: box.contentWidth ?? 0, contentHeight: box.contentHeight ?? 0,
  };
}

/// The border boxes of the elements `canvas` is in, from the root down, and its own last: `element`; as `placementOf`
/// gives them, where it is drawn; where it was before any transform (`x`, `y`); and its `padding`, `border` and `margin` as they were used, in px a side.
/// All are as large as they are drawn, `zoom` times what the element itself is told of them.
/// An element that makes no box (`display: contents`) is left out.
export function borderBoxesOf(canvas, innerWidth, innerHeight) {
  return laidOut(canvas, innerWidth, innerHeight).borderBoxes || [];
}

const laidOut = (canvas, innerWidth, innerHeight) => keptOr(keptBoxes, canvas, innerWidth, innerHeight, layOutCanvas);

// What `lay` answers of `element` in this window, or what it answered last (in `boxes`) while nothing it reads has changed.
function keptOr(boxes, element, innerWidth, innerHeight, lay) {
  updateStyles();
  const stamp = stampOf(element, innerWidth, innerHeight);
  const kept = stamp !== null ? boxes.get(element) : undefined;
  if (kept !== undefined && sameStamp(kept.stamp, stamp) && (kept.beside === null || sameStamp(kept.besideStamp, stampOfAll(kept.beside)))) return kept.box;
  const outer = beside;
  beside = new Set();
  try {
    const box = withCascadePass(() => lay(element, innerWidth, innerHeight));
    const read = beside.size > 0 ? [...beside] : null;
    const besideStamp = read && stampOfAll(read);
    if (stamp !== null && (read === null || besideStamp !== null)) boxes.set(element, { stamp, beside: read, besideStamp, box });
    else boxes.delete(element);
    return box;
  } finally {
    beside = outer;
  }
}
// The elements a layout in progress reads that are not on the way from its element to the root: a flex container's others.
let beside = null;

// A canvas's box as last laid out, with what it was laid out from. Engines ask for it every frame -- the canvas's
// getBoundingClientRect() or clientWidth (Unity, Emscripten's canvas size, Phaser's scale manager), a press for the
// element under it -- and a layout asks the cascade for some fifty properties of each element on the canvas's way.
const keptBoxes = new WeakMap();
const END_OF_ELEMENT = Symbol("end of element");

// Everything the layout of `canvas` reads that can change: the cascade's version (which moves with the tree -- a node
// moved, added or removed -- every attribute and the style sheets), the window (the size the layout is given, and the
// window's own size and pixel ratio, which the style sheets' media queries read), the canvas's own size, and of each
// element from the canvas up to the root its id and classes (which a page sets as properties) and its style's own
// declarations, compared as they stand (a property set again is a plain write nothing sees) with their priorities'
// generation. Null -- nothing kept --
// for a canvas not in a document, where an element's style is not the adapter's (one whose unset properties may read
// other than ""), or while a style sheet selects by more than an element's ancestors, id and classes (a sibling, a
// state), which the cascade does not keep either.
function stampOf(canvas, innerWidth, innerHeight) {
  if (cascadesAreVolatile()) return null;
  const stamp = [cascadeVersion(), stylePriorityGeneration(), innerWidth, innerHeight, globalThis.innerWidth,
    globalThis.innerHeight, globalThis.devicePixelRatio, canvas.width, canvas.height];
  const root = globalThis.document && globalThis.document.documentElement;
  for (let node = canvas, depth = 0; node && depth < 256; node = flatParent(node), depth++) {
    if (node.nodeType === 9) return stamp;
    if (!stampElement(stamp, node)) return null;
    if (node === root) return stamp;
  }
  return null;
}

function stampElement(stamp, node) {
  const style = node.style;
  if (!(style instanceof CSSStyleDeclaration)) return false;
  stamp.push(node.id, node.className, animatedValues(node));
  for (const key of Object.keys(style)) stamp.push(key, style[key]);
  stamp.push(END_OF_ELEMENT);
  return true;
}

function stampOfAll(elements) {
  const stamp = [];
  for (const node of elements) {
    if (!stampElement(stamp, node)) return null;
    if (isCanvas(node)) stamp.push(node.width, node.height);
  }
  return stamp;
}

function sameStamp(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

function layOutCanvas(canvas, innerWidth, innerHeight) {
  const rootElement = (() => { let node = canvas; for (let up; node && (up = flatParent(node)) && up.nodeType !== 9;) node = up; return node; })();
  const view = { width: innerWidth, height: innerHeight, rootFontSize: parseFloat(computedFont(rootElement).fontSize) || 16 };
  const chain = chainOf(canvas, view);
  if (!chain || chain.length === 0) return { left: 0, top: 0, width: 0, height: 0, upright: true };
  return layOut(chain, view);
}

// ---- an element with the size its style gives it ----------------------------------------------------------------------

const UNSIZED = /^(?:|auto|none|normal|initial|unset|revert|inherit|(?:min|max|fit)-content|fit-content\(.*)$/;
const isGiven = (s, key) => !UNSIZED.test(s.raw(key).toLowerCase());
const isInset = (s, a, b) => !s.inFlow && isGiven(s, a) && isGiven(s, b);

// Whether each axis of the last of `chain` is what CSS gives it, whatever the element holds: a width or height of its
// own; a box between two insets; a block's width, which fills its container, where that is given or `max-width` ends it;
// what a flex container of a given size leaves an item that grows in it, or stretches it to.
// The window's width, which <html> and <body> fill, is not one a page gave.
function givenAxes(chain) {
  let width = false;
  let height = true; // the window's
  let filled = false;
  let definite = true; // the width is the window's or a given one, all the way down
  for (let i = 0; i < chain.length; i++) {
    const s = chain[i];
    const parent = chain[i - 1];
    const page = s.tag === "HTML" || s.tag === "BODY";
    const fills = s.inFlow && s.float === "none" && s.outer === "block" && s.inner !== "flow-root" && (!parent || parent.inner === "flow" || parent.inner === "flow-root");
    const item = s.inFlow && Boolean(parent) && parent.inner === "flex";
    const align = item && (s.alignSelf === "auto" ? parent.alignItems : s.alignSelf);
    const stretched = item && (align === "normal" || align === "stretch");
    const across = item && definite && (parent.column ? stretched && ((width && !filled) || isGiven(s, "maxWidth")) : s.grow > 0);
    const down = item && height && (parent.column ? s.grow > 0 : stretched && s.isAuto("height"));
    width = isGiven(s, "width") || isInset(s, "left", "right") || across || (fills && ((width && !filled) || isGiven(s, "maxWidth")));
    definite = width || (definite && (fills || (item && parent.column && stretched)));
    filled = page && !isGiven(s, "width");
    const own = s.raw("height").toLowerCase();
    height = (isGiven(s, "height") && (!own.includes("%") || height || !s.inFlow)) || isInset(s, "top", "bottom") || down;
  }
  return { width, height };
}

const givenBoxes = new WeakMap(); // as keptBoxes
const usedBoxes = new WeakMap(); // as keptBoxes
let filler = null;

/// The box of an element whose size its style gives, as `{ left, top, width, height, ownWidth, ownHeight, clientWidth, clientHeight }` in px of
/// the window, a width or height CSS leaves to what the element holds being null; or null when it leaves both, or the
/// element has no box of its own. The adapter does not lay out what is in an element, but `<div style="width: 920px;
/// height: 680px">` has that size whatever is in it, and an engine that makes its canvas for a container asks it for
/// clientWidth and clientHeight: told the window's, OpenFL fitted a 920 x 680 game into the window's 720 x 1280, bars and
/// all, and showed that in the page's 920 x 680.
export function givenBox(element) {
  if (!element.isConnected || isCanvas(element) || element.tagName === "BODY" || element.tagName === "HTML") return null;
  const innerWidth = +globalThis.innerWidth || 0;
  const innerHeight = +globalThis.innerHeight || 0;
  return keptOr(givenBoxes, element, innerWidth, innerHeight, layOutGiven);
}

function layOutGiven(element, innerWidth, innerHeight) {
  const root = globalThis.document.documentElement;
  const view = { width: innerWidth, height: innerHeight, rootFontSize: parseFloat(computedFont(root).fontSize) || 16 };
  const chain = chainOf(element, view);
  if (!chain || chain.length === 0) return null;
  const own = chain[chain.length - 1];
  if (own.element !== element || own.contents || (own.outer === "inline" && own.inner === "flow")) return null;
  const given = givenAxes(chain);
  if (!given.width && !given.height) return null;
  const box = borderBoxIn(chain, view);
  if (!box) return null;
  const { border, zoom } = own;
  const inner = (size, edges) => Math.max(0, size - edges) / zoom;
  return {
    left: box.left, top: box.top,
    width: given.width ? box.width : null, height: given.height ? box.height : null,
    // Before any transform and unzoomed: `offsetWidth`, and `clientWidth`, are the box's own.
    ownWidth: given.width ? inner(box.contentWidth, 0) : null, ownHeight: given.height ? inner(box.contentHeight, 0) : null,
    clientWidth: given.width ? inner(box.contentWidth, border.left + border.right) : null,
    clientHeight: given.height ? inner(box.contentHeight, border.top + border.bottom) : null,
  };
}

/// `borderBoxesOf` of an element that is not a canvas.
export function borderBoxesAround(element, innerWidth, innerHeight) {
  return keptOr(aroundBoxes, element, innerWidth, innerHeight, () => {
    const root = globalThis.document.documentElement;
    const view = { width: innerWidth, height: innerHeight, rootFontSize: parseFloat(computedFont(root).fontSize) || 16 };
    const chain = chainOf(element, view);
    const own = chain && chain[chain.length - 1];
    return own && own.element === element && !own.contents ? boxesOfChain(chain, view).slice(0, -1) : [];
  });
}
const aroundBoxes = new WeakMap(); // as keptBoxes

// The border box of the last of `chain`, an element that is not a canvas. The chain's last box is laid out as a canvas's
// is, from its content; an ancestor's as any element's. So the element holds one that takes no room.
function borderBoxIn(chain, view) {
  const { element } = chain[chain.length - 1];
  return boxesOfChain(chain, view).find((entry) => entry.element === element) || null;
}

function boxesOfChain(chain, view) {
  const own = chain[chain.length - 1];
  if (filler === null) filler = { tagName: "SPAN", nodeType: 1, style: { position: "absolute", width: "0px", height: "0px" }, width: 0, height: 0 };
  const inside = Object.assign(styleOf(filler, own, view), { replaced: true });
  return layOut([...chain, inside], view).borderBoxes;
}

const SIDES = ["Top", "Right", "Bottom", "Left"];
const NO_EDGES = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

const NO_BORDER = Object.freeze({ top: "none", right: "none", bottom: "none", left: "none" });

/// The `padding`, `border` and `margin` of an element as the layout uses them, in px a side, its `borderStyle` a side, its
/// `display` as it computes, its `boxSizing`, its border box's `width` and `height` before any transform, how many times as large it is drawn (`zoom`), whether it is a flex or grid `item`, and whether it has a `box`: what getComputedStyle answers of them (CSSOM 9,
/// resolved values). An element with no box has them as far as its style alone gives a length -- null for a percentage,
/// or a margin of `auto`.
export function usedEdges(element) {
  if (!element || typeof element !== "object" || (element.nodeType !== undefined && element.nodeType !== 1)) {
    return { box: false, zoom: 1, padding: NO_EDGES, border: NO_EDGES, margin: NO_EDGES, borderStyle: NO_BORDER, display: "block", boxSizing: "content-box" };
  }
  const innerWidth = +globalThis.innerWidth || 0;
  const innerHeight = +globalThis.innerHeight || 0;
  return keptOr(usedBoxes, element, innerWidth, innerHeight, layOutEdges);
}

function layOutEdges(element, innerWidth, innerHeight) {
  const root = globalThis.document && globalThis.document.documentElement;
  const view = { width: innerWidth, height: innerHeight, rootFontSize: (root && parseFloat(computedFont(root).fontSize)) || 16 };
  const connected = element.isConnected === true;
  const chain = connected ? chainOf(element, view) : null;
  const own = chain && chain[chain.length - 1];
  const s = own && own.element === element ? own : styleOf(element, null, view);
  const parent = own === s ? chain[chain.length - 2] : null;
  const shared = {
    zoom: s.zoom, display: displayOf(element, s, parent), item: isItemOf(parent) && s.inFlow, boxSizing: s.boxSizing,
    borderStyle: Object.fromEntries(["top", "right", "bottom", "left"].map((side) => [side, borderSideOf(element, side, view, s.fontSize).style])),
  };
  // The element's own px, whatever it is drawn as.
  const unzoomed = (edges) => (s.zoom === 1 ? edges : Object.fromEntries(Object.entries(edges).map(([side, px]) => [side, px === null ? null : px / s.zoom])));
  if (own === s && !s.contents) {
    const box = isCanvas(element) ? laidOut(element, innerWidth, innerHeight).borderBoxes?.at(-1) : borderBoxIn(chain, view);
    if (box && box.element === element) return { box: true, width: box.contentWidth / s.zoom, height: box.contentHeight / s.zoom, padding: unzoomed(box.padding), border: unzoomed(box.border), margin: unzoomed(box.margin), ...shared };
  }
  const lengths = (name) => Object.fromEntries(SIDES.map((side) => {
    const written = s.raw(name + side);
    return [side.toLowerCase(), written === "" ? 0 : s.length(name + side, null)];
  }));
  return { box: false, padding: unzoomed(lengths("padding")), border: unzoomed(s.border), margin: unzoomed(lengths("margin")), ...shared };
}

// The computed `display`: an inline-level one is its block-level equivalent for the root, a float, an absolutely
// positioned box and a flex or grid item (CSS Display 3, 2.7).
const BLOCKIFIED = { "inline": "block", "inline-block": "block", "inline-flex": "flex", "inline-grid": "grid", "inline-table": "table" };
const isItemOf = (parent) => Boolean(parent) && (parent.inner === "flex" || parent.inner === "grid");
function displayOf(element, s, parent) {
  const display = keywordOf(element, "display") || "inline";
  const blockified = !s.inFlow || s.float !== "none" || isItemOf(parent) || element === globalThis.document?.documentElement;
  return blockified ? BLOCKIFIED[display] ?? display : display;
}

// ---- an element whose box is its text ---------------------------------------------------------------------------------

const BLOCK_CONTAINERS = new Set(["inline", "inline-block", "block"]);

// `text` broken into lines no wider than `available`, as a browser breaks it: at its spaces and after its hyphens. Gives
// the widest line and how many there are.
function linesOf(text, available, advance) {
  let widest = 0;
  let lines = 1;
  let line = "";
  for (const piece of text.match(/ ?(?:[^ -]+-*|-+)/g) || []) {
    const longer = line + piece;
    if (line !== "" && advance(longer) > available) {
      widest = Math.max(widest, advance(line));
      lines++;
      line = piece.trimStart();
    } else {
      line = longer;
    }
  }
  return { widest: Math.max(widest, advance(line)), lines };
}

/// The size of an element that holds nothing but text and whose box shrinks to it -- absolutely positioned, fixed,
/// floated, inline-block, or inline -- as `{ width, height, clientWidth, clientHeight }` in px; null for any other element.
///
/// The adapter lays out no text, but such a box is as big as its text, and pages measure web fonts by one: lime (OpenFL,
/// HaxeFlixel) and Google's WebFont Loader put a string in a span far off the page, read its offsetWidth in a fallback
/// family, then poll until the width changes because the web font has come. With every element as wide as the window it
/// never did: lime 8 waited out 3 s a font, and the games of an older lime, which waits without an end, never started.
///
/// The sizes are Chromium 155's: as wide as its text, but no wider than what its containing block (taken to be the
/// window) has left beside its insets and margins, where the text breaks into lines; a box off the page's left side has
/// that much more. The height is an inline box's font's ascent and descent, any other's lines times its line height.
/// They are the element's own px, `zoom` being how many times as large it is drawn.
/// `measure(font, letterSpacing, text)` gives `{ width, height }`: the advance, and the font's ascent and descent.
export function textBoxSize(element, measure, zoom = 1) {
  if (!element.isConnected) return null;
  let text = "";
  for (const child of flatChildren(element)) {
    if (child.nodeType === 3) text += String(child.data ?? "");
    else if (child.nodeType !== 8) return null;
  }
  const whiteSpace = keywordOf(element, "whiteSpace") || "normal";
  if (whiteSpace !== "normal" && whiteSpace !== "nowrap") return null;
  text = text.replace(/[\t\n\f\r ]+/g, " ").trim();
  if (text === "") return null;
  const display = keywordOf(element, "display");
  if (!BLOCK_CONTAINERS.has(display)) return null;
  const position = keywordOf(element, "position");
  const float = keywordOf(element, "float");
  const positioned = position === "absolute" || position === "fixed";
  const inline = !positioned && float !== "left" && float !== "right" && display === "inline";
  if (!positioned && !inline && float !== "left" && float !== "right" && display !== "inline-block") return null;
  const transform = keywordOf(element, "textTransform");
  if (transform === "uppercase") text = text.toUpperCase();
  else if (transform === "lowercase") text = text.toLowerCase();

  const font = computedFont(element);
  const fontSize = parseFloat(font.fontSize) || 16;
  const view = { width: +globalThis.innerWidth || 0, height: +globalThis.innerHeight || 0, rootFontSize: 16 };
  const room = view.width / zoom;
  const length = (key, basis = room) => lengthOf(valueOf(element, key), basis, view, fontSize);
  const spacing = length("letterSpacing", null) ?? 0;
  const shorthand = [font.fontStyle !== "normal" ? font.fontStyle : "", font.fontVariant === "small-caps" ? "small-caps" : "",
    font.fontWeight !== "400" ? font.fontWeight : "", font.fontSize, layoutFamilies(font.fontFamily)].filter(Boolean).join(" ");
  const whole = measure(shorthand, spacing, text);
  if (!whole) return null;
  const fontBox = whole.height > 0 ? Math.round(whole.height) : fontSize * 1.15;
  const side = (key) => Math.max(0, length(key) ?? 0);
  const border = { x: borderOf(element, "left", view, fontSize) + borderOf(element, "right", view, fontSize),
    y: borderOf(element, "top", view, fontSize) + borderOf(element, "bottom", view, fontSize) };
  const padding = { x: side("paddingLeft") + side("paddingRight"), y: side("paddingTop") + side("paddingBottom") };
  if (inline) return { width: whole.width + padding.x + border.x, height: fontBox + padding.y + border.y, clientWidth: 0, clientHeight: 0 };

  const edges = { x: padding.x + border.x, y: padding.y + border.y };
  const borderBox = keywordOf(element, "boxSizing") === "border-box";
  // A width or height property's content size.
  const sized = (key, basis, edge) => { const v = length(key, basis); return v === null ? null : Math.max(0, borderBox ? v - edge : v); };
  let width = sized("width", room, edges.x);
  let lines = 1;
  const left = positioned ? length("left") : null;
  const right = positioned ? length("right") : null;
  const start = left ?? (positioned && right === null && element.parentNode === globalThis.document?.body ? lengthOf(valueOf(element.parentNode, "marginLeft"), room, view, 16) ?? 0 : 0);
  const available = room - start - (right ?? 0) - (length("marginLeft") ?? 0) - (length("marginRight") ?? 0) - edges.x;
  const stretched = width === null && left !== null && right !== null;
  if (stretched) width = Math.max(0, available);
  const max = sized("maxWidth", room, edges.x);
  const min = sized("minWidth", room, edges.x);
  const clamped = (value) => Math.max(min ?? 0, Math.min(max ?? Infinity, value));
  const limit = clamped(width ?? Math.max(0, available));
  if (whiteSpace === "nowrap" || whole.width <= limit) {
    width = clamped(width ?? whole.width);
  } else {
    const broken = linesOf(text, limit, (piece) => measure(shorthand, spacing, piece).width);
    // A box that shrinks and whose text broke is as wide as there was room for, or as its longest word.
    width = clamped(width ?? Math.max(limit, broken.widest));
    lines = broken.lines;
  }
  const lineHeight = font.lineHeight === "normal" ? fontBox : parseFloat(font.lineHeight) || fontBox;
  let height = sized("height", null, edges.y) ?? lines * lineHeight;
  height = Math.max(sized("minHeight", null, edges.y) ?? 0, Math.min(sized("maxHeight", null, edges.y) ?? Infinity, height));
  return { width: width + edges.x, height: height + edges.y, clientWidth: width + padding.x, clientHeight: height + padding.y };
}


// An element's layout box, as the observers (resize-observer.js, intersection-observer.js) measure it: a canvas's is its
// CSS box -- `style.width` / `height` and its offsets as the composite places it, its own size when it has none -- which is
// what a browser lays out; any other element answers getBoundingClientRect(). A canvas's own getBoundingClientRect() is the
// runtime's, its drawing buffer at the origin, which is not the box a page sized with `width: 100%` asked for: winit sizes
// its canvas from the box a ResizeObserver reports, and kept Bevy at its default 1280 x 720 drawn onto a portrait screen.
export function layoutBox(element) {
  if (isCanvas(element)) {
    const innerWidth = +globalThis.innerWidth || element.width;
    const innerHeight = +globalThis.innerHeight || element.height;
    const box = boxOf(element, innerWidth, innerHeight);
    return { x: box.left, y: box.top, width: Math.max(0, box.width), height: Math.max(0, box.height) };
  }
  const r = typeof element.getBoundingClientRect === "function" ? element.getBoundingClientRect() : null;
  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  if (!r) return { x: 0, y: 0, width: 0, height: 0 };
  return {
    x: num(r.left !== undefined ? r.left : r.x),
    y: num(r.top !== undefined ? r.top : r.y),
    width: Math.max(0, num(r.width)),
    height: Math.max(0, num(r.height)),
  };
}

export const isCanvas = (node) => node !== null && typeof node === "object" && typeof node.getContext === "function"
  && typeof node.width === "number" && typeof node.height === "number";
