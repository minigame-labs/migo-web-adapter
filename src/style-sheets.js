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
//   - each sheet's rules as the CSSOM holds them (cssom.js), with what script inserted, deleted or changed through it,
//     and the constructed sheets of `document.adoptedStyleSheets` after the document's; a sheet `disabled` applies no
//     rule;
//   - style rules at the top level, nested in one another, and inside @media, @supports and @layer blocks, a block applying
//     while its condition holds (matchMedia, css-supports.js); the sheets an @import names; @font-face rules load the
//     fonts they name (below), @property ones give a custom property its initial value; every other at-rule (@keyframes,
//     @container, ...) is passed over;
//   - selectors as query.js parses them. One it does not support (`a:hover`, `p::before`, `h1 + p`) selects nothing --
//     the adapter's elements are never hovered and generate no content -- and the rest of its list still does;
//   - the cascade: !important over normal; then the style attribute over every rule; then what is in
//     no layer over a cascade layer's, and a later layer's over an earlier's; then specificity; then order.
//     body's `bgcolor` is a presentational hint, below every rule. `margin`, `padding` and `inset` are expanded into
//     their sides, `background` into the `background-color` it sets (transparent when it names no colour); `var()`
//     takes the custom property the element has or inherits; `inherit` is the parent's value; `initial` is no value,
//     and so are `unset`, `revert` and `revert-layer` but on an inherited property, where they are `inherit`.
// An element not in the document has its style attribute alone, as a browser gives it no style from a sheet.
//
// @font-face. Each rule in a sheet that applies -- in the document or adopted, not disabled, its media and every @media
// around it holding -- with a `font-family` and a `src` is a FontFace in `document.fonts`, its URLs resolved against the
// sheet's (a <link>'s file, else the document's base), and is loaded at once: a browser loads such a face when text
// first needs it, but the runtime has no layout to ask, and a canvas draws text in a family only once it is registered.
// So `document.fonts.status` is "loading" from the moment the rule applies, and `document.fonts.ready` waits for it. A
// rule that stops applying takes its face out of the set (the runtime keeps the font registered); like a browser's,
// such a face is CSS-connected, and `document.fonts.delete` and `clear` leave it alone.

import { attributeValue } from "./own-attributes.js";
import { openPopovers } from "./popover-state.js";
import { isVolatile, keyOfChain, keysOf, matchesPart, matchesSelectorChain, matchesSlotted } from "./query.js";
import { CSSStyleDeclaration, keyOf, nameOf, parseDeclarations } from "./css-style.js";
import { LONGHANDS_OF, SHORTHANDS_OF } from "./css-shorthands.js";
import { resolvedAddresses } from "./css-value.js";
import {
  CSSFontFaceRule, CSSImportRule, CSSKeyframesRule, CSSLayerBlockRule, CSSLayerStatementRule, CSSMediaRule, CSSNestedDeclarations, CSSPropertyRule,
  CSSStyleRule, CSSSupportsRule, StyleSheetList, adoptedSheets, onStyleSheetEdit,
  ownedSheet, splitTopLevel,
} from "./cssom.js";
import { animatedValues, withoutAnimations } from "./animated-values.js";
import { isColour } from "./css-colour.js";
import { supportsCondition } from "./css-supports.js";
import DOMException from "./dom-exception.js";
import { INHERITED } from "./computed-properties.js";
import { FontFace, sourceUrls } from "./font-face.js";
import { documentBaseURI } from "./origin.js";
import {
  anyShadow, containingShadow, flatParent, hostOf, parentThroughShadow, shadowOf, shadowRoots, slotOf,
} from "./shadow-tree.js";

// Moves whenever something a cascade depends on may have changed -- the tree, an attribute, a style sheet's text --
// and with it every cached cascade is stale. An element's own id and classes, which a page sets as properties, are
// part of each cascade's key instead (signatureOf).
let version = 0;

/// The version the cascade is at: it moves with the tree, an attribute or a style sheet's text.
export const cascadeVersion = () => version;

export function styleSheetsChanged() {
  version++;
  queueFontFaces();
}

/// An element's attribute `name` has changed. One that says nothing to the layout, `data-` or `aria-`, and that no selector of
/// the page's asks for, changes no style: a game that keeps its score in a `data-score` had its page laid out for each point.
export function attributeChanged(name) {
  if (/^(?:data-|aria-|title$|alt$|role$)/.test(name) && !attributesSelected().has(name)) return;
  styleSheetsChanged();
}
let selected = { version: -1, names: new Set() };
function attributesSelected() {
  if (selected.version !== version) {
    const names = new Set();
    for (const root of [null, ...shadowRoots()]) for (const sheet of appliedSheets(root)) for (const name of contentsOf(sheet).attributes) names.add(name);
    selected = { version, names };
  }
  return selected.names;
}

/// Changes when a sheet does, or another is there.
export const sheetsStamp = () => [null, ...shadowRoots()].flatMap((root) => appliedSheets(root).map((sheet) => `${sheetId(sheet)}:${sheet._edits}:${sheet.disabled}`)).join();
const sheetIds = new WeakMap();
let nextSheetId = 0;
const sheetId = (sheet) => { if (!sheetIds.has(sheet)) sheetIds.set(sheet, nextSheetId++); return sheetIds.get(sheet); };

onStyleSheetEdit(styleSheetsChanged);

// ---- parsing --------------------------------------------------------------------------------------------------------

const WIDE_KEYWORDS = new Set(["inherit", "initial", "unset", "revert", "revert-layer"]);

/// The colour a `background` shorthand's value sets: the colour in it, `transparent` when it names none, or the value as
/// it stands while it is one of the wide keywords or has a `var()` to be substituted first (resolve).
function backgroundColourIn(value) {
  if (WIDE_KEYWORDS.has(value.trim().toLowerCase()) || value.includes("var(")) return value.trim();
  // Its components, split at the spaces and the `/` (position / size) outside functions: `rgb(0 0 0 / 50%)` is one.
  const components = splitTopLevel(value, " ").flatMap((part) => splitTopLevel(part, "/"));
  return components.filter(isColour).pop() || "transparent";
}

// The logical properties of a box's sides (CSS Logical Properties 1), as the sides they are where a line of text is
// horizontal and runs from the left, which is all the layout has: `margin-inline: auto` centres a box as `margin: 0 auto` does.
const LOGICAL = /^(?:(?:margin|padding|inset|border)-(?:inline|block)(?:-start|-end)?(?:-(?:width|style|color))?|(?:(?:min|max)-)?(?:inline|block)-size)$/;
function physicalOf(name, value) {
  const size = /^((?:min|max)-)?(inline|block)-size$/.exec(name);
  if (size !== null) return [[(size[1] ?? "") + (size[2] === "inline" ? "width" : "height"), value]];
  const [, property, axis, end, part = ""] = /^(margin|padding|inset|border)-(inline|block)(-start|-end)?(-\w+)?$/.exec(name);
  const sides = axis === "inline" ? ["left", "right"] : ["top", "bottom"];
  const written = (side) => `${property === "inset" ? "" : `${property}-`}${side}${part}`;
  if (end !== undefined) return [[written(sides[end === "-start" ? 0 : 1]), value]];
  const [first, second = first] = property === "border" && part === "" ? [value] : splitTopLevel(value, " ");
  return first === undefined ? [] : [[written(sides[0]), first], [written(sides[1]), second]];
}

/// A block's declarations as the cascade keeps them, [{ key, value, important }], shorthands the layout reads expanded, each
/// before its longhands, and addresses resolved against `base`, where the block is a file's.
export function declarationsOf(text, base = null) {
  const out = [];
  for (const [name, written, priority] of parseDeclarations(text)) {
    // A custom property's is resolved where it is used, not here.
    const value = base === null || name.startsWith("--") ? written : resolvedAddresses(written, base);
    const important = priority === "important";
    const lower = name.toLowerCase();
    const push = (cssName, v) => out.push({ key: keyOf(cssName), value: v, important });
    if (name.startsWith("--")) {
      out.push({ key: name, value, important });
    } else if (lower === "margin" || lower === "padding" || lower === "inset") {
      const [top, right = top, bottom = top, left = right] = splitTopLevel(value, " ");
      if (top === undefined) continue;
      const side = (s) => (lower === "inset" ? s : `${lower}-${s}`);
      push(lower, value);
      push(side("top"), top);
      push(side("right"), right);
      push(side("bottom"), bottom);
      push(side("left"), left);
    } else if (LOGICAL.test(lower)) {
      for (const [physical, v] of physicalOf(lower, value)) push(physical, v);
      push(lower, value);
    } else if (lower === "background") {
      push(lower, value);
      push("background-color", backgroundColourIn(value));
    } else {
      push(lower, value);
    }
  }
  return out;
}

// ---- the document's style sheets ------------------------------------------------------------------------------------

const attributeOrProperty = (element, name) => {
  const value = typeof element.getAttribute === "function" ? attributeValue(element, name) : null;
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
  for (const child of element.childNodes || []) if (child && child.nodeType === 3) text += String(child.textContent ?? "");
  return text;
}

const owned = new WeakMap();   // owner element -> its CSSStyleSheet

/// A <style>'s or a style sheet <link>'s sheet, made from its text: the same sheet while the text is the same (so what
/// script inserted stays), a new one for new text. null for a <link> whose file has not been read, or could not be.
function sheetOf(owner) {
  const isStyle = owner.tagName === "STYLE";
  const text = isStyle ? styleText(owner) : owner._styleSheetText;
  if (typeof text !== "string") return null;
  let href = null;
  if (!isStyle) {
    try { href = new URL(String(owner._styleSheetHref), documentBaseURI()).href; } catch (_) { href = String(owner._styleSheetHref); }
  }
  let sheet = owned.get(owner);
  if (!sheet || sheet._source !== text || sheet._href !== href) {
    sheet = ownedSheet(owner, text, href);
    owned.set(owner, sheet);
  }
  return sheet;
}

/// An element's `sheet`: its CSSStyleSheet while it is in the document, else null.
export function sheetFor(owner) {
  const doc = globalThis.document;
  if (!doc || typeof doc.contains !== "function" || !(doc.contains(owner) || (containingShadow(owner) !== null && owner.isConnected))) return null;
  if (owner.tagName === "LINK" && !isStyleSheetLink(owner)) return null;
  return sheetOf(owner);
}

let sheetsAt = -1;
let sheets = [];

/// `document.styleSheets`: the document's sheets, disabled ones too, in document order.
export const styleSheetList = new StyleSheetList(() => documentSheets());

/// `document.adoptedStyleSheets`.
export const adopted = adoptedSheets(styleSheetsChanged);

/// The style sheets of the document, in document order: each <style> and style sheet <link> in it with a sheet.
function documentSheets() {
  if (sheetsAt === version) return sheets;
  const root = globalThis.document && globalThis.document.documentElement;
  sheets = root ? sheetsUnder(root) : [];
  sheetsAt = version;
  return sheets;
}

function sheetsUnder(root) {
  const sheets = [];
  const visit = (node, depth) => {
    const children = node.childNodes || [];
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
  visit(root, 0);
  return sheets;
}

const shadowSheets = new WeakMap();   // ShadowRoot -> { at, own }
const shadowAdopted = new WeakMap();

/// `shadowRoot.styleSheets`: the sheets of the <style>s and style sheet <link>s in the shadow tree.
export function sheetsOfShadow(root) {
  let known = shadowSheets.get(root);
  if (known === undefined || known.at !== version) shadowSheets.set(root, (known = { at: version, own: sheetsUnder(root) }));
  return known.own;
}

/// `shadowRoot.adoptedStyleSheets`.
export function adoptedOf(root) {
  let sheets = shadowAdopted.get(root);
  if (sheets === undefined) shadowAdopted.set(root, (sheets = adoptedSheets(styleSheetsChanged, "ShadowRoot")));
  return sheets;
}

/// Every sheet that may apply in a tree -- a shadow tree by its root, the document's by null -- in cascade order: its own,
/// then the adopted.
function appliedSheets(root = null) {
  return root === null ? [...documentSheets(), ...adopted.get()] : [...sheetsOfShadow(root), ...adoptedOf(root).get()];
}

/// The style sheets that may select `element`, by the tree each is of: its own tree's; within it, those of its own shadow
/// tree (`:host`) and of the shadow trees it is assigned a slot in (`::slotted()`); and around it, those of the tree its
/// host is in (`::part()`). An outer tree's declarations win over an inner's, and an inner's `!important` ones over an
/// outer's (CSS Scoping 3.3), whatever their specificity: `tier` is the tree's, from the inside.
function scopesOf(element) {
  const root = containingShadow(element);
  const scopes = [{ root, sheets: appliedSheets(root), tier: 1, selects: (chain) => matchesSelectorChain(element, chain, root) }];
  if (!anyShadow()) return scopes;
  const shadow = shadowOf(element);
  if (shadow !== null) scopes.push({ root: shadow, sheets: appliedSheets(shadow), tier: 0, selects: (chain) => matchesSelectorChain(element, chain, shadow) });
  for (let slot = slotOf(element); slot !== null; slot = slotOf(slot)) {
    const holder = slot;
    const inside = containingShadow(slot);
    scopes.push({ root: inside, sheets: appliedSheets(inside), tier: 0, selects: (chain) => matchesSlotted(element, holder, chain, inside) });
  }
  if (root !== null && attributeValue(element, "part") !== null) {
    const host = hostOf(root);
    const outside = containingShadow(host);
    scopes.push({ root: outside, sheets: appliedSheets(outside), tier: 2, selects: (chain) => matchesPart(element, host, chain, outside) });
  }
  return scopes;
}

const flattened = new WeakMap();   // sheet -> its contents (contentsOf)

// A style rule as the cascade weighs it. Its declarations are read when it first selects something: most of a framework's
// sheet never does.
class WeighedRule {
  #rule;
  #declarations = null;

  /// Whether it may say something of animations or transitions.
  get animates() { return /animation|transition/i.test(this.#rule._text); }

  #base;

  constructor(rule, selectors, media, layer, base) {
    this.#rule = rule;
    this.#base = base;
    this.selectors = selectors;
    this.media = media;
    this.layer = layer;
  }

  get declarations() { return (this.#declarations ??= declarationsOf(this.#rule.style.cssText, this.#base)); }
}

/// What a sheet holds for the cascade, in order, the sheets it imports and its groups gone into: its style `rules`,
/// [{ selectors, declarations, media: [condition], layer }], `layer` the names of the cascade layer it is in, from the
/// outermost, or null; the `layers` it names, [{ layer, media }]; the custom `properties` it registers; and its @font-face
/// rules, `faces`, and its `keyframes`, [{ rule, media }]. Kept until the sheet is edited.
function contentsOf(sheet) {
  const cached = flattened.get(sheet);
  if (cached && cached.edits === sheet._edits) return cached;
  const contents = { edits: sheet._edits, rules: [], layers: [], properties: [], faces: [], keyframes: [], byKey: new Map(), attributes: new Set(), volatile: false, animates: null };
  const { rules, layers, properties, faces, keyframes } = contents;
  // A layer without a name is one of its own.
  const within = (layer, name) => [...(layer ?? []), ...(name === "" ? [` ${nameless++}`] : name.split("."))];
  const walk = (list, media, layer, base) => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule || rule instanceof CSSNestedDeclarations) {
        for (const [, name] of (rule.selectorText ?? "").matchAll(/\[\s*([^\s\]=~|^$*]+)/g)) contents.attributes.add(name.toLowerCase());
        const selectors = rule._selectors;
        if (selectors.length > 0) rules.push(new WeighedRule(rule, selectors, media, layer, base));
        if (rule._rules) walk(rule._rules, media, layer, base);
      } else if (rule instanceof CSSMediaRule) {
        walk(rule._rules, [...media, rule.conditionText], layer, base);
      } else if (rule instanceof CSSSupportsRule) {
        if (supportsCondition(rule.conditionText)) walk(rule._rules, media, layer, base);
      } else if (rule instanceof CSSLayerStatementRule) {
        for (const name of rule.nameList) layers.push({ layer: within(layer, name), media });
      } else if (rule instanceof CSSLayerBlockRule) {
        const inner = within(layer, rule.name);
        layers.push({ layer: inner, media });
        walk(rule._rules, media, inner, base);
      } else if (rule instanceof CSSPropertyRule) {
        properties.push(rule);
      } else if (rule instanceof CSSFontFaceRule) {
        faces.push({ rule, media });
      } else if (rule instanceof CSSKeyframesRule) {
        keyframes.push({ rule, media });
      } else if (rule instanceof CSSImportRule && rule.styleSheet !== null) {
        const inner = rule.layerName === null ? layer : within(layer, rule.layerName);
        const conditions = [...media, rule.media.mediaText];
        if (rule.layerName !== null) layers.push({ layer: inner, media: conditions });
        walk(rule.styleSheet._rules, conditions, inner, rule.styleSheet.href);
      }
    }
  };
  walk(sheet._rules, [], null, sheet.href);
  rules.forEach(({ selectors }, at) => {
    for (const key of new Set(selectors.map(({ chain }) => keyOfChain(chain)))) {
      const under = contents.byKey.get(key);
      if (under === undefined) contents.byKey.set(key, [at]); else under.push(at);
    }
  });
  contents.volatile = rules.some(({ selectors }) => selectors.some(({ chain }) => isVolatile(chain)));
  flattened.set(sheet, contents);
  return contents;
}

/// The places among a sheet's rules of those that may select an element with `keys` (query.js keysOf).
function candidates({ byKey }, keys) {
  const found = new Set();
  for (const key of keys) {
    const under = byKey.get(key);
    if (under !== undefined) for (const at of under) found.add(at);
  }
  return found;
}
/// The keys (query.js keyOfChain) of the elements a sheet's rules may animate, or give a transition.
function animatedKeys(sheet) {
  const contents = contentsOf(sheet);
  return (contents.animates ??= new Set(contents.rules.filter((rule) => rule.animates).flatMap(({ selectors }) => selectors.map(({ chain }) => keyOfChain(chain)))));
}

/// The keys of every element the page's sheets may animate.
export function keysAnimated() {
  const keys = new Set();
  for (const root of [null, ...shadowRoots()]) for (const sheet of appliedSheets(root)) if (!sheet.disabled) for (const key of animatedKeys(sheet)) keys.add(key);
  return keys;
}

/// The @keyframes rule `name` names on an element: the last of its tree's sheets, else of the document's, or null.
export function keyframesNamed(element, name) {
  for (const { sheets } of scopesOf(element).reverse()) {
    let found = null;
    for (const sheet of sheets) {
      if (sheet.disabled || !mediaHolds(sheet.media.mediaText)) continue;
      for (const { rule, media } of contentsOf(sheet).keyframes) {
        if (rule.name === name && (found === null || !rule._prefixed || found._prefixed) && media.every(mediaHolds)) found = rule;
      }
    }
    if (found !== null) return found;
  }
  return null;
}

/// The cascade of an element's rules, the same object while it is the same.
export const cascadeOf = (element) => declaredFor(element);

let nameless = 0;

// The cascade layers of a tree's sheets, by the sheets' list: a layer's names, joined, to its place among them.
let layerOrders = { at: "", orders: new Map() };
const layerKey = (layer) => layer.join(".");
const UNLAYERED = Infinity;

/// The place of each cascade layer of a tree's `sheets` (CSS Cascade 5, 6.4.4): in the order they are first named, a layer
/// after the layers in it. What is in none comes after all.
function layerOrder(root, sheets) {
  const at = `${version}|${viewport()}`;
  if (layerOrders.at !== at) layerOrders = { at, orders: new Map() };
  let order = layerOrders.orders.get(root);
  if (order !== undefined) return order;
  const top = new Map();
  for (const sheet of sheets) {
    if (sheet.disabled || !mediaHolds(sheet.media.mediaText)) continue;
    for (const { layer, media } of contentsOf(sheet).layers) {
      if (!media.every(mediaHolds)) continue;
      let names = top;
      for (const name of layer) {
        if (!names.has(name)) names.set(name, new Map());
        names = names.get(name);
      }
    }
  }
  order = new Map();
  const number = (names, prefix) => {
    for (const [name, inner] of names) {
      const layer = [...prefix, name];
      number(inner, layer);
      order.set(layerKey(layer), order.size);
    }
  };
  number(top, []);
  layerOrders.orders.set(root, order);
  return order;
}

// The custom properties registered by script (`CSS.registerProperty`), and those the document's sheets register.
const registered = new Map();
let sheetProperties = { at: -1, properties: new Map() };

/// `CSS.registerProperty` (CSS Properties and Values 1.1).
export function registerProperty(definition) {
  const name = String(definition?.name ?? "");
  if (!name.startsWith("--")) throw new DOMException(`Failed to execute 'registerProperty' on 'CSS': Custom property names must start with '--'.`, "SyntaxError");
  if (typeof definition.inherits !== "boolean") throw new TypeError("Failed to execute 'registerProperty' on 'CSS': Failed to read the 'inherits' property from 'PropertyDefinition': Required member is undefined.");
  if (registered.has(name)) throw new DOMException(`Failed to execute 'registerProperty' on 'CSS': The name provided has already been registered.`, "InvalidModificationError");
  registered.set(name, { inherits: definition.inherits, initialValue: definition.initialValue === undefined ? null : String(definition.initialValue) });
  styleSheetsChanged();
}

function registrationOf(name) {
  if (registered.has(name)) return registered.get(name);
  if (sheetProperties.at !== version) {
    const properties = new Map();
    for (const sheet of appliedSheets()) if (!sheet.disabled) for (const rule of contentsOf(sheet).properties) properties.set(rule.name, rule);
    sheetProperties = { at: version, properties };
  }
  return sheetProperties.properties.get(name);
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
    if (anyShadow()) for (let slot = slotOf(node); slot !== null; slot = slotOf(slot)) signature += `(${signatureOf(slot)})`;
    node = parentThroughShadow(node);
  }
  return null;
}

const NOTHING = { normal: new Map(), important: new Map() };
const cascades = new WeakMap();   // element -> { key, normal, important }

// Whether a rule of the applied sheets selects by more than a kept cascade's key holds (query.js isVolatile): then no
// cascade is kept. Asked once a version.
let volatility = { version: -1, volatile: false };
export function cascadesAreVolatile() {
  if (volatility.version !== version) {
    const volatile = [null, ...shadowRoots()].some((root) => appliedSheets(root).some((sheet) => contentsOf(sheet).volatile));
    volatility = { version, volatile };
  }
  return volatility.volatile;
}

/// What the style sheets (and presentational hints) declare for an element: its normal and its !important values,
/// each the winner of the cascade among them.
function declaredFor(element) {
  if (!element || typeof element !== "object") return NOTHING;
  // Within a pass that reads and does not change the document (withCascadePass), an element's cascade is found once.
  return pass !== null ? passCached("cascade", element, declaredAnew) : declaredAnew(element);
}

// What the pass under way has found, by kind and then by object, or null outside one.
let pass = null;

/// Runs `read` -- which reads the document's styles and changes nothing (a layout) -- finding what it asks of each
/// element once: a layout asks for some fifty properties of every element on its way, and each asked anew walked the
/// element's ancestors for the key of its kept cascade, read its style a property at a time and found its font from the
/// root down.
export function withCascadePass(read) {
  if (pass !== null) return read();
  pass = new Map();
  try {
    return read();
  } finally {
    pass = null;
  }
}

/// Runs `read` with the styles as they are without any animation, in a pass of its own.
export function withBaseStyles(read) {
  const outer = pass;
  pass = new Map();
  try { return withoutAnimations(read); } finally { pass = outer; }
}

/// `compute(object)`, found once in the pass under way (withCascadePass) for each `kind` of question and object; every
/// time outside one.
export function passCached(kind, object, compute) {
  if (pass === null) return compute(object);
  let table = pass.get(kind);
  if (table === undefined) pass.set(kind, (table = new Map()));
  let value = table.get(object);
  if (value === undefined && !table.has(object)) {
    value = compute(object);
    table.set(object, value);
  }
  return value;
}

// An adapter style's own declarations: its set properties are its own, an unset one is the prototype's "".
function ownDeclarations(style) {
  const own = new Map();
  for (const key of Object.keys(style)) own.set(key, style[key]);
  return own;
}

// A property of an element's style, as the style answers it; in a pass, an adapter style read once.
function styleValue(style, key) {
  if (pass === null || !(style instanceof CSSStyleDeclaration)) return style[key];
  return passCached("style", style, ownDeclarations).get(key);
}

function sameValues(a, b) {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) if (b.get(key) !== value) return false;
  return true;
}

function declaredAnew(element) {
  const signature = signatureOf(element);
  if (signature === null) return NOTHING;
  const key = `${version}|${viewport()}|${signature}`;
  const cached = cascades.get(element);
  if (cached && cached.key === key && !cascadesAreVolatile()) return cached;
  const matched = [];
  const keys = keysOf(element);
  let before = 0;   // the rules of the sheets before
  for (const { sheets, tier, selects, root } of scopesOf(element)) {
    const layers = layerOrder(root, sheets);
    for (const sheet of sheets) {
      const contents = contentsOf(sheet);
      const from = before;
      before += contents.rules.length;
      if (sheet.disabled || !mediaHolds(sheet.media.mediaText)) continue;
      for (const at of candidates(contents, keys)) {
        const rule = contents.rules[at];
        if (!rule.media.every(mediaHolds)) continue;
        let best = -1;
        for (const { chain, specificity } of rule.selectors) {
          if (specificity > best && selects(chain)) best = specificity;
        }
        if (best >= 0) {
          const layer = rule.layer === null ? UNLAYERED : layers.get(layerKey(rule.layer)) ?? UNLAYERED;
          matched.push({ tier, layer, specificity: best, order: from + at, declarations: rule.declarations });
        }
      }
    }
  }
  const outranks = (a, b) => a.tier - b.tier || (a.layer === b.layer ? 0 : a.layer < b.layer ? -1 : 1);
  matched.sort((a, b) => outranks(a, b) || a.specificity - b.specificity || a.order - b.order);
  const normal = new Map();
  const important = new Map();
  // body's bgcolor: a presentational hint, which every author rule overrides.
  if (element.tagName === "BODY" && typeof element.getAttribute === "function") {
    const bgcolor = attributeValue(element, "bgcolor");
    if (bgcolor) normal.set("backgroundColor", bgcolor);
  }
  // Of `!important` declarations, an inner tree's win, and an earlier layer's.
  const from = new Map();   // property -> the match its !important value is of
  for (const match of matched) {
    for (const { key: property, value, important: isImportant } of match.declarations) {
      // A shorthand sets each of its longhands: what was said of one before is said no more.
      const longhands = LONGHANDS_OF.get(property);
      if (!isImportant) {
        if (longhands !== undefined) for (const longhand of longhands) normal.delete(longhand);
        normal.set(property, value);
      } else if (!from.has(property) || outranks(from.get(property), match) >= 0) {
        for (const longhand of longhands ?? []) if (from.has(longhand) && outranks(from.get(longhand), match) >= 0) { important.delete(longhand); from.delete(longhand); }
        important.set(property, value);
        from.set(property, match);
      }
    }
  }
  // The same cascade is the same object: what follows from it stands (css-animations.js).
  if (cached && sameValues(cached.normal, normal) && sameValues(cached.important, important)) { cached.key = key; return cached; }
  const entry = { key, normal, important };
  cascades.set(element, entry);
  return entry;
}

/// The cascade's winner for one property, before `var()` and the wide keywords: "" when nothing declares it.
// The side of `margin`, `padding` or `inset` a longhand is, in the shorthand's order (top, right, bottom, left).
const SIDE_OF = {
  marginTop: ["margin", 0], marginRight: ["margin", 1], marginBottom: ["margin", 2], marginLeft: ["margin", 3],
  paddingTop: ["padding", 0], paddingRight: ["padding", 1], paddingBottom: ["padding", 2], paddingLeft: ["padding", 3],
  top: ["inset", 0], right: ["inset", 1], bottom: ["inset", 2], left: ["inset", 3],
};

/// An element's own value for `key` from its style attribute: the longhand, else its part of the shorthand the style
/// was given -- `element.style.margin = "0"` sets every side's margin, as a style sheet's `margin: 0` does, and
/// `element.style.background = "#000"` the background's colour.
// The name its priority is asked by is the longhand's, or the shorthand's when the value is the shorthand's part.
function ownValue(style, key) {
  const own = styleValue(style, key);
  if ((typeof own === "string" && own !== "") || typeof own === "number") return { value: own, name: null };
  if (key === "backgroundColor") {
    const background = styleValue(style, "background");
    if (typeof background !== "string" || background.trim() === "") return { value: own, name: null };
    return { value: backgroundColourIn(background), name: "background" };
  }
  if (!(key in SIDE_OF)) return { value: own, name: null };
  const [shorthand, index] = SIDE_OF[key];
  const whole = styleValue(style, shorthand);
  if (typeof whole !== "string" || whole.trim() === "") return { value: own, name: null };
  const [top, right = top, bottom = top, left = right] = splitTopLevel(whole, " ");
  return { value: [top, right, bottom, left][index], name: shorthand };
}

// The user agent's style sheet, under every author declaration (HTML 15.3.1, 15.5.16): `[hidden]`, a <dialog> that is not
// open and a popover that is not shown are `display: none`.
function hiddenByAgent(element) {
  if (attributeValue(element, "hidden") !== null) return true;
  if (element.localName === "dialog" && attributeValue(element, "open") === null) return true;
  return attributeValue(element, "popover") !== null && !openPopovers.has(element) && !(element.localName === "dialog" && attributeValue(element, "open") !== null);
}

function specified(element, key) {
  const style = element && element.style;
  const { value: own, name } = style ? ownValue(style, key) : { value: undefined, name: null };
  const hasOwn = (typeof own === "string" && own !== "") || typeof own === "number";
  // The shorthand its style gives in place of the longhand, whose reader looks for it there: no style sheet's is under it.
  const shorthand = hasOwn || !style ? undefined : SHORTHANDS_OF.get(key)?.find((name) => { const v = styleValue(style, name); return typeof v === "string" && v !== ""; });
  if (shorthand !== undefined && style.getPropertyPriority?.(nameOf(shorthand)) === "important") return "";
  // A transition's values are over everything, an animation's over all that is not `!important` (CSS Cascade 5, 6.1).
  const animated = animatedValues(element)?.get(key);
  if (animated !== undefined && animated.transition) return animated.text;
  if (hasOwn && typeof style.getPropertyPriority === "function" && style.getPropertyPriority(name ?? nameOf(key)) === "important") return own;
  const declared = declaredFor(element);
  if (declared.important.has(key)) return declared.important.get(key);
  if (animated !== undefined) return animated.text;
  if (hasOwn) return own;
  if (shorthand !== undefined) return "";
  if (declared.normal.has(key)) return declared.normal.get(key);
  if (key === "display" && element && typeof element.getAttribute === "function" && hiddenByAgent(element)) return "none";
  return "";
}

/// A custom property's value for an element: its own, else its parent's -- custom properties inherit, unless one is
/// registered not to (`@property`) -- else the initial value it is registered with.
function customProperty(element, name, depth) {
  const registration = registrationOf(name);
  for (let node = element; node && depth < 64; node = flatParent(node), depth++) {
    const value = specified(node, name);
    if (value !== "") {
      const resolved = resolve(node, name, value, depth + 1);
      if (resolved !== "" || !registration) return resolved;
      break;
    }
    if (registration && !registration.inherits) break;
  }
  return registration?.initialValue ?? "";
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
    const parent = flatParent(element);
    if (!parent) return "";
    // The parent's own, or what it inherits in turn.
    const above = specified(parent, key);
    return resolve(parent, key, above === "" && INHERITED.has(key) ? "inherit" : above, depth + 1);
  }
  if (WIDE_KEYWORDS.has(keyword)) return "";
  if (!value.includes("var(")) return value;
  const substituted = substitute(element, value, depth);
  // What the custom properties made may be a `background` shorthand's whole value: its colour, unless it is one value.
  return key === "backgroundColor" && splitTopLevel(substituted, " ").length > 1 ? backgroundColourIn(substituted) : substituted;
}

/// The cascaded value of a property (camel-cased, as `element.style` keeps it) for an element: its style attribute and the
/// document's style sheets, weighed as CSS weighs them. "" when nothing gives it one.
export function cascadedValue(element, key) {
  if (!element || typeof element !== "object") return "";
  // A layout asks some forty properties of every element, which gives a few of them: within its pass, the rest are known
  // to be given nothing at one look.
  if (pass !== null) {
    const given = passCached("given", element, givenKeys);
    if (given !== null && !given.has(key)) return "";
  }
  return resolve(element, key, specified(element, key), 0);
}

// The properties `specified` can find a value of for an element -- its style's and its rules', a shorthand's parts among
// them -- or null for an element whose style is not the adapter's.
function givenKeys(element) {
  const style = element.style;
  if (!(style instanceof CSSStyleDeclaration)) return null;
  const declared = declaredFor(element);
  const own = passCached("style", style, ownDeclarations);
  const keys = new Set([...declared.normal.keys(), ...declared.important.keys(), ...own.keys()]);
  for (const key in SIDE_OF) if (own.has(SIDE_OF[key][0])) keys.add(key);
  if (own.has("background")) keys.add("backgroundColor");
  for (const key of animatedValues(element)?.keys() ?? []) keys.add(key);
  if (typeof element.getAttribute === "function" && hiddenByAgent(element)) keys.add("display");
  return keys;
}

/// What is said of a property on an element: its value, or `inherit` or `initial` where that is what it is given or comes to
/// -- `unset`, or a `var()` of nothing, is the one its property `inherits` by -- and "" where nothing is said.
export function declaredValue(element, key, inherits) {
  const value = specified(element, key);
  if (value === "" || value === undefined || value === null) return "";
  const otherwise = inherits ? "inherit" : "initial";
  const keyword = String(value).trim().toLowerCase();
  if (keyword === "inherit" || keyword === "initial") return keyword;
  if (WIDE_KEYWORDS.has(keyword)) return otherwise;
  const resolved = resolve(element, key, String(value), 0);
  return resolved === "" ? otherwise : resolved;
}

/// `text`, said of a property in a keyframe, as `declaredValue` answers what an element's rules say.
export function valueSaid(element, key, text, inherits) {
  const otherwise = inherits ? "inherit" : "initial";
  const keyword = text.trim().toLowerCase();
  if (keyword === "inherit" || keyword === "initial") return keyword;
  if (WIDE_KEYWORDS.has(keyword)) return otherwise;
  const resolved = resolve(element, key, text, 0);
  return resolved === "" ? otherwise : resolved;
}

/// A custom property's computed value on an element, "" where it has none.
export const customPropertyOf = (element, name) => String(customProperty(element, name, 0)).trim();

/// The custom properties an element has, its own and its ancestors'.
export function customPropertiesOf(element) {
  const names = new Set();
  for (let node = element; node; node = flatParent(node)) {
    if (node.nodeType !== undefined && node.nodeType !== 1) continue;
    const declared = declaredFor(node);
    for (const key of [...declared.normal.keys(), ...declared.important.keys(), ...Object.keys(node.style ?? {})]) if (key.startsWith("--")) names.add(key);
  }
  return [...names].filter((name) => customPropertyOf(element, name) !== "").sort();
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
  // The user agent's `[hidden]` rule (specified) gives a value to a property no author declared.
  if (typeof element.getAttribute === "function" && hiddenByAgent(element)) keys.add("display");
  for (const key of keys) {
    const value = cascadedValue(element, key);
    if (value !== "") out[key] = value;
  }
  return out;
}

// ---- @font-face -----------------------------------------------------------------------------------------------------

const cssFaces = new Map();   // CSSFontFaceRule -> { key, face }
let fontFacesQueued = false;

// The fonts are looked at once for all the changes one task makes. A sheet is parsed when something first asks for it
// (sheetOf): a page that declares its font in a <style> and never reads that sheet -- OpenFL's Pirate Pig, most pages --
// has no rule parsed until this asks, so whether one was parsed yet says nothing about whether a sheet holds one.
function queueFontFaces() {
  if (fontFacesQueued) return;
  fontFacesQueued = true;
  queueMicrotask(() => {
    fontFacesQueued = false;
    fontFacesNow();
  });
}

const DESCRIPTORS = {
  style: "font-style", weight: "font-weight", stretch: "font-stretch", unicodeRange: "unicode-range",
  variant: "font-variant", featureSettings: "font-feature-settings", variationSettings: "font-variation-settings",
  display: "font-display", ascentOverride: "ascent-override", descentOverride: "descent-override",
  lineGapOverride: "line-gap-override",
};

/// A rule's FontFace: its family, its `src` with each URL resolved against `base`, its descriptors. null without a
/// family or a source, as such a rule makes no face.
function faceOf(rule, base) {
  const family = rule.style.getPropertyValue("font-family");
  const src = rule.style.getPropertyValue("src");
  const urls = family && src ? sourceUrls(src) : null;
  if (!urls) return null;
  const resolved = urls.map((url) => {
    if (/^(?:data|blob):/i.test(url)) return url;
    try { return new URL(url, base).href; } catch (_) { return url; }
  });
  const descriptors = {};
  for (const [key, name] of Object.entries(DESCRIPTORS)) {
    const value = rule.style.getPropertyValue(name);
    if (value !== "") descriptors[key] = value;
  }
  const source = resolved.length ? resolved.map((url) => `url(${JSON.stringify(url)})`).join(", ") : src;
  return new FontFace(family, source, descriptors);
}

/// Bring document.fonts in line with the @font-face rules that apply now.
export function fontFacesNow() {
  const fonts = globalThis.document && globalThis.document.fonts;
  if (!fonts || typeof fonts._addConnected !== "function") return;
  const live = new Map();   // rule -> base URL
  for (const sheet of appliedSheets()) {
    if (sheet.disabled || !mediaHolds(sheet.media.mediaText)) continue;
    for (const { rule, media } of contentsOf(sheet).faces) {
      if (media.every(mediaHolds)) live.set(rule, rule.parentStyleSheet?.href || documentBaseURI());
    }
  }
  const keyOfRule = (rule) => `${live.get(rule)}|${rule.style.cssText}`;
  for (const [rule, entry] of cssFaces) {
    if (live.has(rule) && entry.key === keyOfRule(rule)) continue;
    if (entry.face) fonts._removeConnected(entry.face);
    cssFaces.delete(rule);
  }
  for (const rule of live.keys()) {
    if (cssFaces.has(rule)) continue;
    const face = faceOf(rule, live.get(rule));
    cssFaces.set(rule, { key: keyOfRule(rule), face });
    if (!face) continue;
    fonts._addConnected(face);
    face._fetch().catch(() => { /* status "error" and loadingerror say it */ });
  }
}
