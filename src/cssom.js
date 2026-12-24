// The CSS Object Model of the page's style sheets: a <style>'s and a style sheet <link>'s `sheet`, its `cssRules`,
// `insertRule` and `deleteRule`, `document.styleSheets`, constructed sheets (`new CSSStyleSheet()`, `replaceSync`) and
// `document.adoptedStyleSheets`. style-sheets.js cascades the rules and loads the fonts their @font-face rules name.
//
// A page adds a font from script as often as from its markup: Phaser's own games make a <style>, append it to <head> and
// `element.sheet.insertRule('@font-face { font-family: "bebas"; src: url("assets/fonts/ttf/bebas.ttf") }', 0)`. With no
// `sheet` the scene's init threw "Cannot read properties of undefined (reading 'insertRule')" and nothing was drawn.
//
// What a sheet holds is what CSS Syntax parses out of its text, in order:
//   style rules        CSSStyleRule: `selectorText` (a selector query.js does not support selects nothing, and stays in
//                      the text) and `style`, a CSSStyleDeclaration whose every change re-cascades, and the rules nested in
//                      it (CSS Nesting 1), whose selectors are of what it selects: `&:hover`, `> img`, `.label`
//   @media             CSSMediaRule: `media`, `conditionText`, its own `cssRules`, `insertRule`, `deleteRule`
//   @font-face         CSSFontFaceRule: `style` holds its descriptors
//   @supports          CSSSupportsRule, whose rules apply where its condition holds (css-supports.js)
//   @layer             CSSLayerBlockRule and CSSLayerStatementRule: the cascade weighs a layer's rules by its order
//   @import            CSSImportRule, whose `styleSheet` is read from the package when the sheet is made
//   @property          CSSPropertyRule: a custom property's initial value, and whether it inherits
//   other known rules  @keyframes, @page, @namespace, @container, @counter-style, @font-feature-values, @charset: a
//                      CSSRule of the specification's `type`, its text kept as written and its insides not modelled (a
//                      @container block does not apply)
//   anything else      dropped, as a browser drops an at-rule it does not know
// A sheet's text is read once, when the sheet is made: `insertRule` changes the sheet and not the element's text, and
// new text (a <style>'s `textContent`, a <link>'s new file) makes a new sheet, as in a browser.

import { attributeValue, setAttributeValue } from "./own-attributes.js";
import DOMException from "./dom-exception.js";
import { parse as parseSelector, specificityOf } from "./query.js";
import { CSSStyleDeclaration, parseDeclarations } from "./css-style.js";
import { supportsCondition } from "./css-supports.js";

// ---- notification ---------------------------------------------------------------------------------------------------

let editListener = () => {};

/// style-sheets.js hears every edit of a sheet here, to drop its cascades and look at the fonts again.
export function onStyleSheetEdit(listener) {
  editListener = listener;
}

function edited(sheet) {
  // An imported sheet's edit is one of the sheet that imports it.
  for (let at = sheet; at; at = sheetOfRule(at._ownerRule)) at._edits++;
  editListener(sheet);
}

// ---- text -----------------------------------------------------------------------------------------------------------

/// The text without its comments; a "/*" inside a string is the string's.
export function withoutComments(text) {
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
export function splitTopLevel(text, separator) {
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

/// A selector list as the cascade matches it, [{ chain, specificity }]: a selector query.js does not support selects
/// nothing, and the rest of the list still does.
function selectorsOf(text) {
  const selectors = [];
  for (const selector of splitTopLevel(text, ",")) {
    let chains;
    try { chains = parseSelector(selector); } catch (_) { continue; }
    for (const chain of chains) selectors.push({ chain, specificity: specificityOf(chain) });
  }
  return selectors;
}

// ---- lists ----------------------------------------------------------------------------------------------------------

const INDEX = /^(?:0|[1-9]\d*)$/;

// A live list read by index (`list[0]`), as an indexed WebIDL interface is: `items` gives what it holds now.
function indexed(list, items) {
  return new Proxy(list, {
    get(target, key) {
      if (typeof key === "string" && INDEX.test(key)) return items()[Number(key)];
      return Reflect.get(target, key, target);
    },
    has(target, key) {
      if (typeof key === "string" && INDEX.test(key)) return Number(key) < items().length;
      return Reflect.has(target, key);
    },
  });
}

export class CSSRuleList {
  constructor(rules) {
    this._rules = rules;
    return indexed(this, () => this._rules);
  }

  get length() { return this._rules.length; }
  item(index) { return this._rules[index >>> 0] ?? null; }
  *[Symbol.iterator]() { yield* this._rules; }
  get [Symbol.toStringTag]() { return "CSSRuleList"; }
}

export class StyleSheetList {
  constructor(sheets) {
    this._sheets = sheets;
    return indexed(this, () => this._sheets());
  }

  get length() { return this._sheets().length; }
  item(index) { return this._sheets()[index >>> 0] ?? null; }
  *[Symbol.iterator]() { yield* this._sheets(); }
  get [Symbol.toStringTag]() { return "StyleSheetList"; }
}

/// A media query list: what a sheet's `media` and an @media rule's `media` are.
export class MediaList {
  constructor(get, set) {
    this._get = get;
    this._set = set;
  }

  get mediaText() { return this._get(); }
  set mediaText(value) { this._set(value === null || value === undefined ? "" : String(value).trim()); }
  get length() { return splitTopLevel(this._get(), ",").length; }
  item(index) { return splitTopLevel(this._get(), ",")[index >>> 0] ?? null; }

  appendMedium(medium) {
    const list = splitTopLevel(this._get(), ",");
    const text = String(medium).trim();
    if (text !== "" && !list.includes(text)) this._set([...list, text].join(", "));
  }

  deleteMedium(medium) {
    const list = splitTopLevel(this._get(), ",");
    const at = list.indexOf(String(medium).trim());
    if (at === -1) throw new DOMException(`Failed to execute 'deleteMedium' on 'MediaList': Failed to delete '${medium}'.`, "NotFoundError");
    list.splice(at, 1);
    this._set(list.join(", "));
  }

  toString() { return this._get(); }
  get [Symbol.toStringTag]() { return "MediaList"; }
}

// ---- rules ----------------------------------------------------------------------------------------------------------

const TYPES = {
  STYLE_RULE: 1, CHARSET_RULE: 2, IMPORT_RULE: 3, MEDIA_RULE: 4, FONT_FACE_RULE: 5, PAGE_RULE: 6, KEYFRAMES_RULE: 7,
  KEYFRAME_RULE: 8, MARGIN_RULE: 9, NAMESPACE_RULE: 10, COUNTER_STYLE_RULE: 11, SUPPORTS_RULE: 12,
  FONT_FEATURE_VALUES_RULE: 14,
};

/// The sheet a rule is in, through the rules it is nested in.
function sheetOfRule(rule) {
  let node = rule;
  while (node && node._parentRule) node = node._parentRule;
  return node ? node._parentStyleSheet : null;
}

function adopt(rules, sheet, parentRule) {
  for (const rule of rules) {
    rule._parentStyleSheet = sheet;
    rule._parentRule = parentRule;
    if (rule._rules) adopt(rule._rules, sheet, rule);
  }
}

export class CSSRule {
  constructor() {
    this._parentRule = null;
    this._parentStyleSheet = null;
  }

  get type() { return 0; }
  get cssText() { return ""; }
  set cssText(_) { /* setting a rule's text does nothing (CSSOM 6.4.2) */ }
  get parentRule() { return this._parentRule; }
  get parentStyleSheet() { return this._parentStyleSheet; }
}
for (const [name, value] of Object.entries(TYPES)) {
  Object.defineProperty(CSSRule, name, { value, enumerable: true });
  Object.defineProperty(CSSRule.prototype, name, { value, enumerable: true });
}

// A rule's declarations, whose every change is an edit of the sheet the rule is in.
function watchedStyle(rule, text) {
  let quiet = true;
  const style = new CSSStyleDeclaration(() => { if (!quiet) edited(sheetOfRule(rule)); });
  for (const [name, value, priority] of parseDeclarations(text)) style.setProperty(name, value, priority);
  quiet = false;
  return style;
}

const block = (declarations) => (declarations ? `{ ${declarations} }` : "{ }");

// The style rule a rule is nested in, whatever groups are between them, or null.
function styleRuleAround(rule) {
  let node = rule._parentRule;
  while (node && !(node instanceof CSSStyleRule)) node = node._parentRule;
  return node || null;
}

// `selector` with each `&` in it, outside strings and brackets, as `parent`.
const withParent = (selector, parent) => selector.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\[[^\]]*\]|\\.|&/g, (piece) => (piece === "&" ? parent : piece));

/// A nested rule's selector as it is written in full: one that does not say where what it is nested in goes is of what is
/// in that, `& .label`, `& > img`.
const relative = (selectorText) => splitTopLevel(selectorText, ",")
  .map((selector) => (/^[>+~]/.test(selector) || withParent(selector, "") === selector ? `& ${selector}` : selector)).join(", ");

/// A style rule's selector as one that is nested in none: `&:hover` in `.a, .b` is `:is(.a, .b):hover`, and `:scope:hover`
/// in nothing.
function wholeSelector(rule) {
  if (!rule._selectorText.includes("&")) return rule._selectorText;
  const around = styleRuleAround(rule);
  return withParent(rule._selectorText, around === null ? ":scope" : `:is(${wholeSelector(around)})`);
}

export class CSSStyleRule extends CSSRule {
  constructor(selectorText, body) {
    super();
    this._selectorText = selectorText;
    const { declarations, rules } = body.includes("{") ? parseBody(body) : { declarations: body, rules: [] };
    this._rules = rules;
    adopt(rules, null, this);
    this._list = new CSSRuleList(rules);
    this._declarations = declarations;
    this._style = null;
    this._parsed = { text: null, selectors: [] };
  }

  /// What it selects, as the cascade matches it.
  get _selectors() {
    const text = wholeSelector(this);
    if (this._parsed.text !== text) this._parsed = { text, selectors: selectorsOf(text) };
    return this._parsed.selectors;
  }

  get type() { return TYPES.STYLE_RULE; }
  get cssRules() { return this._list; }
  insertRule(rule, index = 0) { return insertRuleInto(this, this._rules, rule, index, false); }
  deleteRule(index) { deleteRuleFrom(this, this._rules, index, false); }
  get selectorText() { return this._selectorText; }

  set selectorText(value) {
    const text = String(value).trim();
    if (text === "") return;   // a selector that does not parse leaves the rule as it was
    this._selectorText = styleRuleAround(this) === null ? text : relative(text);
    edited(sheetOfRule(this));
  }

  // Made when it is first asked for: a framework's sheet has thousands of rules, and a page asks for few or none.
  get style() { return (this._style ??= watchedStyle(this, this._declarations)); }
  get _text() { return this._style === null ? this._declarations : this._style.cssText; }
  set style(value) { this.style.cssText = value; }
  get cssText() {
    const declarations = this.style.cssText;
    if (this._rules.length === 0) return `${this._selectorText} ${block(declarations)}`;
    return `${this._selectorText} {${declarations === "" ? "" : `\n  ${declarations}`}\n${indented(this._rules)}\n}`;
  }
}

const indented = (rules) => rules.map((rule) => `  ${rule.cssText}`).join("\n");

/// The declarations of a style rule that come after a rule nested in it, or that are in a group nested in it.
export class CSSNestedDeclarations extends CSSRule {
  constructor(declarations) {
    super();
    this._style = watchedStyle(this, declarations);
  }

  get _text() { return this._style.cssText; }
  get _selectors() { const around = styleRuleAround(this); return around === null ? [] : around._selectors; }
  get style() { return this._style; }
  set style(value) { this._style.cssText = value; }
  get cssText() { return this._style.cssText; }
}

export class CSSFontFaceRule extends CSSRule {
  constructor(declarations) {
    super();
    this._style = watchedStyle(this, declarations);
  }

  get type() { return TYPES.FONT_FACE_RULE; }
  get style() { return this._style; }
  get cssText() { return `@font-face ${block(this._style.cssText)}`; }
}

function insertRuleInto(owner, rules, text, index, inSheet) {
  const at = index >>> 0;
  const where = owner instanceof CSSStyleSheet ? "CSSStyleSheet" : owner.constructor.name;
  if (at > rules.length) {
    throw new DOMException(`Failed to execute 'insertRule' on '${where}': The index provided (${at}) is larger than the maximum index (${rules.length}).`, "IndexSizeError");
  }
  const nested = !inSheet && (owner instanceof CSSStyleRule || styleRuleAround(owner) !== null);
  const source = withoutComments(String(text));
  const parsed = nested ? parseBody(source).rules : parseRules(source);
  if (parsed.length !== 1) {
    throw new DOMException(`Failed to execute 'insertRule' on '${where}': Failed to parse the rule '${text}'.`, "SyntaxError");
  }
  const [rule] = parsed;
  const isImport = rule.type === TYPES.IMPORT_RULE;
  // @import (and @charset) come before every other rule of a sheet, and an @import is in no group (CSSOM 6.4.1).
  if (isImport && (!inSheet || rules.slice(0, at).some((r) => r.type !== TYPES.IMPORT_RULE && r.type !== TYPES.CHARSET_RULE))) {
    throw new DOMException(`Failed to execute 'insertRule' on '${where}': Failed to insert the rule.`, "HierarchyRequestError");
  }
  if (!isImport && rules.slice(at).some((r) => r.type === TYPES.IMPORT_RULE)) {
    throw new DOMException(`Failed to execute 'insertRule' on '${where}': Failed to insert the rule.`, "HierarchyRequestError");
  }
  rules.splice(at, 0, rule);
  const sheet = inSheet ? owner : sheetOfRule(owner);
  adopt([rule], sheet, inSheet ? null : owner);
  if (isImport) rule._load();
  edited(sheet);
  return at;
}

function deleteRuleFrom(owner, rules, index, inSheet) {
  const at = index >>> 0;
  if (at >= rules.length) {
    const where = inSheet ? "CSSStyleSheet" : owner.constructor.name;
    throw new DOMException(`Failed to execute 'deleteRule' on '${where}': The index provided (${at}) is larger than the maximum index (${Math.max(0, rules.length - 1)}).`, "IndexSizeError");
  }
  const [rule] = rules.splice(at, 1);
  const sheet = inSheet ? owner : sheetOfRule(owner);
  adopt([rule], null, null);
  edited(sheet);
}

export class CSSGroupingRule extends CSSRule {
  constructor(rules) {
    super();
    this._rules = rules;
    this._list = new CSSRuleList(rules);
  }

  get cssRules() { return this._list; }
  insertRule(rule, index = 0) { return insertRuleInto(this, this._rules, rule, index, false); }
  deleteRule(index) { deleteRuleFrom(this, this._rules, index, false); }
}

export class CSSConditionRule extends CSSGroupingRule {
  constructor(condition, rules) {
    super(rules);
    this._condition = condition;
  }

  get conditionText() { return this._condition; }
}

export class CSSMediaRule extends CSSConditionRule {
  constructor(condition, rules) {
    super(condition, rules);
    this._media = new MediaList(() => this._condition, (text) => {
      this._condition = text;
      edited(sheetOfRule(this));
    });
  }

  get type() { return TYPES.MEDIA_RULE; }
  get media() { return this._media; }
  set media(value) { this._media.mediaText = value; }
  get cssText() { return groupText(`@media ${this._condition}`, this._rules); }
}

// A group's text, `prelude` before its rules.
const groupText = (prelude, rules) => `${prelude} {\n${indented(rules)}\n}`;

export class CSSSupportsRule extends CSSConditionRule {
  get type() { return TYPES.SUPPORTS_RULE; }
  get cssText() { return groupText(`@supports ${this._condition}`, this._rules); }
}

export class CSSLayerBlockRule extends CSSGroupingRule {
  constructor(name, rules) {
    super(rules);
    this._name = name;
  }

  get name() { return this._name; }
  get cssText() { return groupText(this._name === "" ? "@layer" : `@layer ${this._name}`, this._rules); }
}

export class CSSLayerStatementRule extends CSSRule {
  constructor(names) {
    super();
    this._names = Object.freeze(names);
  }

  get nameList() { return this._names; }
  get cssText() { return `@layer ${this._names.join(", ")};`; }
}

export class CSSPropertyRule extends CSSRule {
  constructor(name, body) {
    super();
    this._name = name;
    const descriptors = new Map(parseDeclarations(body).map(([key, value]) => [key.toLowerCase(), value.trim()]));
    this._syntax = (descriptors.get("syntax") ?? "").replace(/^(["'])(.*)\1$/s, "$2");
    this._inherits = /^true$/i.test(descriptors.get("inherits") ?? "");
    this._initial = descriptors.get("initial-value") ?? null;
  }

  get name() { return this._name; }
  get syntax() { return this._syntax; }
  get inherits() { return this._inherits; }
  get initialValue() { return this._initial; }
  get cssText() {
    return `@property ${this._name} { syntax: "${this._syntax}"; inherits: ${this._inherits};${this._initial === null ? "" : ` initial-value: ${this._initial};`} }`;
  }
}

// `@import url(theme.css) layer(base) supports(display: grid) screen`: its parts, or null for no address.
function importParts(text) {
  const found = /^(?:url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)]*?))\s*\)|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*([\s\S]*)$/i.exec(text.trim());
  if (found === null) return null;
  const href = found[1] ?? found[2] ?? found[3] ?? found[4] ?? found[5];
  let media = found[6];
  let layer = null;
  let supports = null;
  const named = /^layer(?:\(\s*([^)]*?)\s*\))?(?=\s|$)\s*/i.exec(media);
  if (named !== null) {
    layer = named[1] ?? "";
    media = media.slice(named[0].length);
  }
  if (/^supports\(/i.test(media)) {
    let depth = 0;
    const end = [...media].findIndex((c) => (c === "(" ? (depth++, false) : c === ")" && --depth === 0));
    supports = media.slice(9, end < 0 ? media.length : end);
    media = end < 0 ? "" : media.slice(end + 1);
  }
  return { href, layer, supports, media: media.trim() };
}

// Reads a style sheet's file for an @import: element.js's, which reads a <link>'s. (url) => { text, href }, or it throws.
let readSheet = () => { throw new Error("no style sheet can be read yet"); };
export function readsStyleSheets(read) { readSheet = read; }

export class CSSImportRule extends CSSRule {
  constructor(prelude) {
    super();
    const { href, layer, supports, media } = importParts(prelude) ?? { href: "", layer: null, supports: null, media: "" };
    this._href = href;
    this._layer = layer;
    this._supports = supports;
    this._condition = media;
    this._sheet = null;
    this._media = new MediaList(() => this._condition, (text) => {
      this._condition = text;
      edited(sheetOfRule(this));
    });
  }

  /// Reads the sheet it names, against the address of the one it is in: not one it is itself in, and not one a condition
  /// rules out.
  _load() {
    if (this._sheet !== null || this._href === "" || (this._supports !== null && !supportsImport(this._supports))) return;
    const above = [];
    for (let sheet = sheetOfRule(this); sheet; sheet = sheetOfRule(sheet._ownerRule)) above.push(sheet._href);
    if (above.length > 32) return;
    let read;
    try {
      read = readSheet(this._href, above[0] ?? null);
    } catch (error) {
      console.warn(`[migo-web-adapter] the style sheet ${this._href}, which another imports, could not be loaded:`, error);
      return;
    }
    if (above.includes(read.href)) return;
    const sheet = new CSSStyleSheet();
    sheet._constructed = false;
    sheet._href = read.href;
    sheet._ownerRule = this;
    sheet._media = this._media;
    this._sheet = sheet;
    fill(sheet, read.text);
  }

  get type() { return TYPES.IMPORT_RULE; }
  get href() { return this._href; }
  get media() { return this._media; }
  set media(value) { this._media.mediaText = value; }
  get styleSheet() { return this._sheet; }
  get layerName() { return this._layer; }
  get supportsText() { return this._supports; }
  get cssText() {
    return `@import url("${this._href}")${this._layer === null ? "" : this._layer === "" ? " layer" : ` layer(${this._layer})`}${this._supports === null ? "" : ` supports(${this._supports})`}${this._condition === "" ? "" : ` ${this._condition}`};`;
  }
}
const supportsImport = (text) => supportsCondition(text) || supportsCondition(`(${text})`);

// The at-rules whose insides are not modelled, with the type CSSOM gives each; any other at-rule is dropped.
const KEPT_AT_RULES = {
  charset: TYPES.CHARSET_RULE, namespace: TYPES.NAMESPACE_RULE, page: TYPES.PAGE_RULE,
  "counter-style": TYPES.COUNTER_STYLE_RULE, "font-feature-values": TYPES.FONT_FEATURE_VALUES_RULE,
  container: 0, "font-palette-values": 0, "starting-style": 0, scope: 0,
};

/// One of an @keyframes rule's keyframes: `keyText`, the places it is at, and `style`.
export class CSSKeyframeRule extends CSSRule {
  constructor(places, body) {
    super();
    this._places = places;
    // What a keyframe says is `!important` it does not say (CSS Animations 1, 3).
    this._style = watchedStyle(this, parseDeclarations(body).filter(([, , priority]) => priority === "").map(([name, value]) => `${name}: ${value};`).join(" "));
  }

  get type() { return TYPES.KEYFRAME_RULE; }
  get keyText() { return this._places.map((place) => `${place}%`).join(", "); }
  set keyText(value) {
    const places = placesOf(String(value));
    if (places === null) throw new DOMException(`Failed to set the 'keyText' property on 'CSSKeyframeRule': The key '${value}' is invalid and cannot be parsed`, "SyntaxError");
    this._places = places;
    edited(sheetOfRule(this));
  }
  get style() { return this._style; }
  set style(value) { this._style.cssText = value; }
  get cssText() { return `${this.keyText} ${block(this._style.cssText)}`; }
}

// `from, 50%` as percentages, or null.
function placesOf(text) {
  const places = text.split(",").map((part) => {
    const word = part.trim().toLowerCase();
    return word === "from" ? 0 : word === "to" ? 100 : /^\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%$/.test(word) ? parseFloat(word) : NaN;
  });
  return places.every((place) => place >= 0 && place <= 100) ? places : null;
}

function keyframesIn(body) {
  return parseRules(body).filter((rule) => rule instanceof CSSStyleRule).map((rule) => [placesOf(rule._selectorText), rule._declarations])
    .filter(([places]) => places !== null).map(([places, declarations]) => new CSSKeyframeRule(places, declarations));
}

/// An @keyframes rule: its `name` and its keyframes. `_prefixed`: it is written `@-webkit-keyframes`, and is used where no
/// other has its name.
export class CSSKeyframesRule extends CSSRule {
  constructor(name, body, prefixed) {
    super();
    this._name = name;
    this._prefixed = prefixed;
    this._rules = keyframesIn(body);
    adopt(this._rules, null, this);
    this._list = new CSSRuleList(this._rules);
    for (let i = 0; i < this._rules.length; i++) this.#index(i);
  }

  // A keyframe is the rule's own property too, by its place.
  #index(i) {
    if (!Object.prototype.hasOwnProperty.call(this, i)) Object.defineProperty(this, i, { get() { return this._rules[i]; }, configurable: true });
  }

  get type() { return TYPES.KEYFRAMES_RULE; }
  get name() { return this._name; }
  set name(value) { this._name = String(value); edited(sheetOfRule(this)); }
  get cssRules() { return this._list; }
  get length() { return this._rules.length; }
  appendRule(text) {
    const [rule] = keyframesIn(withoutComments(String(text)));
    if (rule === undefined) return;
    this._rules.push(rule);
    this.#index(this._rules.length - 1);
    adopt([rule], null, this);
    edited(sheetOfRule(this));
  }
  #find(select) {
    const places = placesOf(String(select));
    return places === null ? -1 : this._rules.findLastIndex((rule) => rule._places.join() === places.join());
  }
  findRule(select) { return this._rules[this.#find(select)] ?? null; }
  deleteRule(select) {
    const at = this.#find(select);
    if (at < 0) return;
    adopt(this._rules.splice(at, 1), null, null);
    edited(sheetOfRule(this));
  }
  get cssText() { return `@${this._prefixed ? "-webkit-" : ""}keyframes ${this._name} { \n${indented(this._rules)}\n}`; }
}

class CSSKeptRule extends CSSRule {
  constructor(type, text) {
    super();
    this._type = type;
    this._text = text;
  }

  get type() { return this._type; }
  get cssText() { return this._text; }
}

// A layer's name: identifiers with dots between them.
const LAYER_NAME = /^[-\w\u0080-\uffff\\]+(?:\.[-\w\u0080-\uffff\\]+)*$/;

/// The rule an at-rule with a block is, or null for one a browser drops. `inside` parses the rules of a group.
function blockRule(prelude, body, inside) {
  const at = /^@([-a-zA-Z]+)\s*([\s\S]*)$/.exec(prelude);
  const name = at ? at[1].toLowerCase() : "";
  const text = at ? at[2].trim() : "";
  const group = (Rule, argument) => {
    const rule = new Rule(argument, inside(body));
    adopt(rule._rules, null, rule);
    return rule;
  };
  switch (name) {
    case "media": return group(CSSMediaRule, text);
    case "supports": return group(CSSSupportsRule, text);
    case "layer": return text === "" || LAYER_NAME.test(text) ? group(CSSLayerBlockRule, text) : null;
    case "property": return text.startsWith("--") ? new CSSPropertyRule(text, body) : null;
    case "font-face": return new CSSFontFaceRule(body);
    case "keyframes": case "-webkit-keyframes": {
      const quoted = /^(["'])(.*)\1$/s.exec(text);
      return text === "" ? null : new CSSKeyframesRule(quoted ? quoted[2] : text, body, name !== "keyframes");
    }
    default: return name in KEPT_AT_RULES ? new CSSKeptRule(KEPT_AT_RULES[name], `${prelude} {${body}}`) : null;
  }
}

/// The rule an at-rule without a block is, or null.
function statementRule(prelude) {
  const at = /^@([-a-zA-Z]+)\s*([\s\S]*)$/.exec(prelude);
  if (at === null) return null;
  const name = at[1].toLowerCase();
  if (name === "import") return importParts(at[2]) === null ? null : new CSSImportRule(at[2]);
  if (name === "layer") {
    const names = splitTopLevel(at[2], ",");
    return names.length > 0 && names.every((layer) => LAYER_NAME.test(layer)) ? new CSSLayerStatementRule(names) : null;
  }
  return name in KEPT_AT_RULES ? new CSSKeptRule(KEPT_AT_RULES[name], prelude + ";") : null;
}

/// What a style rule's block holds, or a group's in one: the declarations before the first rule, and the rules, the
/// declarations after one of them a CSSNestedDeclarations. In a group (`grouped`) all of them are.
function parseBody(source, grouped = false) {
  const rules = [];
  let declarations = "";
  let loose = "";
  const settle = () => {
    if (/[^;\s]/.test(loose)) {
      if (rules.length === 0 && !grouped) declarations = loose;
      else rules.push(new CSSNestedDeclarations(loose));
    }
    loose = "";
  };
  let i = 0;
  while (i < source.length) {
    const [stop, c] = nextStop(source, i);
    const until = stop === -1 ? source.length : stop;
    const prelude = source.slice(i, until).trim();
    // A custom property's value can be a block.
    if (c === "{" && !/^--[-\w]*\s*:/.test(prelude)) {
      const end = blockEnd(source, stop);
      const body = source.slice(stop + 1, end);
      i = end + 1;
      settle();
      const rule = prelude.startsWith("@") ? blockRule(prelude, body, (text) => parseBody(text, true).rules)
        : prelude === "" ? null : new CSSStyleRule(relative(prelude), body);
      if (rule !== null) rules.push(rule);
      continue;
    }
    const end = c === "{" ? blockEnd(source, stop) + 1 : until;
    if (!prelude.startsWith("@")) loose += `${source.slice(i, end)};`;
    i = c === "{" ? end : until + 1;
  }
  settle();
  return { declarations, rules };
}

/// A sheet's rules (or a group's), from text without comments.
function parseRules(source) {
  const rules = [];
  let i = 0;
  while (i < source.length) {
    const [stop, c] = nextStop(source, i);
    const prelude = source.slice(i, stop === -1 ? source.length : stop).trim();
    if (stop === -1 || c !== "{") {
      // A statement at-rule (@import, @charset, @namespace, @layer a, b;) or a stray `}` / `;`.
      const rule = c === ";" || stop === -1 ? statementRule(prelude) : null;
      // An @import after any other rule than @charset and a layers' statement is no rule.
      if (rule !== null && !(rule instanceof CSSImportRule && rules.some((before) => !(before instanceof CSSImportRule
        || before instanceof CSSLayerStatementRule || before.type === TYPES.CHARSET_RULE)))) rules.push(rule);
      if (stop === -1) break;
      i = stop + 1;
      continue;
    }
    const end = blockEnd(source, stop);
    const body = source.slice(stop + 1, end);
    i = end + 1;
    if (prelude.startsWith("@")) {
      const rule = blockRule(prelude, body, parseRules);
      if (rule !== null) rules.push(rule);
      continue;
    }
    if (prelude !== "") rules.push(new CSSStyleRule(prelude, body));
  }
  return rules;
}

// ---- sheets ---------------------------------------------------------------------------------------------------------

export class StyleSheet {
  get type() { return "text/css"; }
}

export class CSSStyleSheet extends StyleSheet {
  constructor(options = {}) {
    super();
    const init = options === null || options === undefined ? {} : options;
    this._owner = null;
    this._ownerRule = null;
    this._href = null;
    this._constructed = true;
    this._source = "";
    this._rules = [];
    this._list = new CSSRuleList(this._rules);
    this._edits = 0;
    this._disabled = !!init.disabled;
    const media = init.media;
    let mediaText = media instanceof MediaList ? media.mediaText : media === undefined ? "" : String(media);
    this._media = new MediaList(() => mediaText, (text) => {
      mediaText = text;
      edited(this);
    });
  }

  get href() { return this._href; }
  get ownerNode() { return this._owner; }
  get ownerRule() { return this._ownerRule; }
  get parentStyleSheet() { return sheetOfRule(this._ownerRule); }

  get title() {
    const title = this._owner && typeof this._owner.getAttribute === "function" ? attributeValue(this._owner, "title") : null;
    return title === null || title === undefined || title === "" ? null : String(title);
  }

  get media() { return this._media; }
  set media(value) { this._media.mediaText = value; }
  get disabled() { return this._disabled; }

  set disabled(value) {
    if (this._disabled === !!value) return;
    this._disabled = !!value;
    edited(this);
  }

  get cssRules() { return this._list; }
  get rules() { return this._list; }
  insertRule(rule, index = 0) { return insertRuleInto(this, this._rules, rule, index, true); }
  deleteRule(index) { deleteRuleFrom(this, this._rules, index, true); }

  // The legacy pair: a rule from a selector and declarations, appended unless an index is given; addRule returns -1.
  addRule(selector = "undefined", style = "undefined", index = undefined) {
    const declarations = String(style);
    this.insertRule(`${selector} { ${declarations}${declarations === "" ? "" : " "}}`, index === undefined ? this._rules.length : index);
    return -1;
  }

  removeRule(index = 0) { this.deleteRule(index); }

  /// A constructed sheet's rules from text; @import rules are not allowed in one and are dropped.
  replaceSync(text) {
    if (!this._constructed) {
      throw new DOMException("Failed to execute 'replaceSync' on 'CSSStyleSheet': Can't call replaceSync on non-constructed CSSStyleSheets.", "NotAllowedError");
    }
    const rules = parseRules(withoutComments(String(text))).filter((rule) => rule.type !== TYPES.IMPORT_RULE);
    for (const rule of this._rules) adopt([rule], null, null);
    this._rules.splice(0, this._rules.length, ...rules);
    adopt(rules, this, null);
    edited(this);
  }

  replace(text) {
    try {
      this.replaceSync(text);
      return Promise.resolve(this);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  get [Symbol.toStringTag]() { return "CSSStyleSheet"; }
}

// Gives a new sheet the rules of `text`, and reads the sheets they import.
function fill(sheet, text) {
  const rules = parseRules(withoutComments(String(text)));
  sheet._rules.push(...rules);
  adopt(rules, sheet, null);
  for (const rule of rules) if (rule instanceof CSSImportRule) rule._load();
}

/// The sheet of a <style> or a style sheet <link>: its rules from `text`, its media its element's `media` attribute,
/// `href` the <link>'s URL.
export function ownedSheet(owner, text, href) {
  const sheet = new CSSStyleSheet();
  sheet._constructed = false;
  sheet._owner = owner;
  sheet._href = href;
  sheet._source = text;
  const attribute = () => {
    const value = typeof owner.getAttribute === "function" ? attributeValue(owner, "media") : null;
    return value === null || value === undefined ? (typeof owner.media === "string" ? owner.media : "") : String(value);
  };
  sheet._media = new MediaList(attribute, (value) => {
    if (typeof owner.setAttribute === "function") setAttributeValue(owner, "media", value);
    edited(sheet);
  });
  fill(sheet, text);
  return sheet;
}

/// `document.adoptedStyleSheets`: an array of constructed sheets that applies after the document's, changed in place
/// (`push`) or replaced. `owner` is the interface it is of: a shadow tree has its own.
export function adoptedSheets(changed, owner = "Document") {
  const check = (sheet) => {
    if (!(sheet instanceof CSSStyleSheet) || !sheet._constructed) {
      throw new DOMException(`Failed to set the 'adoptedStyleSheets' property on '${owner}': Can't adopt non-constructed stylesheets.`, "NotAllowedError");
    }
  };
  const make = (sheets) => new Proxy(sheets, {
    set(target, key, value) {
      if (typeof key === "string" && INDEX.test(key)) check(value);
      const ok = Reflect.set(target, key, value);
      changed();
      return ok;
    },
    deleteProperty(target, key) {
      const ok = Reflect.deleteProperty(target, key);
      changed();
      return ok;
    },
  });
  let list = make([]);
  return {
    get: () => list,
    set: (value) => {
      if (value === null || value === undefined || typeof value[Symbol.iterator] !== "function") {
        throw new TypeError(`Failed to set the 'adoptedStyleSheets' property on '${owner}': The provided value cannot be converted to a sequence.`);
      }
      const sheets = [...value];
      sheets.forEach(check);
      list = make(sheets);
      changed();
    },
  };
}
