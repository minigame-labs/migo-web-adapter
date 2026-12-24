// The computed font of an element (CSS Fonts 4): what `getComputedStyle(el).fontSize` and its siblings answer, which a page
// reads to learn the size of the text it is about to draw. The adapter has no text layout, but the properties are values
// a script computes with, so they are the browser's: `font` expanded into its longhands, the longhands inherited down the
// tree, em / % / rem / keyword sizes resolved to px, the weight a number, and a browser's defaults at the root (16px,
// 400, normal, "Times New Roman"). Cesium builds a label's glyph offsets from `font-size` read this way; with an empty
// string every offset was NaN, and so was the bounding sphere of the label collection, and the globe stopped rendering.
//
// What it does not do: weigh a shorthand against a longhand by the order they were written in (a longhand wins, as it
// does when it is the later declaration, the common case), keep `oblique <angle>` as anything but "oblique", or resolve
// the system font keywords (`font: caption`), which are left out so the font is the inherited one.
import { cascadedValue, passCached } from "./style-sheets.js";
import { flatParent } from "./shadow-tree.js";

const SIZE_KEYWORDS = { "xx-small": 9, "x-small": 10, small: 13, medium: 16, large: 18, "x-large": 24, "xx-large": 32, "xxx-large": 48 };
const STRETCH_KEYWORDS = {
  "ultra-condensed": 50, "extra-condensed": 62.5, condensed: 75, "semi-condensed": 87.5, normal: 100,
  "semi-expanded": 112.5, expanded: 125, "extra-expanded": 150, "ultra-expanded": 200,
};
const ABSOLUTE_UNITS = { px: 1, pt: 96 / 72, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6 };

const INITIAL = { style: "normal", variant: "normal", weight: 400, stretch: 100, size: 16, lineHeight: { kind: "normal" }, family: '"Times New Roman"' };

const number = (n) => String(+n.toFixed(4));
const px = (n) => `${number(n)}px`;

/// `text` split at whitespace, a comma-free token each, with `/` a token of its own; quotes and parentheses keep what is in them.
function tokenize(text) {
  const out = [];
  let current = "";
  let quote = "";
  let depth = 0;
  for (const ch of text.trim()) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === "(") {
      depth++;
      current += ch;
    } else if (ch === ")") {
      depth--;
      current += ch;
    } else if (depth === 0 && /\s/.test(ch)) {
      if (current) out.push(current);
      current = "";
    } else if (depth === 0 && ch === "/") {
      if (current) out.push(current);
      out.push("/");
      current = "";
    } else {
      current += ch;
    }
  }
  if (current) out.push(current);
  return out;
}

/// A family list in a browser's serialization: names with spaces in double quotes, quoted names with double quotes.
function family(text) {
  const names = [];
  let current = "";
  let quote = "";
  for (const ch of text) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === ",") {
      names.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  names.push(current);
  const out = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) return null;
    if (/^(["']).*\1$/s.test(name)) out.push(`"${name.slice(1, -1).replace(/"/g, '\\"')}"`);
    else if (/\s/.test(name)) out.push(`"${name.split(/\s+/).join(" ")}"`);
    else out.push(name);
  }
  return out.join(", ");
}

const isSize = (t) => /^(?:[+-]?(?:\d+\.?\d*|\.\d+)(?:[a-z]+|%)|0|xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|larger|smaller)$/i.test(t);
const isWeight = (t) => /^(?:bold|bolder|lighter|(?:[1-9]\d{0,2}|1000)(?:\.\d+)?)$/i.test(t);

/// `font: ...` as its parts, or null where it is no valid font shorthand: { style, variant, weight, stretch, size, lineHeight, family }.
function parseShorthand(text) {
  const tokens = tokenize(text);
  const parts = { style: "normal", variant: "normal", weight: "normal", stretch: "normal", size: "", lineHeight: "normal", family: "" };
  const seen = new Set();
  let i = 0;
  for (; i < tokens.length; i++) {
    const t = tokens[i].toLowerCase();
    if (t === "normal") continue;
    if ((t === "italic" || t === "oblique") && !seen.has("style")) { seen.add("style"); parts.style = t; continue; }
    if (t === "small-caps" && !seen.has("variant")) { seen.add("variant"); parts.variant = t; continue; }
    if (isWeight(t) && !seen.has("weight")) { seen.add("weight"); parts.weight = t; continue; }
    if (t in STRETCH_KEYWORDS && !seen.has("stretch")) { seen.add("stretch"); parts.stretch = t; continue; }
    break;
  }
  if (i >= tokens.length || !isSize(tokens[i])) return null;
  parts.size = tokens[i++].toLowerCase();
  if (tokens[i] === "/") {
    if (i + 1 >= tokens.length) return null;
    parts.lineHeight = tokens[i + 1].toLowerCase();
    i += 2;
  }
  const names = family(tokens.slice(i).join(" "));
  if (!names) return null;
  parts.family = names;
  return parts;
}

/// A line height as the state keeps it ({ kind: "normal" | "number" | "px" }), or null where it is none.
function lineHeightOf(text, size) {
  const t = text.trim().toLowerCase();
  if (t === "normal") return { kind: "normal" };
  if (/^(?:\d+\.?\d*|\.\d+)$/.test(t)) return { kind: "number", value: parseFloat(t) };
  const length = lengthOf(t, size, size);
  return length === null ? null : { kind: "px", value: length };
}

/// A length or percentage in px, `base` being what a percentage and an em are of; null where `text` is neither.
function lengthOf(text, emBase, percentBase, rootSize = 16) {
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+))([a-z]+|%)?$/i.exec(text.trim());
  if (!m) return null;
  const value = parseFloat(m[1]);
  const unit = (m[2] || "").toLowerCase();
  if (unit === "") return value === 0 ? 0 : null;
  if (unit === "%") return (value * percentBase) / 100;
  if (unit === "em") return value * emBase;
  if (unit === "rem") return value * rootSize;
  if (unit === "ex" || unit === "ch") return value * emBase * 0.5;
  if (unit in ABSOLUTE_UNITS) return value * ABSOLUTE_UNITS[unit];
  if (unit === "vw" || unit === "vh" || unit === "vmin" || unit === "vmax") {
    const w = typeof innerWidth === "number" ? innerWidth : 0;
    const h = typeof innerHeight === "number" ? innerHeight : 0;
    const base = unit === "vw" ? w : unit === "vh" ? h : unit === "vmin" ? Math.min(w, h) : Math.max(w, h);
    return (value * base) / 100;
  }
  return null;
}

function sizeOf(text, parent, rootSize) {
  const t = text.trim().toLowerCase();
  if (t in SIZE_KEYWORDS) return SIZE_KEYWORDS[t];
  if (t === "larger") return parent.size * 1.2;
  if (t === "smaller") return parent.size / 1.2;
  const length = lengthOf(t, parent.size, parent.size, rootSize);
  return length === null || length < 0 ? null : length;
}

function weightOf(text, parent) {
  const t = text.trim().toLowerCase();
  if (t === "normal") return 400;
  if (t === "bold") return 700;
  const p = parent.weight;
  if (t === "bolder") return p < 350 ? 400 : p < 550 ? 700 : 900;
  if (t === "lighter") return p < 100 ? p : p < 550 ? 100 : p < 750 ? 400 : 700;
  const n = parseFloat(t);
  return /^[\d.]+$/.test(t) && n >= 1 && n <= 1000 ? n : null;
}

function stretchOf(text) {
  const t = text.trim().toLowerCase();
  if (t in STRETCH_KEYWORDS) return STRETCH_KEYWORDS[t];
  const m = /^(\d+\.?\d*|\.\d+)%$/.exec(t);
  return m ? parseFloat(m[1]) : null;
}

/// The font state of `element` given its parent's: the longhands it inherits, the shorthand it declares, then its longhands.
function stateOf(element, parent, rootSize) {
  const state = { ...parent };
  const apply = (key, value) => { if (value !== null && value !== undefined) state[key] = value; };
  const shorthand = cascadedValue(element, "font");
  if (shorthand !== "") {
    const parts = parseShorthand(shorthand);
    if (parts) {
      // The shorthand sets every font longhand: what it leaves out is its initial value.
      state.style = parts.style;
      state.variant = parts.variant;
      state.weight = weightOf(parts.weight, parent);
      state.stretch = STRETCH_KEYWORDS[parts.stretch] ?? 100;
      state.size = sizeOf(parts.size, parent, rootSize) ?? parent.size;
      state.lineHeight = lineHeightOf(parts.lineHeight, state.size) ?? { kind: "normal" };
      state.family = parts.family;
    }
  }
  const style = cascadedValue(element, "fontStyle").trim().toLowerCase();
  if (/^(normal|italic|oblique)(\s+[\d.]+deg)?$/.test(style)) apply("style", style.split(/\s+/)[0]);
  const variant = cascadedValue(element, "fontVariant").trim().toLowerCase();
  if (variant === "normal" || variant === "small-caps") apply("variant", variant);
  const weight = cascadedValue(element, "fontWeight");
  if (weight !== "") apply("weight", weightOf(weight, parent));
  const stretch = cascadedValue(element, "fontStretch");
  if (stretch !== "") apply("stretch", stretchOf(stretch));
  const size = cascadedValue(element, "fontSize");
  if (size !== "") apply("size", sizeOf(size, parent, rootSize));
  const lineHeight = cascadedValue(element, "lineHeight");
  if (lineHeight !== "") apply("lineHeight", lineHeightOf(lineHeight, state.size));
  const names = cascadedValue(element, "fontFamily");
  if (names !== "") apply("family", family(names));
  return state;
}

/// The computed font properties of `element`, camel-cased as a computed style keeps them.
export function computedFont(element) {
  return passCached("font", element, computedFontAnew);
}

function computedFontAnew(element) {
  const chain = [];
  for (let node = element; node && typeof node === "object" && (node.nodeType === undefined || node.nodeType === 1); node = flatParent(node)) chain.push(node);
  chain.reverse();
  let state = INITIAL;
  let rootSize = INITIAL.size;
  chain.forEach((node, index) => {
    state = stateOf(node, state, rootSize);
    if (index === 0) rootSize = state.size;
  });
  const lineHeight = state.lineHeight.kind === "normal" ? "normal"
    : px(state.lineHeight.kind === "number" ? state.lineHeight.value * state.size : state.lineHeight.value);
  const font = [
    ...(state.style !== "normal" ? [state.style] : []),
    ...(state.variant !== "normal" ? [state.variant] : []),
    ...(state.weight !== 400 ? [number(state.weight)] : []),
    ...(state.stretch !== 100 ? [`${number(state.stretch)}%`] : []),
    px(state.size) + (lineHeight !== "normal" ? ` / ${lineHeight}` : ""),
    state.family,
  ].join(" ");
  return {
    fontStyle: state.style,
    fontVariant: state.variant,
    fontWeight: number(state.weight),
    fontStretch: `${number(state.stretch)}%`,
    fontSize: px(state.size),
    lineHeight,
    fontFamily: state.family,
    font,
  };
}
