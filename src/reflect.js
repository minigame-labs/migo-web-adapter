// The content attributes of HTMLElement that are properties too (HTML 3.2.6, 3.2.7, 6): `title`, `lang`, `dir`, `hidden`,
// `draggable`, `spellcheck`, `translate`, `inert`, `accessKey`, `autocapitalize`, `autofocus`, `nonce`, `inputMode`,
// `enterKeyHint`, `contentEditable`, `isContentEditable` and `popover`. An element had none of them as a property -- a `title` a script
// set was a bare expando that a style sheet's `[title]` and `getAttribute("title")` never saw, and one it read from markup was
// `undefined` -- so a tooltip, a `hidden` toggle, or `el.dir = "rtl"` did nothing a page could observe.
//
// Each reads and writes the attribute: a string one as it is, a boolean one by its presence, an enumerated one as the keyword
// the attribute names, or its default. They are accessors on the prototype and listed with `reflects` (interface-registry.js), which tells
// setAttribute (element.js) that the property is the attribute's own and not a copy of it.

import { attributeValue, removeAttributeValue, setAttributeValue } from "./own-attributes.js";
import { reflects } from "./interface-registry.js";
import { popoverKind } from "./popover-state.js";

const string = (name) => ({
  get() { const value = attributeValue(this, name); return value === null ? "" : value; },
  set(value) { setAttributeValue(this, name, value); },
});

const boolean = (name) => ({
  get() { return attributeValue(this, name) !== null; },
  set(value) { if (value) setAttributeValue(this, name, ""); else removeAttributeValue(this, name); },
});

// An enumerated attribute whose getter answers its keyword, lower-cased, when the attribute names one, and else `missing`.
const enumerated = (name, keywords, missing = "") => ({
  get() {
    const value = attributeValue(this, name);
    const keyword = value === null ? null : value.toLowerCase();
    return keyword !== null && keywords.includes(keyword) ? keyword : missing;
  },
  set(value) { setAttributeValue(this, name, value); },
});

// `draggable` is the keyword true or false; with neither it is true for an <img> and for an <a> with an `href`.
const draggable = {
  get() {
    const value = (attributeValue(this, "draggable") || "").toLowerCase();
    if (value === "true") return true;
    if (value === "false") return false;
    return this.tagName === "IMG" || (this.tagName === "A" && attributeValue(this, "href") !== null);
  },
  set(value) { setAttributeValue(this, "draggable", value ? "true" : "false"); },
};

// `spellcheck` is true unless the attribute says false (the default follows the parent, which the adapter takes as true).
const spellcheck = {
  get() { return (attributeValue(this, "spellcheck") || "").toLowerCase() !== "false"; },
  set(value) { setAttributeValue(this, "spellcheck", value ? "true" : "false"); },
};

const translate = {
  get() { return (attributeValue(this, "translate") || "").toLowerCase() !== "no"; },
  set(value) { setAttributeValue(this, "translate", value ? "yes" : "no"); },
};

const EDITING = ["true", "false", "plaintext-only"];
const contentEditable = {
  get() {
    const value = attributeValue(this, "contenteditable");
    if (value === null) return "inherit";
    const keyword = value.toLowerCase();
    if (keyword === "" || keyword === "true") return "true";
    return EDITING.includes(keyword) ? keyword : "inherit";
  },
  set(value) {
    const keyword = String(value).toLowerCase();
    if (keyword === "inherit") { removeAttributeValue(this, "contenteditable"); return; }
    if (!EDITING.includes(keyword)) throw new SyntaxError(`Failed to set the 'contentEditable' property on 'HTMLElement': The value provided ('${value}') is not one of 'true', 'false', 'plaintext-only', or 'inherit'.`);
    setAttributeValue(this, "contenteditable", keyword);
  },
};

// Whether the element is editable: it says so, or the nearest ancestor that says anything does.
const isContentEditable = {
  get() {
    for (let node = this; node && node.nodeType === 1; node = node.parentNode) {
      const state = node.contentEditable;
      if (state === "true" || state === "plaintext-only") return true;
      if (state === "false") return false;
    }
    return false;
  },
};

const reflected = {
  title: string("title"),
  slot: string("slot"),
  lang: string("lang"),
  dir: enumerated("dir", ["ltr", "rtl", "auto"]),
  hidden: boolean("hidden"),
  inert: boolean("inert"),
  autofocus: boolean("autofocus"),
  accessKey: string("accesskey"),
  autocapitalize: enumerated("autocapitalize", ["none", "off", "on", "sentences", "words", "characters"]),
  nonce: string("nonce"),
  inputMode: enumerated("inputmode", ["none", "text", "tel", "url", "email", "numeric", "decimal", "search"]),
  enterKeyHint: enumerated("enterkeyhint", ["enter", "done", "go", "next", "previous", "search", "send"]),
  draggable,
  spellcheck,
  translate,
  contentEditable,
  isContentEditable,
  popover: {
    get() { return popoverKind(this); },
    set(value) {
      if (value === null || value === undefined) removeAttributeValue(this, "popover");
      else setAttributeValue(this, "popover", String(value));
    },
  },
};

/// The properties on `HTMLElement`'s prototype, and their names (lower case) for setAttribute.
export function installReflectedAttributes(HTMLElement) {
  for (const [name, descriptor] of Object.entries(reflected)) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, ...descriptor });
  }
  reflects(HTMLElement, Object.keys(reflected).map((name) => name.toLowerCase()));
}
