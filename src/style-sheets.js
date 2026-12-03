// Author style sheets: the rules a page's <style> elements and <link rel="stylesheet"> files give its elements, cascaded
// as CSS cascades them, for what the adapter lays out -- the box the composite draws a canvas in and whether it is shown
// (layout.js, display.js), the background behind the page (display.js), and getComputedStyle.
//
// A page sizes its game canvas from its style sheet as often as from script. Unity's default template gives the canvas
// `.unity-mobile #unity-canvas { width: 100%; height: 100% }` and adds the class only on a phone: in a phone's browser
// the canvas fills the screen, and on Migo, with no style sheet read, it stayed at the 960 x 600 its attributes give it.
//
// What is read:
//   - each <style> element's text, and each <link rel="stylesheet">'s file from the package (element.js reads it as it
//     reads a script's), with its `media`, in document order, while the element is in the document;
//   - style rules at the top level and inside @media blocks, a block applying while matchMedia says its condition holds;
//     every other at-rule (@font-face, @keyframes, @supports, @import, ...) is passed over;
//   - selectors as query.js parses them. One it does not support (`a:hover`, `p::before`, `h1 + p`) selects nothing --
//     the adapter's elements are never hovered and generate no content -- and the rest of its list still does;
//   - the cascade: !important over normal; then the style attribute over every rule; then specificity; then order.
//     body's `bgcolor` is a presentational hint, below every rule. `margin`, `padding` and `inset` are expanded into
//     their sides, `background` into the `background-color` it sets (transparent when it names no colour); `var()`
//     takes the custom property the element has or inherits; `inherit` is the parent's value; `initial` is no value,
//     and so are `unset`, `revert` and `revert-layer` but on an inherited property, where they are `inherit`.
// An element not in the document has its style attribute alone, as a browser gives it no style from a sheet.
// There is no CSSOM: no `document.styleSheets`, no `sheet`, no `insertRule`.

import { parse, matchesSelectorChain, specificityOf } from "./query.js";
import { keyOf, nameOf, parseDeclarations } from "./css-style.js";

// Moves whenever something a cascade depends on may have changed -- the tree, an attribute, a style sheet's text --
// and with it every cached cascade is stale. An element's own id and classes, which a page sets as properties, are
// part of each cascade's key instead (signatureOf).
let version = 0;

export function styleSheetsChanged() {
  version++;
}

// ---- parsing --------------------------------------------------------------------------------------------------------

/// The text without its comments; a "/*" inside a string is the string's.
function withoutComments(text) {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === "\"" || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      out += " ";
      i = end === -1 ? text.length : end + 2;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/// From `from`, the first `{`, `;` or `}` outside strings, parentheses and brackets: [index, char], or [-1, ""].
function nextStop(text, from) {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === "\"" || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === "\\" ? 2 : 1;
      i = j;
    } else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (c === "{" || c === ";" || c === "}")) return [i, c];
  }
  return [-1, ""];
}

/// The index of the `}` that closes the block opened at `open`, or the end of the text for one never closed.
function blockEnd(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === "\"" || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === "\\" ? 2 : 1;
      i = j;
    } else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i;
  }
  return text.length;
}

/// `text` split at `separator` where it is outside strings, parentheses and brackets.
function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = ""; continue; }
    if (c === "\"" || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (separator === " " ? /\s/.test(c) : c === separator)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter((part) => part !== "");
}

// The colours CSS names, and `transparent` and `currentcolor`: how the colour in a `background` shorthand is told from
// its images, positions and sizes.
const NAMED_COLOURS = new Set(("aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue " +
  "blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan " +
  "darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon " +
  "darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey " +
  "dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey " +
  "honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral " +
  "lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue " +
  "lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine " +
  "mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred " +
  "midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid " +
  "palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple " +
  "red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray " +
  "slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen " +
  "transparent currentcolor").split(" "));

const isColour = (token) => /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(token)
  || /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i.test(token)
  || NAMED_COLOURS.has(token.toLowerCase());

const WIDE_KEYWORDS = new Set(["inherit", "initial", "unset", "revert", "revert-layer"]);

/// A block's declarations as the cascade keeps them, [{ key, value, important }], shorthands the layout reads expanded.
function declarationsOf(text) {
  const out = [];
  for (const [name, value, priority] of parseDeclarations(text)) {
    const important = priority === "important";
    const lower = name.toLowerCase();
    const push = (cssName, v) => out.push({ key: keyOf(cssName), value: v, important });
    if (name.startsWith("--")) {
      out.push({ key: name, value, important });
    } else if (lower === "margin" || lower === "padding" || lower === "inset") {
      const [top, right = top, bottom = top, left = right] = splitTopLevel(value, " ");
      if (top === undefined) continue;
      const side = (s) => (lower === "inset" ? s : `${lower}-${s}`);
      push(side("top"), top);
      push(side("right"), right);
      push(side("bottom"), bottom);
      push(side("left"), left);
      push(lower, value);
    } else if (lower === "background") {
      const wide = WIDE_KEYWORDS.has(value.trim().toLowerCase());
      // Its components, split at the spaces and the `/` (position / size) outside functions: `rgb(0 0 0 / 50%)` is one.
      const components = splitTopLevel(value, " ").flatMap((part) => splitTopLevel(part, "/"));
      const colour = wide ? value.trim() : components.filter(isColour).pop() || "transparent";
      push("background-color", colour);
      push(lower, value);
    } else {
      push(lower, value);
    }
  }
  return out;
}

/// A style sheet's rules in order: [{ selectors: [{ chain, specificity }], declarations, media: [condition] }].
function parseStyleSheet(text) {
  const rules = [];
  const walk = (source, media) => {
    let i = 0;
    while (i < source.length) {
      const [stop, c] = nextStop(source, i);
      if (stop === -1) break;
      const prelude = source.slice(i, stop).trim();
      if (c !== "{") {
        i = stop + 1;   // a statement at-rule (@import, @charset) or a stray `}` / `;`
        continue;
      }
      const end = blockEnd(source, stop);
      const body = source.slice(stop + 1, end);
      i = end + 1;
      if (prelude.startsWith("@")) {
        const at = /^@([-a-zA-Z]+)\s*([\s\S]*)$/.exec(prelude);
        if (at && at[1].toLowerCase() === "media") walk(body, [...media, at[2].trim()]);
        continue;
      }
      const selectors = [];
      for (const selector of splitTopLevel(prelude, ",")) {
        let chains;
        try { chains = parse(selector); } catch (_) { continue; }   // a selector query.js does not support selects nothing
        for (const chain of chains) selectors.push({ chain, specificity: specificityOf(chain) });
      }
      if (selectors.length) rules.push({ selectors, declarations: declarationsOf(body), media });
    }
  };
  walk(withoutComments(String(text)), []);
  return rules;
}

// ---- the document's style sheets ------------------------------------------------------------------------------------

const attributeOrProperty = (element, name) => {
  const value = typeof element.getAttribute === "function" ? element.getAttribute(name) : null;
  if (value !== null && value !== undefined) return String(value);
  const property = element[name];
  return typeof property === "string" ? property : null;
};

/// Whether a <link> is a style sheet's: `rel` naming `stylesheet` and not `alternate`.
export function isStyleSheetLink(element) {
  const rel = (attributeOrProperty(element, "rel") || "").toLowerCase().split(/\s+/);
  return rel.includes("stylesheet") && !rel.includes("alternate");
}

/// A <style>'s text: its text children's.
export function styleText(element) {
  let text = "";
  for (const child of element.children || []) if (child && child.nodeType === 3) text += String(child.textContent ?? "");
  return text;
}

const parsed = new WeakMap();   // owner element -> { text, rules }

function sheetOf(owner) {
  const text = owner.tagName === "STYLE" ? styleText(owner) : owner._styleSheetText;
  if (typeof text !== "string") return null;   // a <link> whose file has not been read, or could not be
  let sheet = parsed.get(owner);
  if (!sheet || sheet.text !== text) {
    sheet = { text, rules: parseStyleSheet(text) };
    parsed.set(owner, sheet);
  }
  return { rules: sheet.rules, media: attributeOrProperty(owner, "media") || "" };
}

let sheetsAt = -1;
let sheets = [];

/// The style sheets that apply, in document order: each <style> and style sheet <link> in the document.
function documentSheets() {
  if (sheetsAt === version) return sheets;
  sheets = [];
  const root = globalThis.document && globalThis.document.documentElement;
  const visit = (node, depth) => {
    const children = node.children || [];
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!child || child.nodeType === 3) continue;
      if (child.tagName === "STYLE" || (child.tagName === "LINK" && isStyleSheetLink(child))) {
        const sheet = sheetOf(child);
        if (sheet) sheets.push(sheet);
      }
      if (depth < 256) visit(child, depth + 1);
    }
  };
  if (root) visit(root, 0);
  sheetsAt = version;
  return sheets;
}

let mediaAt = "";
const mediaAnswers = new Map();

function mediaHolds(condition) {
  if (!condition || condition.trim() === "" || condition.trim().toLowerCase() === "all") return true;
  if (typeof globalThis.matchMedia !== "function") return true;
  const at = viewport();
  if (at !== mediaAt) { mediaAnswers.clear(); mediaAt = at; }
  let answer = mediaAnswers.get(condition);
  if (answer === undefined) {
    answer = !!globalThis.matchMedia(condition).matches;
    mediaAnswers.set(condition, answer);
  }
  return answer;
}

const viewport = () => `${globalThis.innerWidth}x${globalThis.innerHeight}@${globalThis.devicePixelRatio}`;

// ---- the cascade ----------------------------------------------------------------------------------------------------

/// What selectors see of the element and its ancestors, as a key; null when it is not in the document.
function signatureOf(element) {
  const root = globalThis.document && globalThis.document.documentElement;
  let signature = "";
  let node = element;
  for (let depth = 0; node && depth < 256; depth++) {
    signature += `${node.tagName || ""}#${node.id || ""}.${node.className || ""}|`;
    if (node === root) return signature;
    node = node.parentNode;
  }
  return null;
}

const NOTHING = { normal: new Map(), important: new Map() };
const cascades = new WeakMap();   // element -> { key, normal, important }

/// What the style sheets (and presentational hints) declare for an element: its normal and its !important values,
/// each the winner of the cascade among them.
function declaredFor(element) {
  if (!element || typeof element !== "object") return NOTHING;
  const signature = signatureOf(element);
  if (signature === null) return NOTHING;
  const key = `${version}|${viewport()}|${signature}`;
  const cached = cascades.get(element);
  if (cached && cached.key === key) return cached;
  const matched = [];
  let order = 0;
  for (const sheet of documentSheets()) {
    const applies = mediaHolds(sheet.media);
    for (const rule of sheet.rules) {
      const at = order++;
      if (!applies || !rule.media.every(mediaHolds)) continue;
      let best = -1;
      for (const { chain, specificity } of rule.selectors) {
        if (specificity > best && matchesSelectorChain(element, chain)) best = specificity;
      }
      if (best >= 0) matched.push({ specificity: best, order: at, declarations: rule.declarations });
    }
  }
  matched.sort((a, b) => a.specificity - b.specificity || a.order - b.order);
  const normal = new Map();
  const important = new Map();
  // body's bgcolor: a presentational hint, which every author rule overrides.
  if (element.tagName === "BODY" && typeof element.getAttribute === "function") {
    const bgcolor = element.getAttribute("bgcolor");
    if (bgcolor) normal.set("backgroundColor", bgcolor);
  }
  for (const { declarations } of matched) {
    for (const { key: property, value, important: isImportant } of declarations) (isImportant ? important : normal).set(property, value);
  }
  const entry = { key, normal, important };
  cascades.set(element, entry);
  return entry;
}

const INHERITED = new Set(["visibility", "color", "cursor", "direction", "fontFamily", "fontSize", "fontStyle", "fontVariant",
  "fontWeight", "letterSpacing", "lineHeight", "textAlign", "textIndent", "textTransform", "whiteSpace", "wordSpacing"]);

/// The cascade's winner for one property, before `var()` and the wide keywords: "" when nothing declares it.
function specified(element, key) {
  const style = element && element.style;
  const own = style ? style[key] : undefined;
  const hasOwn = (typeof own === "string" && own !== "") || typeof own === "number";
  if (hasOwn && typeof style.getPropertyPriority === "function" && style.getPropertyPriority(nameOf(key)) === "important") return own;
  const declared = declaredFor(element);
  if (declared.important.has(key)) return declared.important.get(key);
  if (hasOwn) return own;
  return declared.normal.has(key) ? declared.normal.get(key) : "";
}

/// A custom property's value for an element: its own, else its parent's -- custom properties inherit.
function customProperty(element, name, depth) {
  for (let node = element; node && depth < 64; node = node.parentNode, depth++) {
    const value = specified(node, name);
    if (value !== "") return resolve(node, name, value, depth + 1);
  }
  return "";
}

/// `var(--name, fallback)` substituted, a value of none of its custom properties being invalid (""), as CSS has it.
function substitute(element, value, depth) {
  let out = "";
  let i = 0;
  while (i < value.length) {
    const at = value.indexOf("var(", i);
    if (at === -1) { out += value.slice(i); break; }
    out += value.slice(i, at);
    let close = at + 4;
    for (let level = 1; close < value.length; close++) {
      if (value[close] === "(") level++;
      else if (value[close] === ")" && --level === 0) break;
    }
    const inner = value.slice(at + 4, close);
    const comma = inner.indexOf(",");
    const name = (comma === -1 ? inner : inner.slice(0, comma)).trim();
    let replacement = customProperty(element, name, depth + 1);
    if (replacement === "" && comma !== -1) replacement = substitute(element, inner.slice(comma + 1).trim(), depth + 1);
    if (replacement === "") return "";
    out += replacement;
    i = close + 1;
  }
  return out;
}

function resolve(element, key, value, depth) {
  if (typeof value !== "string" || depth > 64) return value;
  const keyword = value.trim().toLowerCase();
  if (keyword === "inherit" || (INHERITED.has(key) && (keyword === "unset" || keyword === "revert" || keyword === "revert-layer"))) {
    return element.parentNode ? resolve(element.parentNode, key, specified(element.parentNode, key), depth + 1) : "";
  }
  if (WIDE_KEYWORDS.has(keyword)) return "";
  return value.includes("var(") ? substitute(element, value, depth) : value;
}

/// The cascaded value of a property (camel-cased, as `element.style` keeps it) for an element: its style attribute and the
/// document's style sheets, weighed as CSS weighs them. "" when nothing gives it one.
export function cascadedValue(element, key) {
  if (!element || typeof element !== "object") return "";
  return resolve(element, key, specified(element, key), 0);
}

/// Every property the cascade gives an element a value for, with that value.
export function cascadedStyle(element) {
  const out = {};
  if (!element || typeof element !== "object") return out;
  const declared = declaredFor(element);
  const keys = new Set([...declared.normal.keys(), ...declared.important.keys()]);
  const style = element.style;
  if (style && typeof style === "object") {
    for (const key of Object.keys(style)) {
      const v = style[key];
      if ((typeof v === "string" && v !== "") || typeof v === "number") keys.add(key);
    }
  }
  for (const key of keys) {
    const value = cascadedValue(element, key);
    if (value !== "") out[key] = value;
  }
  return out;
}
