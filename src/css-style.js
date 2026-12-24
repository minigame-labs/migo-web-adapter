// `element.style`: a CSSStyleDeclaration, as a browser's inline style is.
//
// It was a plain object: properties set by name (`style.width = "100%"`, which three.js, Pixi and Phaser do) worked, and
// every method a style has threw. lil-gui -- three.js's examples build their debug panels with it -- sets a custom
// property through `style.setProperty("--width", ...)` while it constructs, so in games_fps the panel's constructor threw
// inside the level loader's callback. Properties that are set are own, enumerable, camel-cased strings (what getComputedStyle
// and the display compositor read with Object.keys); the methods and the computed members are on the prototype.
//
//   setProperty(name, value, priority)  name in CSS form (`background-color`, `--custom`); an empty value removes it
//   getPropertyValue(name) / removeProperty(name) / getPropertyPriority(name)
//   cssText (read: the declarations; write: replaces them), length, item(i), [Symbol.iterator]
//
// A style says what was set on it; the cascade of the page's style sheets over it is style-sheets.js's.
//
// An element's `style` attribute is its declaration (CSSOM 6.7.1): setting the attribute sets the declarations, a change
// through the declaration is the attribute's value when it is next read, and removing the attribute empties it.
// styleAttribute / setStyleAttribute / removeStyleAttribute are that, for element.js and canvas.js.

import { styleChanges } from "./animated-values.js";
import { PROPERTY_ALIASES, WEBKIT_PROPERTIES } from "./css-aliases.js";
import { CSS_PROPERTIES } from "./css-properties.js";
import { LONGHANDS_OF } from "./css-shorthands.js";
import { canonicalValue } from "./css-value.js";

const priorities = new WeakMap();

// The declarations a change was made through (a property set, setProperty, removeProperty, cssText): an element whose
// style has been changed has a style attribute from then on, empty if the change emptied it.
const changed = new WeakSet();
// An element's style attribute as setAttribute last set it: [the text, the declarations' serialization just after].
const attributeTexts = new WeakMap();

const camel = (name) => name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const kebab = (name) => name.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()).replace(/^webkit-/, "-webkit-");

/// The own property a CSS name is kept under: a custom property as written, any other camel-cased (`float` is `cssFloat`),
/// and another name of a property -- `-webkit-transform`, `word-wrap` -- under that property.
export function keyOf(name) {
  const text = String(name).trim();
  if (text.startsWith("--")) return text;
  const lower = text.toLowerCase();
  if (lower === "float") return "cssFloat";
  const key = camel(lower.startsWith("-webkit-") ? lower.slice(1) : lower);
  return PROPERTY_ALIASES.get(key) ?? key;
}

/// The CSS name of an own property.
// The names asked for are the properties CSS has, the cascade asking for each on every element a layout reads; kept, up to
// a bound a page naming properties of its own cannot pass.
const names = new Map();
export function nameOf(key) {
  if (key.startsWith("--")) return key;
  let name = names.get(key);
  if (name === undefined) {
    name = key === "cssFloat" ? "float" : kebab(key);
    if (names.size < 4096) names.set(key, name);
  }
  return name;
}

function declared(style) {
  return Object.keys(style).filter((key) => typeof style[key] === "string" && style[key] !== "");
}

/// `a: b; c: d !important` -> [[name, value, priority]]; semicolons inside parentheses or quotes are not separators.
export function parseDeclarations(text) {
  const out = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  const source = String(text);
  const push = (end) => {
    const part = source.slice(start, end);
    const colon = part.indexOf(":");
    if (colon > 0) {
      let value = part.slice(colon + 1).trim();
      let priority = "";
      const important = /\s*!\s*important\s*$/i.exec(value);
      if (important) { value = value.slice(0, important.index).trim(); priority = "important"; }
      out.push([part.slice(0, colon).trim(), value, priority]);
    }
  };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = ""; continue; }
    if (c === "\"" || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === ";" && depth === 0) { push(i); start = i + 1; }
  }
  push(source.length);
  return out;
}

// Moves when a declaration's priority may have changed (setProperty, removeProperty, cssText): what a style's own
// properties, compared as they stand, do not show. The layout's kept boxes are stale then (layout.js).
let priorityGeneration = 0;
export const stylePriorityGeneration = () => priorityGeneration;

// The property's descriptor on every style that has it set, by key.
const descriptors = new Map();
// What a declaration does to its private values, for the accessors and functions outside the class.
let valueOf, declare, undeclare;
export let withDeclarations;

function declaredProperty(key) {
  let descriptor = descriptors.get(key);
  if (descriptor === undefined) {
    descriptor = {
      get() { return valueOf(this, key); },
      set(value) { declare(this, key, value); },
      enumerable: true,
      configurable: true,
    };
    descriptors.set(key, descriptor);
  }
  return descriptor;
}

// An image only another browser draws: pages write one line for each, and a browser takes the last it knows.
const OTHER_BROWSERS = /(?:^|[\s,(])-(?:moz|ms|o)-[\w-]+\(/i;

export class CSSStyleDeclaration {
  // The values of the properties that are set, by key. Each is an own accessor of the style, one descriptor for all
  // styles, so that every write -- `style.opacity = .5` in a page's loop -- is one of CSS text: a number is its digits,
  // null removes the declaration, and what is read back is what a browser writes (css-value.js). Kept as a plain
  // property, the second write on was the page's own value: a number, which `cssText` left out and a parser threw on.
  #values = new Map();
  // Told of each change, for a style that is a rule's (cssom.js).
  #onChange;

  constructor(onChange = null) {
    this.#onChange = onChange;
  }

  static {
    valueOf = (style, key) => style.#values.get(key) ?? "";
    undeclare = (style, key) => {
      if (key in style) styleChanges(style, key, style.#values.get(key) ?? style[key]);
      style.#values.delete(key);
      delete style[key];
      forgetLonghands(style, key);
      style.#onChange?.();
    };
    // A shorthand set or removed takes with it what was said of its longhands.
    const forgetLonghands = (style, key) => {
      for (const longhand of LONGHANDS_OF.get(key) ?? []) {
        if (!style.#values.has(longhand)) continue;
        undeclare(style, longhand);
        priorities.get(style)?.delete(longhand);
      }
    };
    // `style[key] = value`, of a property CSS has.
    declare = (style, key, value) => {
      // Not a value of any property's: the declaration stands.
      if (value === undefined || (OTHER_BROWSERS.test(value) && /^background(?:Image)?$/.test(key))) return;
      const text = value === null ? "" : canonicalValue(key, String(value));
      changed.add(style);
      if (priorities.get(style)?.delete(key)) priorityGeneration++;
      if (text === "") { undeclare(style, key); return; }
      forgetLonghands(style, key);
      const old = style.#values.get(key);
      if (old !== text) styleChanges(style, key, old ?? "");
      if (old === undefined) Object.defineProperty(style, key, declaredProperty(key));
      style.#values.set(key, text);
      style.#onChange?.();
    };
    // Runs `read` with the declarations `olds` as they were: key -> value, "" for one that was not there.
    withDeclarations = (style, olds, read) => {
      const put = (values) => {
        for (const [key, text] of values) {
          if (text === "") { style.#values.delete(key); delete style[key]; continue; }
          if (!(key in CSSStyleDeclaration.prototype)) { style[key] = text; continue; } // as setProperty keeps one
          if (!style.#values.has(key)) Object.defineProperty(style, key, declaredProperty(key));
          style.#values.set(key, text);
        }
      };
      const current = [...olds.keys()].map((key) => [key, style.#values.get(key) ?? style[key] ?? ""]);
      put(olds);
      try { return read(); } finally { put(current); }
    };
  }

  setProperty(name, value, priority = "") {
    priorityGeneration++;
    const key = keyOf(name);
    const text = value === null || value === undefined ? "" : String(value);
    if (text.trim() === "") { this.removeProperty(name); return; }
    if (!(key in CSSStyleDeclaration.prototype)) styleChanges(this, key, this[key] ?? "");
    this[key] = text;
    changed.add(this);
    // One no browser has, a custom property most often, is kept as the page wrote it.
    if (!(key in CSSStyleDeclaration.prototype)) this.#onChange?.();
    const map = priorities.get(this);
    if (String(priority).toLowerCase() === "important") {
      (map || priorities.set(this, new Map()).get(this)).set(key, "important");
    } else if (map) {
      map.delete(key);
    }
  }

  getPropertyValue(name) {
    const value = this[keyOf(name)];
    return typeof value === "string" ? value : value == null ? "" : String(value);
  }

  getPropertyPriority(name) {
    const map = priorities.get(this);
    return (map && map.get(keyOf(name))) || "";
  }

  removeProperty(name) {
    priorityGeneration++;
    const key = keyOf(name);
    const previous = this.getPropertyValue(name);
    if (previous !== "") changed.add(this);
    undeclare(this, key);
    const map = priorities.get(this);
    if (map) map.delete(key);
    return previous;
  }

  get cssText() {
    return declared(this)
      .map((key) => `${nameOf(key)}: ${this[key]}${this.getPropertyPriority(nameOf(key)) ? " !important" : ""};`)
      .join(" ");
  }

  set cssText(text) {
    priorityGeneration++;
    changed.add(this);
    for (const key of Object.keys(this)) undeclare(this, key);
    priorities.delete(this);
    for (const [name, value, priority] of parseDeclarations(text)) {
      if (priority === "" && this.getPropertyPriority(name) !== "") continue; // an `!important` one stands
      this.setProperty(name, value, priority);
    }
  }

  get length() { return declared(this).length; }

  item(index) {
    const key = declared(this)[index];
    return key === undefined ? "" : nameOf(key);
  }

  *[Symbol.iterator]() {
    for (const key of declared(this)) yield nameOf(key);
  }

  get [Symbol.toStringTag]() { return "CSSStyleDeclaration"; }
}

// Every property a browser's style has is there before it is set, reading "" (CSSOM: CSSStyleProperties' attributes),
// and a library tells what the browser supports by asking for it: GSAP's CSS plugin looks for `"transform" in style`,
// found neither it nor a prefixed name, went on with the name it got back -- null -- and every tween of an element's
// transform threw (Kuzushi's interface). jQuery's vendor-prefix lookup and Modernizr ask the same way. Set, a property
// is an own, enumerable one of the style: what cssText, Object.keys and the cascade read. Its CSS name
// (`background-color`, `float`) reads and writes the same declaration, as in a browser.
const attribute = (name, get, set) => {
  if (Object.prototype.hasOwnProperty.call(CSSStyleDeclaration.prototype, name)) return;
  Object.defineProperty(CSSStyleDeclaration.prototype, name, { get, set, configurable: true });
};
// The property's other names read and write its declaration.
const otherNames = (key, others) => {
  for (const name of others) if (name !== key) attribute(name, function () { return valueOf(this, key); }, function (value) { this[key] = value; });
};
const capital = (key) => `W${key.slice(1)}`;
for (const listed of [...CSS_PROPERTIES, ...WEBKIT_PROPERTIES]) {
  const key = keyOf(nameOf(listed));
  attribute(key, () => "", function (value) { declare(this, key, value); });
  otherNames(key, key.startsWith("webkit") ? [nameOf(key), capital(key)] : [nameOf(key)]);
}
// A vendor-prefixed name was a declaration of its own, which no layout read: enchant.js scales its stage with
// `style[prefix + "Transform"]`, and its games stood at 320 pixels in the corner of the screen.
for (const [name, key] of PROPERTY_ALIASES) {
  otherNames(key, name.startsWith("webkit") ? [name, capital(name), `-${kebab(name).replace(/^-/, "")}`] : [name, kebab(name)]);
}

/// The value of `element`'s style attribute, null when it has none. The text setAttribute gave it while its declarations
/// are still the ones that text made (Chromium keeps `color:red` as written), else their serialization -- `color: red;`
/// once `style.color` was set, and "" once a change emptied them: as Chromium, which writes the attribute back from the
/// declarations when it is read. The serialization tells whether the text still stands.
export function styleAttribute(element) {
  const style = element.style;
  const css = style instanceof CSSStyleDeclaration ? style.cssText : "";
  const set = attributeTexts.get(element);
  if (set) return set[1] === css ? set[0] : css;
  return css !== "" || (style instanceof CSSStyleDeclaration && changed.has(style)) ? css : null;
}

/// setAttribute("style", text): the declarations `text` parses to, and the text kept as the attribute's value.
export function setStyleAttribute(element, text) {
  const style = element.style;
  if (!(style instanceof CSSStyleDeclaration)) return;
  style.cssText = text;
  attributeTexts.set(element, [String(text), style.cssText]);
}

/// removeAttribute("style"): no declarations and no attribute, until the style is changed again.
export function removeStyleAttribute(element) {
  attributeTexts.delete(element);
  const style = element.style;
  if (!(style instanceof CSSStyleDeclaration)) return;
  style.cssText = "";
  changed.delete(style);
}

/// A CSSStyleDeclaration holding what `existing` (a plain style object, or nothing) holds.
export function styleDeclaration(existing) {
  if (existing instanceof CSSStyleDeclaration) return existing;
  const style = new CSSStyleDeclaration();
  if (existing && typeof existing === "object") {
    for (const key of Object.keys(existing)) style[key] = existing[key];
  }
  return style;
}
