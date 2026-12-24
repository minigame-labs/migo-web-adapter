// Finding elements in the adapter's own tree: getElementsByTagName / ClassName / Name, querySelector(All), matches,
// closest -- and the selectors style sheets apply by. Engines create elements and look them up again -- p5.js makes a
// <main>, appends it to <body> and asks for it back by tag name; Babylon, Phaser and PlayCanvas look their canvas up by id
// or selector; Kontra puts every element it adds to the page after the last one it added, which it finds with
// `parent.querySelectorAll(":scope > [data-kontra]")` (each Scene and Button does, so a Kontra game with either threw
// while the adapter took no pseudo-class but `:root`).
//
// The grammar is Selectors Level 4's (https://www.w3.org/TR/selectors-4/) as a static page can answer it: a selector list
// of complex selectors; compounds joined by the descendant (whitespace), child (`>`), next-sibling (`+`) and
// subsequent-sibling (`~`) combinators; a compound a type selector or `*`, then `#id`, `.class`, attribute selectors
// (`[a]`, `[a=v]`, `~=`, `|=`, `^=`, `$=`, `*=`, with the `i` and `s` flags) and pseudo-classes; CSS escapes and strings
// throughout. The pseudo-classes: `:root`, `:scope`; the tree-structural ones (`:first-child`, `:last-child`,
// `:only-child`, `:nth-child(An+B [of S])`, `:nth-last-child`, `:first-of-type`, `:last-of-type`, `:only-of-type`,
// `:nth-of-type`, `:nth-last-of-type`, `:empty`); the logical ones (`:not()`, `:is()`, `:where()`, `:has()`); and the
// ones whose state the adapter holds (`:checked`, `:disabled`, `:enabled`, `:focus`, `:focus-within`, `:hover`,
// `:active`, `:link`, `:any-link`, `:visited`, `:target`, `:defined`; the pointer's, pointer-state.js). A
// pseudo-element (`::before`, `:after`) is a valid selector that matches no element. A pseudo-class that needs what the
// adapter does not track -- a form's validity, an element's language -- is a SyntaxError that says so, not a silent
// miss; inside `:is()` and `:where()`, whose lists forgive what is invalid, it is still that error, since what it would
// select is not nothing.

import { attributeValue } from "./own-attributes.js";
import { isDefined } from "./custom-elements.js";
import { isActivated, isHovered } from "./pointer-state.js";
import { htmlCollection } from "./html-collection.js";
import { nodeList, staticNodeList } from "./node-list.js";
import { containingShadow, flatParent, hostOf } from "./shadow-tree.js";
import { focusedElement } from "./focused.js";
import { openPopovers } from "./popover-state.js";

const exception = (message, name) => new (globalThis.DOMException || Error)(message, name);

// What the parser throws inside: INVALID (the text is not a selector) or an Unsupported (it is one the adapter cannot
// answer). Forgiving lists drop the first and pass on the second; parse() makes either the DOMException.
const INVALID = Symbol("invalid selector");
class Unsupported { constructor(what) { this.what = what; } }

// ---- the tokens: whitespace, comments, identifiers, strings (CSS Syntax 3, section 4) ---------------------------------

const isWhitespace = (c) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";
const isHex = (c) => c !== undefined && /^[0-9a-fA-F]$/.test(c);
const isNameStart = (c) => c !== undefined && (/^[a-zA-Z_]$/.test(c) || c.codePointAt(0) >= 0x80);
const isName = (c) => isNameStart(c) || (c !== undefined && /^[0-9-]$/.test(c));
const validEscape = (s, i) => s[i] === "\\" && s[i + 1] !== "\n" && s[i + 1] !== "\r" && s[i + 1] !== "\f";

// Comments from p.i: tokenizing drops them, so between two parts of a compound they are nothing at all.
function skipComments(p) {
  while (p.s[p.i] === "/" && p.s[p.i + 1] === "*") {
    const end = p.s.indexOf("*/", p.i + 2);
    p.i = end === -1 ? p.s.length : end + 2;
  }
}

/// Whitespace and comments from p.i; whether any whitespace was among them (a comment alone does not separate).
function skipWs(p) {
  let ws = false;
  for (;;) {
    if (isWhitespace(p.s[p.i])) { ws = true; p.i++; continue; }
    if (p.s[p.i] === "/" && p.s[p.i + 1] === "*") {
      const end = p.s.indexOf("*/", p.i + 2);
      p.i = end === -1 ? p.s.length : end + 2;
      continue;
    }
    return ws;
  }
}

// An escape after its backslash: up to six hex digits and one whitespace, or the character itself.
function readEscape(p) {
  p.i++;
  if (p.i >= p.s.length) return "�";
  if (isHex(p.s[p.i])) {
    let hex = "";
    while (hex.length < 6 && isHex(p.s[p.i])) hex += p.s[p.i++];
    if (p.s[p.i] === "\r" && p.s[p.i + 1] === "\n") p.i += 2;
    else if (isWhitespace(p.s[p.i])) p.i++;
    const code = parseInt(hex, 16);
    return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? "�" : String.fromCodePoint(code);
  }
  const c = String.fromCodePoint(p.s.codePointAt(p.i));
  p.i += c.length;
  return c;
}

function startsIdent(p) {
  const s = p.s, i = p.i;
  if (s[i] === "-") return isNameStart(s[i + 1]) || s[i + 1] === "-" || validEscape(s, i + 1);
  return isNameStart(s[i]) || validEscape(s, i);
}

function readIdent(p) {
  if (!startsIdent(p)) throw INVALID;
  let out = "";
  for (;;) {
    const c = p.s[p.i];
    if (validEscape(p.s, p.i)) out += readEscape(p);
    else if (isName(c)) { const ch = String.fromCodePoint(p.s.codePointAt(p.i)); out += ch; p.i += ch.length; }
    else return out;
  }
}

function readString(p) {
  const quote = p.s[p.i++];
  let out = "";
  for (;;) {
    if (p.i >= p.s.length) return out;   // an unclosed string ends at the end of the input
    const c = p.s[p.i];
    if (c === quote) { p.i++; return out; }
    if (c === "\n" || c === "\r" || c === "\f") throw INVALID;
    if (c === "\\") {
      const next = p.s[p.i + 1];
      if (next === "\n" || next === "\f") { p.i += 2; continue; }
      if (next === "\r") { p.i += p.s[p.i + 2] === "\n" ? 3 : 2; continue; }
      out += readEscape(p);
      continue;
    }
    out += c;
    p.i++;
  }
}

/// The text between a `(` at p.i and its `)`, which p.i is left after.
function readArguments(p) {
  const start = ++p.i;
  let depth = 1;
  while (p.i < p.s.length) {
    const c = p.s[p.i];
    if (c === "\\") { p.i += 2; continue; }
    if (c === '"' || c === "'") { readString(p); continue; }
    if (c === "(") depth++;
    else if (c === ")" && --depth === 0) { const text = p.s.slice(start, p.i); p.i++; return text; }
    p.i++;
  }
  return p.s.slice(start);   // an unclosed function ends at the end of the input
}

// ---- the grammar ----------------------------------------------------------------------------------------------------

// A parsed selector list is an array of chains; a chain is [{ compound, combinator }] left to right, `combinator` how the
// compound relates to the one before it (" ", ">", "+" or "~"; null for the first). A compound is
// { tag, writtenTag, universal, ids, classes, attrs, pseudos, pseudoElement }, or ANCHOR: the element a `:has()` asks about, which
// its relative selectors start from.
const ANCHOR = Object.freeze({ anchor: true });

const STATELESS = new Set([
  "root", "scope", "first-child", "last-child", "only-child", "first-of-type", "last-of-type", "only-of-type", "empty",
  "link", "any-link", "visited", "defined", "host",
]);
const STATEFUL = new Set(["checked", "disabled", "enabled", "focus", "focus-within", "hover", "active", "target", "open", "modal", "popover-open"]);
// Valid pseudo-classes whose answer is state the adapter does not hold.
const UNANSWERABLE = new Set([
  "focus-visible", "target-within", "local-link", "current", "past", "future", "playing", "paused",
  "seeking", "buffering", "stalled", "muted", "volume-locked", "closed", "fullscreen",
  "picture-in-picture", "autofill", "placeholder-shown", "default", "indeterminate", "valid", "invalid",
  "in-range", "out-of-range", "required", "optional", "user-valid", "user-invalid", "read-only", "read-write", "blank",
  "lang", "dir", "state", "-webkit-any", "-webkit-autofill",
]);
const NTH = new Set(["nth-child", "nth-last-child", "nth-of-type", "nth-last-of-type"]);
// Pseudo-elements (CSS Pseudo-Elements 4 and the ones Chromium knows); the four CSS 2 ones may be written with one colon.
const PSEUDO_ELEMENTS = new Set([
  "before", "after", "first-line", "first-letter", "marker", "placeholder", "selection", "backdrop",
  "file-selector-button", "cue", "cue-region", "grammar-error", "spelling-error", "target-text", "details-content",
  "part", "slotted", "highlight", "view-transition", "view-transition-group", "view-transition-image-pair",
  "view-transition-old", "view-transition-new", "scroll-marker", "scroll-marker-group", "column", "search-text",
]);
const LEGACY_PSEUDO_ELEMENTS = new Set(["before", "after", "first-line", "first-letter"]);

/// The An+B microsyntax (CSS Syntax 3, section 6.2) as [a, b].
function parseAnB(text) {
  const t = text.trim().toLowerCase();
  if (t === "odd") return [2, 1];
  if (t === "even") return [2, 0];
  let m = /^([+-]?\d+)$/.exec(t);
  if (m) return [0, parseInt(m[1], 10)];
  m = /^([+-]?)(\d*)n(?:\s*([+-])\s*(\d+)|(-\d+))?$/.exec(t);
  if (!m) throw INVALID;
  const a = (m[1] === "-" ? -1 : 1) * (m[2] === "" ? 1 : parseInt(m[2], 10));
  const b = m[5] !== undefined ? parseInt(m[5], 10) : m[3] !== undefined ? (m[3] === "-" ? -1 : 1) * parseInt(m[4], 10) : 0;
  return [a, b];
}

function parsePseudoClass(p, name, mode) {
  if (p.s[p.i] === "(") {
    const args = readArguments(p);
    switch (name) {
      case "not":
        return { name, list: parseNested(args, { ...mode, forgiving: false, relative: false }) };
      case "is": case "where": case "matches":
        return { name: name === "matches" ? "is" : name, list: parseNested(args, { ...mode, forgiving: true, relative: false }) };
      case "has":
        if (mode.inHas) throw INVALID;
        return { name, list: parseNested(args, { ...mode, forgiving: false, relative: true, inHas: true }) };
      case "host": case "host-context":
        return { name, list: parseNested(args, { ...mode, forgiving: false, relative: false }) };
      default:
        if (NTH.has(name)) {
          const of = /\s+of\s+/i.exec(args);
          if (of && (name === "nth-child" || name === "nth-last-child")) {
            const [a, b] = parseAnB(args.slice(0, of.index));
            return { name, a, b, of: parseNested(args.slice(of.index + of[0].length), { ...mode, forgiving: false, relative: false }) };
          }
          const [a, b] = parseAnB(args);
          return { name, a, b, of: null };
        }
        if (UNANSWERABLE.has(name)) throw new Unsupported(`:${name}()`);
        throw INVALID;
    }
  }
  if (STATELESS.has(name) || STATEFUL.has(name)) return { name };
  if (UNANSWERABLE.has(name)) throw new Unsupported(`:${name}`);
  throw INVALID;
}

function parseAttribute(p) {
  p.i++;
  skipWs(p);
  if (p.s[p.i] === "|" || p.s[p.i] === "*" || (startsIdent(p) && /^[^\s=~^$*\]|]*\|(?!=)/.test(p.s.slice(p.i)))) {
    throw new Unsupported("namespaced attributes");
  }
  const written = readIdent(p), name = written.toLowerCase();
  skipWs(p);
  // A block still open at the end of the input closes there (CSS Syntax 3, 5.4.8).
  if (p.s[p.i] === "]" || p.i >= p.s.length) { p.i++; return { name, written, op: null, value: null, flag: null }; }
  let op;
  if (p.s[p.i] === "=") { op = "="; p.i++; }
  else if ("~|^$*".includes(p.s[p.i]) && p.s[p.i + 1] === "=") { op = p.s[p.i] + "="; p.i += 2; }
  else throw INVALID;
  skipWs(p);
  const value = p.s[p.i] === '"' || p.s[p.i] === "'" ? readString(p) : readIdent(p);
  skipWs(p);
  let flag = null;
  if (startsIdent(p)) {
    flag = readIdent(p).toLowerCase();
    if (flag !== "i" && flag !== "s") throw INVALID;
    skipWs(p);
  }
  if (p.s[p.i] !== "]" && p.i < p.s.length) throw INVALID;
  p.i++;
  return { name, written, op, value, flag };
}

function parseCompound(p, mode) {
  const c = { tag: null, writtenTag: null, universal: false, ids: [], classes: [], attrs: [], pseudos: [], pseudoElement: null };
  let any = false;
  if (p.s[p.i] === "*") { c.universal = true; p.i++; any = true; }
  else if (startsIdent(p)) { c.writtenTag = readIdent(p); c.tag = c.writtenTag.toLowerCase(); any = true; }
  if (p.s[p.i] === "|" && p.s[p.i + 1] !== "=") throw new Unsupported("namespace prefixes");
  // A pseudo-element ends its compound: Chromium takes nothing after one (`::before:hover` is a SyntaxError there).
  while (c.pseudoElement === null) {
    skipComments(p);
    const ch = p.s[p.i];
    if (ch === "#") { p.i++; c.ids.push(readIdent(p)); }
    else if (ch === ".") { p.i++; c.classes.push(readIdent(p)); }
    else if (ch === "[") c.attrs.push(parseAttribute(p));
    else if (ch === ":" && p.s[p.i + 1] === ":") {
      if (c.pseudoElement !== null || mode.nested) throw INVALID;
      p.i += 2;
      const name = readIdent(p).toLowerCase();
      if (p.s[p.i] === "(") {
        const args = readArguments(p);
        if (name === "slotted") c.slotted = parseNested(args, { ...mode, forgiving: false, relative: false });
        else if (name === "part") c.parts = args.split(/[\t\n\f\r ]+/).filter(Boolean);
      } else if (name === "slotted" || name === "part") throw INVALID;
      if (!PSEUDO_ELEMENTS.has(name) && !name.startsWith("-webkit-")) throw INVALID;
      c.pseudoElement = name;
    } else if (ch === ":") {
      p.i++;
      const name = readIdent(p).toLowerCase();
      if (LEGACY_PSEUDO_ELEMENTS.has(name) && p.s[p.i] !== "(") {
        if (mode.nested) throw INVALID;
        c.pseudoElement = name;
      } else {
        c.pseudos.push(parsePseudoClass(p, name, mode));
      }
    } else break;
    any = true;
  }
  if (!any) throw INVALID;
  return c;
}

function parseComplex(p, mode) {
  const chain = [];
  let combinator = null;
  if (mode.relative) {
    chain.push({ compound: ANCHOR, combinator: null });
    if (">+~".includes(p.s[p.i])) { combinator = p.s[p.i++]; skipWs(p); }
    else combinator = " ";
  }
  for (;;) {
    const compound = parseCompound(p, mode);
    chain.push({ compound, combinator: chain.length ? combinator : null });
    const ws = skipWs(p);
    const c = p.s[p.i];
    if (p.i >= p.s.length || c === ",") return chain;
    if (compound.pseudoElement !== null) throw INVALID;
    if (c === ">" || c === "+" || c === "~") { combinator = c; p.i++; skipWs(p); continue; }
    if (ws) { combinator = " "; continue; }
    throw INVALID;
  }
}

/// A whole selector list, to the end of p.s.
function parseList(p, mode) {
  const out = [];
  for (;;) {
    const start = p.i;
    try {
      skipWs(p);
      out.push(parseComplex(p, mode));
    } catch (e) {
      if (!(mode.forgiving && e === INVALID)) throw e;
      // A forgiving list drops the item: from where it began to the next comma outside brackets and quotes.
      p.i = start;
      let depth = 0;
      while (p.i < p.s.length && !(depth === 0 && p.s[p.i] === ",")) {
        const c = p.s[p.i];
        if (c === "\\") { p.i += 2; continue; }
        if (c === '"' || c === "'") { try { readString(p); } catch (_) { p.i++; } continue; }
        if (c === "(" || c === "[") depth++;
        else if (c === ")" || c === "]") depth--;
        p.i++;
      }
    }
    if (p.i >= p.s.length) return out;
    p.i++;   // the comma
  }
}

function parseNested(text, mode) {
  const list = parseList({ s: text, i: 0 }, { ...mode, nested: true });
  if (list.length === 0 && !mode.forgiving) throw INVALID;
  return list;
}

const cache = new Map();

/// A selector parsed to a list of chains (see ANCHOR above); a SyntaxError DOMException when it is not a selector, or is
/// one the adapter cannot answer.
export function parse(selector) {
  const source = String(selector);
  let parsed = cache.get(source);
  if (parsed) return parsed;
  try {
    parsed = parseList({ s: source, i: 0 }, { forgiving: false, relative: false, nested: false, inHas: false });
  } catch (e) {
    if (e === INVALID) throw exception(`'${source}' is not a valid selector.`, "SyntaxError");
    if (e instanceof Unsupported) throw exception(`'${source}' is not a selector this adapter supports (${e.what}).`, "SyntaxError");
    throw e;
  }
  if (parsed.length === 0) throw exception(`'${source}' is not a valid selector.`, "SyntaxError");
  if (cache.size > 200) cache.clear();
  cache.set(source, parsed);
  return parsed;
}

// ---- matching -------------------------------------------------------------------------------------------------------

const isElement = (node) => !!node && node.nodeType === 1;

const parentOf = (node) => node.parentNode || null;

// The element among a node's parent's children, in order; a node without a parent is alone among them.
function elementSiblings(node) {
  const parent = node.parentNode;
  const kids = parent && parent.childNodes;
  if (!kids || typeof kids.length !== "number") return [node];
  const out = [];
  for (let i = 0; i < kids.length; i++) if (isElement(kids[i])) out.push(kids[i]);
  return out;
}

function previousElement(node) {
  const siblings = elementSiblings(node);
  const i = siblings.indexOf(node);
  return i > 0 ? siblings[i - 1] : null;
}

const localName = (el) => String(el.tagName || el.nodeName || "").toLowerCase();

// An element of an XML document (dom-parser.js) is known by its local name, whatever its prefix, and a selector's names are
// compared with it and with its attributes as they are written: in XML `Tile` is not `tile`. `:first-of-type` and its like
// count elements of one name in one namespace.
const isXML = (el) => el._isXML === true;
const typeOf = (el) => (isXML(el) ? `${el.localName} ${el.namespaceURI || ""}` : localName(el));

const attributeOf = (el, name) => {
  if (typeof el.getAttribute === "function") {
    const value = attributeValue(el, name);
    if (value !== null && value !== undefined) return String(value);
  }
  if (name === "id") return el.id ? String(el.id) : null;
  if (name === "class") return el.className && typeof el.className === "string" ? el.className : null;
  return null;
};

// An element's id and classes as a page last set them: the properties, which a page writes as often as the attributes
// (an SVG element's className is an SVGAnimatedString, so its class attribute is read instead).
const idOf = (el) => typeof el.id === "string" ? el.id : (attributeOf(el, "id") || "");
const isHtml = (el) => (!el.namespaceURI && !isXML(el)) || el.namespaceURI === "http://www.w3.org/1999/xhtml";

// HTML 4.16.2: attributes whose values an attribute selector compares ASCII case-insensitively on an HTML element.
const CASELESS_VALUES = new Set(("accept accept-charset align alink axis bgcolor charset checked clear codetype color compact " +
  "declare defer dir direction disabled enctype face frame hreflang http-equiv lang language link media method multiple " +
  "nohref noresize noshade nowrap readonly rel rev rules scope scrolling selected shape target text type valign valuetype " +
  "vlink").split(" "));
const asciiLower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

function matchesAttribute(el, { name, written, op, value, flag }) {
  let actual = attributeOf(el, isXML(el) ? written : name);
  if (actual === null) return false;
  if (op === null) return true;
  let wanted = value;
  if (flag === "i" || (flag === null && CASELESS_VALUES.has(name) && isHtml(el))) {
    actual = asciiLower(actual);
    wanted = asciiLower(wanted);
  }
  switch (op) {
    case "=": return actual === wanted;
    case "~=": return wanted !== "" && !/\s/.test(wanted) && actual.split(/[ \t\n\r\f]+/).includes(wanted);
    case "|=": return actual === wanted || actual.startsWith(wanted + "-");
    case "^=": return wanted !== "" && actual.startsWith(wanted);
    case "$=": return wanted !== "" && actual.endsWith(wanted);
    case "*=": return wanted !== "" && actual.includes(wanted);
  }
  return false;
}

function classesOf(el) {
  const value = typeof el.className === "string" ? el.className : attributeOf(el, "class");
  return value ? value.split(/[ \t\n\r\f]+/) : [];
}

// Whether a's index (1-based) among `list` is A*n+B for some n >= 0.
function nthMatches(a, b, index) {
  if (a === 0) return index === b;
  const n = (index - b) / a;
  return Number.isInteger(n) && n >= 0;
}

function nthIndex(el, pseudo, ctx) {
  let siblings = elementSiblings(el);
  if (pseudo.name.endsWith("of-type")) {
    const type = typeOf(el);
    siblings = siblings.filter((s) => typeOf(s) === type);
  } else if (pseudo.of) {
    if (!pseudo.of.some((chain) => matchesAt(el, chain, chain.length - 1, ctx))) return -1;
    siblings = siblings.filter((s) => pseudo.of.some((chain) => matchesAt(s, chain, chain.length - 1, ctx)));
  }
  const i = siblings.indexOf(el);
  return pseudo.name.startsWith("nth-last") ? siblings.length - i : i + 1;
}

// HTML 4.16.3: what is disabled. A form control with the attribute, or inside a disabled fieldset other than in its
// first legend; an option with it or in a disabled optgroup; an optgroup or a fieldset with it.
const FORM_CONTROLS = new Set(["button", "input", "select", "textarea"]);
const DISABLEABLE = new Set([...FORM_CONTROLS, "optgroup", "option", "fieldset"]);
const hasAttribute = (el, name) => typeof el.hasAttribute === "function" ? attributeValue(el, name) !== null : attributeOf(el, name) !== null;

/// Whether `el` is a form control, option, optgroup or fieldset that is disabled -- by its attribute, an optgroup's or a
/// fieldset's (HTML 4.10.18.5): what `:disabled` selects, and an element focus does not go to (focus.js).
export function isActuallyDisabled(el) {
  return DISABLEABLE.has(localName(el)) && actuallyDisabled(el);
}

function actuallyDisabled(el) {
  const type = localName(el);
  if (hasAttribute(el, "disabled")) return true;
  if (type === "option") {
    const parent = el.parentNode;
    return isElement(parent) && localName(parent) === "optgroup" && hasAttribute(parent, "disabled");
  }
  if (!FORM_CONTROLS.has(type) && type !== "fieldset") return false;
  // `child` is the fieldset's child on the way up from el: el is in the fieldset's first legend when that is the legend.
  for (let child = el, node = el.parentNode; isElement(node); child = node, node = node.parentNode) {
    if (localName(node) !== "fieldset" || !hasAttribute(node, "disabled")) continue;
    const firstLegend = Array.from(node.childNodes || []).find((k) => isElement(k) && localName(k) === "legend");
    if (child !== firstLegend) return true;
  }
  return false;
}

function isChecked(el) {
  const type = localName(el);
  if (type === "input") {
    const kind = asciiLower(String(typeof el.type === "string" ? el.type : attributeOf(el, "type") || ""));
    return (kind === "checkbox" || kind === "radio") && el.checked === true;
  }
  if (type === "option") return typeof el.selected === "boolean" ? el.selected : hasAttribute(el, "selected");
  return false;
}

function focused() {
  const document = globalThis.document;
  const active = focusedElement();
  return active && active !== document.body ? active : null;
}

function matchesPseudo(el, pseudo, ctx) {
  const document = isXML(el) ? el.ownerDocument : globalThis.document;
  switch (pseudo.name) {
    case "root": return !!document && el === document.documentElement;
    case "scope": return ctx.scope ? el === ctx.scope : !!document && el === document.documentElement;
    case "first-child": return elementSiblings(el)[0] === el;
    case "last-child": { const s = elementSiblings(el); return s[s.length - 1] === el; }
    case "only-child": return elementSiblings(el).length === 1;
    case "first-of-type": case "last-of-type": case "only-of-type": {
      const type = typeOf(el);
      const s = elementSiblings(el).filter((x) => typeOf(x) === type);
      return pseudo.name === "first-of-type" ? s[0] === el : pseudo.name === "last-of-type" ? s[s.length - 1] === el : s.length === 1;
    }
    case "nth-child": case "nth-last-child": case "nth-of-type": case "nth-last-of-type": {
      const index = nthIndex(el, pseudo, ctx);
      return index > 0 && nthMatches(pseudo.a, pseudo.b, index);
    }
    case "empty": {
      const kids = el.childNodes || [];
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (isElement(k) || ((k.nodeType === 3 || k.nodeType === 4) && String(k.data ?? k.textContent ?? "") !== "")) return false;
      }
      return true;
    }
    case "not": return !pseudo.list.some((chain) => matchesAt(el, chain, chain.length - 1, ctx));
    case "is": case "where": return pseudo.list.some((chain) => matchesAt(el, chain, chain.length - 1, ctx));
    case "has": return pseudo.list.some((chain) => hasRelative(el, chain, ctx));
    case "checked": return isHtml(el) && isChecked(el);
    case "disabled": return isHtml(el) && DISABLEABLE.has(localName(el)) && actuallyDisabled(el);
    case "enabled": return isHtml(el) && DISABLEABLE.has(localName(el)) && !actuallyDisabled(el);
    case "focus": return el === focused();
    case "focus-within": {
      for (let node = focused(); node; node = flatParent(node)) if (node === el) return true;
      return false;
    }
    // The host of the shadow tree whose style sheet asks, and what it is in.
    case "host": return el === ctx.host && (!pseudo.list || selects(pseudo.list, el, PLAIN));
    case "host-context": {
      if (el !== ctx.host) return false;
      for (let node = el; node; node = flatParent(node)) if (isElement(node) && selects(pseudo.list, node, PLAIN)) return true;
      return false;
    }
    case "hover": return isHovered(el);
    case "active": return isActivated(el);
    case "link": case "any-link": return isHtml(el) && ["a", "area"].includes(localName(el)) && hasAttribute(el, "href");
    case "visited": return false;
    case "open": return isHtml(el) && ["dialog", "details"].includes(localName(el)) && hasAttribute(el, "open");
    case "modal": return el._modal === true;
    case "popover-open": return openPopovers.has(el);
    case "defined": return isXML(el) || isDefined(el);
    case "target": {
      const hash = globalThis.location && String(globalThis.location.hash || "");
      if (hash.length < 2) return false;
      let id = hash.slice(1);
      try { id = decodeURIComponent(id); } catch (_) { /* as written */ }
      return idOf(el) === id;
    }
  }
  return false;
}

// What a combinator walks to may be a fragment, which no compound selects: `:scope` names only an element (Chromium's
// fragment.querySelectorAll(":scope > *") finds nothing).
function matchesCompound(node, c, ctx) {
  if (c === ANCHOR) return node === ctx.anchor;
  if (!isElement(node)) return false;
  if (c.pseudoElement !== null && c.pseudoElement !== ctx.through) return false;
  // To its own tree's style sheets a host has nothing but being the host (CSS Scoping 3.2.1).
  if (node === ctx.host && !namesHost(c)) return false;
  if (c.tag !== null && (isXML(node) ? node.localName !== c.writtenTag : localName(node) !== c.tag)) return false;
  if (c.ids.length) { const id = idOf(node); for (const want of c.ids) if (id !== want) return false; }
  if (c.classes.length) { const have = classesOf(node); for (const want of c.classes) if (!have.includes(want)) return false; }
  for (const a of c.attrs) if (!matchesAttribute(node, a)) return false;
  for (const pseudo of c.pseudos) if (!matchesPseudo(node, pseudo, ctx)) return false;
  return true;
}

const namesHost = (c) => c.tag === null && !c.universal && c.ids.length === 0 && c.classes.length === 0 && c.attrs.length === 0
  && c.pseudos.some(({ name, list }) => name === "host" || name === "host-context"
    || (!!list && list.some((chain) => chain.some(({ compound }) => compound !== ANCHOR && namesHost(compound)))));

// What is above `node` for a combinator: in a shadow tree's own style sheets, the host is above what is at its top.
const aboveIn = (node, ctx) => (ctx.host === undefined ? parentOf(node)
  : node === ctx.host ? null : node.parentNode === ctx.root ? ctx.host : parentOf(node));

function matchesAt(node, chain, index, ctx) {
  const { compound, combinator } = chain[index];
  if (!matchesCompound(node, compound, ctx)) return false;
  if (index === 0) return true;
  switch (combinator) {
    case ">": { const parent = aboveIn(node, ctx); return !!parent && matchesAt(parent, chain, index - 1, ctx); }
    case " ":
      for (let a = aboveIn(node, ctx); a; a = aboveIn(a, ctx)) if (matchesAt(a, chain, index - 1, ctx)) return true;
      return false;
    case "+": { const prev = previousElement(node); return !!prev && matchesAt(prev, chain, index - 1, ctx); }
    case "~":
      for (let s = previousElement(node); s; s = previousElement(s)) if (matchesAt(s, chain, index - 1, ctx)) return true;
      return false;
  }
  return false;
}

// `:has(<relative selector>)` of el: some element the selector reaches from el -- below it for `>` and the descendant
// combinator, among its later siblings and below them for `+` and `~` -- is what it selects, anchored at el.
function hasRelative(el, chain, ctx) {
  const inner = { scope: ctx.scope, anchor: el };
  const test = (node) => matchesAt(node, chain, chain.length - 1, inner);
  const first = chain[1].combinator;
  if (first === " " || first === ">") {
    for (const node of descendants(el)) if (test(node)) return true;
    return false;
  }
  const siblings = elementSiblings(el);
  for (let i = siblings.indexOf(el) + 1; i > 0 && i < siblings.length; i++) {
    if (test(siblings[i])) return true;
    for (const node of descendants(siblings[i])) if (test(node)) return true;
  }
  return false;
}

/// Whether `el` is what one parsed chain (an element of what `parse` returns) selects, as a style sheet's rule does: with
/// no scoping root, so `:scope` is `:root`. `root` is the ShadowRoot whose style sheet it is, null for the document's.
export function matchesSelectorChain(el, chain, root = null) {
  return matchesAt(el, chain, chain.length - 1, sheetContext(root));
}

const PLAIN = { scope: null, anchor: null };
const sheetContext = (root) => (root === null ? PLAIN : { scope: null, anchor: null, root, host: hostOf(root) });

/// Whether a chain of a style sheet of `root` selects `el` as what is assigned to `slot`: `slot::slotted(img)`.
export function matchesSlotted(el, slot, chain, root) {
  const { compound } = chain[chain.length - 1];
  return compound.pseudoElement === "slotted" && selects(compound.slotted, el, PLAIN)
    && matchesAt(slot, chain, chain.length - 1, { ...sheetContext(root), through: "slotted" });
}

/// Whether a chain of a style sheet of the tree `host` is in (`root`, null for the document) selects `el`, in `host`'s
/// shadow tree, by its `part` attribute: `video-player::part(controls)`.
export function matchesPart(el, host, chain, root) {
  const { compound } = chain[chain.length - 1];
  if (compound.pseudoElement !== "part") return false;
  const parts = String(attributeOf(el, "part") || "").split(/[\t\n\f\r ]+/);
  return compound.parts.every((part) => parts.includes(part))
    && matchesAt(host, chain, chain.length - 1, { ...sheetContext(root), through: "part" });
}

/// Whether what a parsed chain selects can change while an element's key for a kept cascade stays (style-sheets.js:
/// the element's and its ancestors' tags, ids and classes, the tree's shape, the attributes): when it reads a sibling or
/// a descendant (`+`, `~`, `:has()`, `:nth-child(An+B of S)`), an input's checkedness, the focus, the pointer or the URL's
/// fragment.
export function isVolatile(chain) {
  return chain.some(({ compound, combinator }) => combinator === "+" || combinator === "~" || (compound !== ANCHOR &&
    compound.pseudos.some((pseudo) => STATEFUL.has(pseudo.name) || pseudo.name === "has" || !!pseudo.of ||
      (pseudo.list && pseudo.list.some(isVolatile))) || (!!compound.slotted && compound.slotted.some(isVolatile))));
}

/// The key of the elements a parsed chain can select, by its last compound -- `#id`, `.class`, a tag, or `*` where it names
/// none of them or a pseudo-element, whose compound is of another element -- and `keysOf` an element, every key a chain that
/// selects it can have. A style sheet asks of an element only the rules under its keys.
export function keyOfChain(chain) {
  const { compound } = chain[chain.length - 1];
  if (compound === ANCHOR || compound.pseudoElement !== null) return "*";
  if (compound.ids.length > 0) return `#${compound.ids[0]}`;
  if (compound.classes.length > 0) return `.${compound.classes[0]}`;
  return compound.tag ?? "*";
}
export function keysOf(element) {
  return ["*", asciiLower(localName(element)), `#${idOf(element)}`, ...classesOf(element).map((name) => `.${name}`)];
}

/// A parsed chain's specificity as one comparable number: its ids, then its classes, attributes and pseudo-classes, then
/// its types and pseudo-elements (Selectors 4, section 17), each counted in base 1000. `:is()`, `:not()` and `:has()`
/// count as their most specific argument, `:where()` as nothing, `:nth-child(An+B of S)` as a pseudo-class and S's.
export function specificityOf(chain) {
  let total = 0;
  for (const { compound } of chain) {
    if (compound === ANCHOR) continue;
    total += compound.ids.length * 1e6 + (compound.classes.length + compound.attrs.length) * 1e3;
    if (compound.tag !== null) total += 1;
    if (compound.pseudoElement !== null) total += 1;
    if (compound.slotted) total += mostSpecific(compound.slotted);
    for (const pseudo of compound.pseudos) {
      if (pseudo.name === "where") continue;
      if (pseudo.name === "is" || pseudo.name === "not" || pseudo.name === "has") total += mostSpecific(pseudo.list);
      else total += 1e3 + mostSpecific(pseudo.of || (pseudo.name.startsWith("host") && pseudo.list) || []);
    }
  }
  return total;
}

const mostSpecific = (list) => list.reduce((best, chain) => Math.max(best, specificityOf(chain)), 0);

const selects = (chains, el, ctx) => chains.some((chain) => matchesAt(el, chain, chain.length - 1, ctx));

// What a selector asked of `node` goes by: in a shadow tree `:host` is its host, above what is at its top.
const contextOf = (node, scope) => ({ ...sheetContext(containingShadow(node)), scope });

export function matches(el, selector) {
  return selects(parse(selector), el, contextOf(el, el));
}

export function closest(el, selector) {
  const chains = parse(selector);
  const ctx = contextOf(el, el);
  for (let node = el; node; node = node.parentNode) {
    if (isElement(node) && selects(chains, node, ctx)) return node;
  }
  return null;
}

/// Element descendants of `root` in document order.
function* descendants(root) {
  const kids = root.childNodes || [];
  for (let i = 0; i < kids.length; i++) {
    if (!isElement(kids[i]) && kids[i].nodeType !== 11) continue;
    if (isElement(kids[i])) yield kids[i];
    yield* descendants(kids[i]);
  }
}

/// The elements below `root` a selector selects, in document order; `scope` is what `:scope` names: the element
/// whose querySelectorAll this is, or null -- a document's or a fragment's, where it names the root element as `:root`
/// does.
export function queryAll(root, selector, scope = root) {
  const chains = parse(selector);
  const ctx = contextOf(root, scope);
  const out = [];
  for (const el of descendants(root)) if (selects(chains, el, ctx)) out.push(el);
  return out;
}

export function queryFirst(root, selector, scope = root) {
  const chains = parse(selector);
  const ctx = contextOf(root, scope);
  for (const el of descendants(root)) if (selects(chains, el, ctx)) return el;
  return null;
}

// `querySelectorAll` (DOM 4.2.6): a static NodeList -- the elements as they were when it was asked.
export function queryAllStatic(root, selector, scope = root) {
  return staticNodeList(queryAll(root, selector, scope));
}

// `getElementsByTagName` and `getElementsByClassName` (DOM 4.2.10): a live HTMLCollection of the descendants that match,
// which follows the tree as it changes -- `while (list.length) list[0].classList.remove("x")` ends -- and walks it again at
// each access.
export function byTagName(root, name) {
  const wanted = String(name).toLowerCase();
  return htmlCollection(() => {
    const out = [];
    for (const el of descendants(root)) {
      if (wanted === "*" || localName(el) === wanted) out.push(el);
    }
    return out;
  });
}

export function byClassName(root, names) {
  const wanted = String(names).split(/[ \t\n\r\f]+/).filter(Boolean);
  return htmlCollection(() => {
    const out = [];
    if (wanted.length === 0) return out;
    for (const el of descendants(root)) {
      const have = classesOf(el);
      if (wanted.every((cls) => have.includes(cls))) out.push(el);
    }
    return out;
  });
}

/// getElementsByName (HTML 3.1.5): a live NodeList of the elements whose name attribute is exactly `name`.
export function byName(root, name) {
  const wanted = String(name);
  return nodeList(() => {
    const out = [];
    for (const el of descendants(root)) if (attributeOf(el, "name") === wanted) out.push(el);
    return out;
  });
}

export function byId(root, id) {
  const wanted = String(id);
  for (const el of descendants(root)) if (idOf(el) === wanted) return el;
  return null;
}
