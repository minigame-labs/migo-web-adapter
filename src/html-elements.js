// The elements HTML has an interface of their own for (HTML 4): <div> is an HTMLDivElement, <a> an HTMLAnchorElement, <dialog>
// an HTMLDialogElement -- and their attributes are properties of it. Every tag but a few was a plain HTMLElement, so
// `Object.prototype.toString.call(div)` and `div.constructor.name` said "HTMLElement" (libraries tell an anchor from a heading
// by them), `a.href = "x"; a.hostname` was undefined (the way a script splits an address, or makes a relative one absolute),
// `a.download = name` set a bare expando that `getAttribute("download")` never saw, and a <dialog>, <details> or <progress>
// had none of the members that make it one.
//
// An interface is made from a table (`defineElement`): the tags that make it, the attributes that are its properties -- a
// string, a boolean, a keyword, a number, a URL, a list of tokens: each reads and writes the content attribute, as HTML
// 2.6.1 has it -- and the members of its own. A tag with no interface is an HTMLUnknownElement; a name with a hyphen, a custom
// element's, is an HTMLElement.

import { attributeValue, removeAttributeValue, setAttributeValue } from "./own-attributes.js";
import HTMLElement, { frameHooks } from "./element.js";
import DOMException from "./dom-exception.js";
import { createDefined } from "./custom-elements.js";
import { reflects } from "./interface-registry.js";
import { DOMTokenList } from "./class-list.js";
import { styleSheetsChanged } from "./style-sheets.js";
import { Event } from "./events.js";
import { htmlCollection } from "./html-collection.js";
import { resolveAddress } from "./origin.js";
import { assignedTo, assignTo, flattened } from "./shadow-tree.js";

// ---------------------------------------------------------------------------------------------------------------------
// Reflecting attributes. Each kind answers a descriptor for the property and names the attribute it reads.

const INTEGER = /^[\t\n\f\r ]*([+-]?\d+)/;
const LONG_MIN = -2147483648;
const LONG_MAX = 2147483647;

export const reflect = {
  string: (attribute, fallback = "") => ({
    attribute,
    get() { const value = attributeValue(this, attribute); return value === null ? fallback : value; },
    set(value) { setAttributeValue(this, attribute, value); },
  }),

  boolean: (attribute) => ({
    attribute,
    get() { return attributeValue(this, attribute) !== null; },
    set(value) { if (value) setAttributeValue(this, attribute, ""); else removeAttributeValue(this, attribute); },
  }),

  // A keyword attribute: the keyword it names, lower-cased; `missing` when it is not there, `invalid` when it is none of them.
  enumerated: (attribute, keywords, missing = "", invalid = missing) => ({
    attribute,
    get() {
      const value = attributeValue(this, attribute);
      if (value === null) return missing;
      const keyword = value.toLowerCase();
      return keywords.includes(keyword) ? keyword : invalid;
    },
    set(value) { setAttributeValue(this, attribute, value); },
  }),

  // A URL attribute: the address resolved against the document's base, or the text as written when it is not one.
  url: (attribute) => ({
    attribute,
    get() { const value = attributeValue(this, attribute); return value === null ? "" : value === "" ? "" : resolveAddress(value); },
    set(value) { setAttributeValue(this, attribute, value); },
  }),

  // `long`: the integer the attribute begins with, within a long's range, else `fallback`.
  long: (attribute, fallback = 0) => ({
    attribute,
    get() {
      const match = INTEGER.exec(attributeValue(this, attribute) ?? "");
      if (!match) return fallback;
      const number = Number(match[1]);
      return number >= LONG_MIN && number <= LONG_MAX ? number : fallback;
    },
    set(value) { setAttributeValue(this, attribute, String(Number(value) | 0)); },
  }),

  // `unsigned long`, between `min` and `max` (a value outside them reads as `fallback`); a setter given 0 where the limit is
  // 1 is an IndexSizeError, as HTML has it for `cols`, `rows` and `span`.
  unsigned: (attribute, fallback = 0, { min = 0, max = 2147483647, throwsBelow = false } = {}) => ({
    attribute,
    get() {
      const match = /^[\t\n\f\r ]*\+?(\d+)/.exec(attributeValue(this, attribute) ?? "");
      if (!match) return fallback;
      const number = Number(match[1]);
      return number >= min && number <= max ? number : number > max ? max : fallback;
    },
    set(value) {
      const number = Number(value) >>> 0;
      if (throwsBelow && number < min) {
        throw new DOMException(`Failed to set the '${attribute}' property: The value provided (${number}) is less than the minimum bound (${min}).`, "IndexSizeError");
      }
      setAttributeValue(this, attribute, String(number));
    },
  }),

  double: (attribute, fallback = 0) => ({
    attribute,
    get() {
      const text = (attributeValue(this, attribute) ?? "").trim();
      const number = text === "" ? NaN : Number(text);
      return Number.isFinite(number) ? number : fallback;
    },
    set(value) { setAttributeValue(this, attribute, String(Number(value))); },
  }),

  // A DOMTokenList over the attribute, always the same object (`relList`, `sandbox`); setting it sets the attribute.
  tokens: (attribute, supported = null) => ({
    attribute,
    get() {
      const lists = this._tokenLists || Object.defineProperty(this, "_tokenLists", { value: new Map(), configurable: true }) && this._tokenLists;
      let list = lists.get(attribute);
      if (list === undefined) lists.set(attribute, list = new DOMTokenList(this, attribute, supported));
      return list;
    },
    set(value) { setAttributeValue(this, attribute, value); },
  }),
};

// ---------------------------------------------------------------------------------------------------------------------
// Making an interface.

/// Every interface made here, by name; each tag's interface, by tag.
export const interfaces = new Map();
const byTag = new Map();

// Tags HTML gives no interface of their own: plain HTMLElements.
const PLAIN_TAGS = new Set(["abbr", "acronym", "address", "article", "aside", "b", "bdi", "bdo", "big", "center", "cite", "code",
  "dd", "dfn", "dt", "em", "figcaption", "figure", "footer", "header", "hgroup", "i", "kbd", "main", "mark", "nav", "nobr",
  "noframes", "noscript", "plaintext", "rb", "rp", "rt", "rtc", "ruby", "s", "samp", "search", "section", "small", "strike",
  "strong", "sub", "summary", "sup", "tt", "u", "var", "wbr", "basefont", "bgsound", "blink", "isindex", "keygen", "multicol",
  "nextid", "spacer"]);

/// Defines the interface `name`, made by `tags`. `attributes` are the properties that reflect an attribute (by `reflect`);
/// `members` are the properties and methods of its own; `parent` the interface it extends.
export function defineElement({ name, tags, attributes = {}, reflected: extra = [], members = null, parent = HTMLElement }) {
  const first = tags[0];
  const holder = {
    [name]: class extends parent {
      constructor(tag) {
        super(tag === undefined ? first : tag);
      }
    },
  };
  const Interface = holder[name];
  const reflected = new Set(extra);
  for (const [property, kind] of Object.entries(attributes)) {
    reflected.add(kind.attribute);
    Object.defineProperty(Interface.prototype, property, { get: kind.get, set: kind.set, enumerable: true, configurable: true });
  }
  if (members) {
    for (const [property, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(members))) {
      Object.defineProperty(Interface.prototype, property, { ...descriptor, enumerable: true, configurable: true });
      // A property a script can set that shares its name with an attribute is that attribute's: setAttribute (element.js)
      // must not write it as a property too, which here would be this setter, and the setter would write the attribute.
      if (typeof descriptor.set === "function") reflected.add(property.toLowerCase());
    }
  }
  reflects(Interface, reflected);
  Object.defineProperty(Interface.prototype, Symbol.toStringTag, { value: name, configurable: true });
  interfaces.set(name, Interface);
  for (const tag of tags) byTag.set(tag, Interface);
  return Interface;
}

/// The element `tag` makes in an HTML document, of the interface HTML gives it.
export function makeElement(tag) {
  const name = String(tag);
  const lower = name.toLowerCase();
  const Interface = byTag.get(lower);
  if (Interface !== undefined) return new Interface(name);
  if (lower.includes("-")) return createDefined(lower, () => new HTMLUnknownElement(name)) ?? new HTMLElement(name);
  if (PLAIN_TAGS.has(lower)) return new HTMLElement(name);
  return new HTMLUnknownElement(name);
}

/// Whether the tag has an interface made here.
export const hasInterface = (tag) => byTag.has(String(tag).toLowerCase());

// ---------------------------------------------------------------------------------------------------------------------
// Tree helpers the elements share.

/// The elements under `root`, in tree order.
export function* elementsUnder(root) {
  for (const child of root.childNodes || []) {
    if (child.nodeType !== 1) continue;
    yield child;
    yield* elementsUnder(child);
  }
}

/// The text of `node`'s descendants that are Text nodes, leaving out <script>'s.
export function textWithoutScripts(node) {
  let text = "";
  for (const child of node.childNodes || []) {
    if (child.nodeType === 3 || child.nodeType === 4) text += child.data ?? child.textContent ?? "";
    else if (child.nodeType === 1 && child.tagName !== "SCRIPT") text += textWithoutScripts(child);
  }
  return text;
}

/// Strips and collapses ASCII whitespace.
export const stripAndCollapse = (text) => String(text).replace(/[\t\n\f\r ]+/g, " ").replace(/^ | $/g, "");

const is = (node, ...tags) => !!node && node.nodeType === 1 && tags.includes(node.tagName);

/// An element's children that are elements of the given tags.
export const childrenWithTag = (parent, ...tags) => (parent.childNodes || []).filter((node) => is(node, ...tags.map((tag) => tag.toUpperCase())));

// ---------------------------------------------------------------------------------------------------------------------
// The interfaces.

export const HTMLUnknownElement = defineElement({ name: "HTMLUnknownElement", tags: [] });

// HTMLHyperlinkElementUtils (HTML 4.6.3): the parts of the address an <a> or <area> holds, read from `href` and written back
// into it. With no `href`, or one that is no address, they are empty (and the protocol ":").
function parsedAddress(element) {
  const value = attributeValue(element, "href");
  if (value === null) return null;
  try { return new URL(value, globalThis.document.baseURI); } catch { return null; }
}

const addressPart = (part, empty = "") => ({
  get() { const address = parsedAddress(this); return address === null ? empty : address[part]; },
  set(value) {
    const address = parsedAddress(this);
    if (address === null) return;
    try { address[part] = String(value); } catch { return; }
    setAttributeValue(this, "href", address.href);
  },
  enumerable: true,
  configurable: true,
});

const hyperlinkMembers = {
  get href() {
    const value = attributeValue(this, "href");
    return value === null ? "" : resolveAddress(value);
  },
  set href(value) { setAttributeValue(this, "href", value); },
  get origin() { const address = parsedAddress(this); return address === null ? "" : address.origin; },
  toString() { return this.href; },
};
for (const part of ["protocol", "username", "password", "host", "hostname", "port", "pathname", "search", "hash"]) {
  Object.defineProperty(hyperlinkMembers, part, addressPart(part, part === "protocol" ? ":" : ""));
}

const HYPERLINK_ATTRIBUTES = ["href"];
const hyperlinkDescriptors = Object.getOwnPropertyDescriptors(hyperlinkMembers);

export const HTMLAnchorElement = defineElement({
  name: "HTMLAnchorElement",
  tags: ["a"],
  attributes: {
    target: reflect.string("target"),
    download: reflect.string("download"),
    ping: reflect.string("ping"),
    rel: reflect.string("rel"),
    relList: reflect.tokens("rel", ["noreferrer", "noopener", "opener"]),
    hreflang: reflect.string("hreflang"),
    type: reflect.string("type"),
    referrerPolicy: reflect.string("referrerpolicy"),
    coords: reflect.string("coords"),
    charset: reflect.string("charset"),
    name: reflect.string("name"),
    rev: reflect.string("rev"),
    shape: reflect.string("shape"),
  },
  reflected: HYPERLINK_ATTRIBUTES,
  members: Object.defineProperties({
    get text() { return this.textContent; },
    set text(value) { this.textContent = value; },
  }, hyperlinkDescriptors),
});

export const HTMLAreaElement = defineElement({
  name: "HTMLAreaElement",
  tags: ["area"],
  attributes: {
    alt: reflect.string("alt"),
    coords: reflect.string("coords"),
    download: reflect.string("download"),
    shape: reflect.string("shape"),
    target: reflect.string("target"),
    ping: reflect.string("ping"),
    rel: reflect.string("rel"),
    relList: reflect.tokens("rel", ["noreferrer", "noopener", "opener"]),
    referrerPolicy: reflect.string("referrerpolicy"),
    noHref: reflect.boolean("nohref"),
  },
  reflected: HYPERLINK_ATTRIBUTES,
  members: Object.defineProperties({}, hyperlinkDescriptors),
});

defineElement({ name: "HTMLDivElement", tags: ["div"], attributes: { align: reflect.string("align") } });
defineElement({ name: "HTMLSpanElement", tags: ["span"] });
defineElement({ name: "HTMLParagraphElement", tags: ["p"], attributes: { align: reflect.string("align") } });
defineElement({ name: "HTMLHeadingElement", tags: ["h1", "h2", "h3", "h4", "h5", "h6"], attributes: { align: reflect.string("align") } });
defineElement({ name: "HTMLPreElement", tags: ["pre", "listing", "xmp"], attributes: { width: reflect.long("width") } });
defineElement({ name: "HTMLQuoteElement", tags: ["q", "blockquote"], attributes: { cite: reflect.url("cite") } });
defineElement({ name: "HTMLBRElement", tags: ["br"], attributes: { clear: reflect.string("clear") } });
defineElement({
  name: "HTMLHRElement",
  tags: ["hr"],
  attributes: {
    align: reflect.string("align"), color: reflect.string("color"), noShade: reflect.boolean("noshade"),
    size: reflect.string("size"), width: reflect.string("width"),
  },
});
defineElement({ name: "HTMLUListElement", tags: ["ul"], attributes: { compact: reflect.boolean("compact"), type: reflect.string("type") } });
defineElement({
  name: "HTMLOListElement",
  tags: ["ol"],
  attributes: { reversed: reflect.boolean("reversed"), start: reflect.long("start", 1), type: reflect.string("type"), compact: reflect.boolean("compact") },
});
defineElement({ name: "HTMLLIElement", tags: ["li"], attributes: { value: reflect.long("value"), type: reflect.string("type") } });
defineElement({ name: "HTMLDListElement", tags: ["dl"], attributes: { compact: reflect.boolean("compact") } });
defineElement({ name: "HTMLMenuElement", tags: ["menu"], attributes: { compact: reflect.boolean("compact") } });
defineElement({ name: "HTMLDirectoryElement", tags: ["dir"], attributes: { compact: reflect.boolean("compact") } });
defineElement({ name: "HTMLModElement", tags: ["ins", "del"], attributes: { cite: reflect.url("cite"), dateTime: reflect.string("datetime") } });
defineElement({ name: "HTMLTimeElement", tags: ["time"], attributes: { dateTime: reflect.string("datetime") } });
defineElement({ name: "HTMLDataElement", tags: ["data"], attributes: { value: reflect.string("value") } });
defineElement({ name: "HTMLPictureElement", tags: ["picture"] });
defineElement({
  name: "HTMLTitleElement",
  tags: ["title"],
  members: { get text() { return this.textContent; }, set text(value) { this.textContent = value; } },
});
defineElement({
  name: "HTMLMetaElement",
  tags: ["meta"],
  attributes: {
    name: reflect.string("name"), httpEquiv: reflect.string("http-equiv"), content: reflect.string("content"),
    media: reflect.string("media"), scheme: reflect.string("scheme"),
  },
});
defineElement({ name: "HTMLBaseElement", tags: ["base"], attributes: { href: reflect.url("href"), target: reflect.string("target") } });
defineElement({ name: "HTMLHeadElement", tags: ["head"] });
defineElement({ name: "HTMLHtmlElement", tags: ["html"], attributes: { version: reflect.string("version") } });
defineElement({
  name: "HTMLBodyElement",
  tags: ["body"],
  attributes: {
    text: reflect.string("text"), link: reflect.string("link"), vLink: reflect.string("vlink"), aLink: reflect.string("alink"),
    bgColor: reflect.string("bgcolor"), background: reflect.string("background"),
  },
});
defineElement({
  name: "HTMLFontElement",
  tags: ["font"],
  attributes: { color: reflect.string("color"), face: reflect.string("face"), size: reflect.string("size") },
});
defineElement({
  name: "HTMLParamElement",
  tags: ["param"],
  attributes: { name: reflect.string("name"), value: reflect.string("value"), type: reflect.string("type"), valueType: reflect.string("valuetype") },
});
defineElement({
  name: "HTMLSourceElement",
  tags: ["source"],
  attributes: {
    src: reflect.url("src"), type: reflect.string("type"), srcset: reflect.string("srcset"), sizes: reflect.string("sizes"),
    media: reflect.string("media"), width: reflect.unsigned("width"), height: reflect.unsigned("height"),
  },
});
defineElement({
  name: "HTMLTrackElement",
  tags: ["track"],
  attributes: {
    kind: reflect.enumerated("kind", ["subtitles", "captions", "descriptions", "chapters", "metadata"], "subtitles"),
    src: reflect.url("src"), srclang: reflect.string("srclang"), label: reflect.string("label"), default: reflect.boolean("default"),
  },
  members: {
    get readyState() { return 0; },
    get track() { return null; },
  },
});
for (const [name, value] of [["NONE", 0], ["LOADING", 1], ["LOADED", 2], ["ERROR", 3]]) {
  Object.defineProperty(interfaces.get("HTMLTrackElement"), name, { value, enumerable: true });
  Object.defineProperty(interfaces.get("HTMLTrackElement").prototype, name, { value, enumerable: true });
}
defineElement({
  name: "HTMLMapElement",
  tags: ["map"],
  attributes: { name: reflect.string("name") },
  members: {
    get areas() { return htmlCollection(() => [...elementsUnder(this)].filter((node) => node.tagName === "AREA")); },
  },
});
defineElement({
  name: "HTMLSlotElement",
  tags: ["slot"],
  attributes: { name: reflect.string("name") },
  members: {
    // What it shows of its host's children, and with `{ flatten: true }` what is shown in the slots among them, or what it
    // holds when it is given none (shadow-tree.js).
    assignedNodes(options) { return options && options.flatten ? flattened(this) : assignedTo(this); },
    assignedElements(options) { return this.assignedNodes(options).filter((node) => node.nodeType === 1); },
    assign(...nodes) {
      assignTo(this, nodes);
      styleSheetsChanged();
    },
  },
});
defineElement({
  name: "HTMLEmbedElement",
  tags: ["embed"],
  attributes: {
    src: reflect.url("src"), type: reflect.string("type"), width: reflect.string("width"), height: reflect.string("height"),
    align: reflect.string("align"), name: reflect.string("name"),
  },
  members: { getSVGDocument() { return null; } },
});
defineElement({
  name: "HTMLFrameSetElement",
  tags: ["frameset"],
  attributes: { cols: reflect.string("cols"), rows: reflect.string("rows") },
});
defineElement({
  name: "HTMLFrameElement",
  tags: ["frame"],
  attributes: {
    name: reflect.string("name"), scrolling: reflect.string("scrolling"), src: reflect.url("src"), frameBorder: reflect.string("frameborder"),
    longDesc: reflect.url("longdesc"), noResize: reflect.boolean("noresize"), marginHeight: reflect.string("marginheight"),
    marginWidth: reflect.string("marginwidth"),
  },
  members: { get contentDocument() { return null; }, get contentWindow() { return null; } },
});
defineElement({
  name: "HTMLMarqueeElement",
  tags: ["marquee"],
  attributes: {
    behavior: reflect.string("behavior"), bgColor: reflect.string("bgcolor"), direction: reflect.string("direction"),
    height: reflect.string("height"), hspace: reflect.unsigned("hspace"), loop: reflect.long("loop", -1),
    scrollAmount: reflect.unsigned("scrollamount", 6), scrollDelay: reflect.unsigned("scrolldelay", 85),
    trueSpeed: reflect.boolean("truespeed"), vspace: reflect.unsigned("vspace"), width: reflect.string("width"),
  },
  members: { start() {}, stop() {} },
});

// <iframe>: with nothing to load it has a window and a blank document of the page's origin (frames.js). Its `src` is read as
// written; nothing loads, so there is no window or document inside one that names a page.
defineElement({
  name: "HTMLIFrameElement",
  tags: ["iframe"],
  attributes: {
    src: reflect.url("src"), srcdoc: reflect.string("srcdoc"), name: reflect.string("name"), sandbox: reflect.tokens("sandbox", [
      "allow-downloads", "allow-forms", "allow-modals", "allow-orientation-lock", "allow-pointer-lock", "allow-popups",
      "allow-popups-to-escape-sandbox", "allow-presentation", "allow-same-origin", "allow-scripts", "allow-top-navigation",
      "allow-top-navigation-by-user-activation", "allow-top-navigation-to-custom-protocols"]),
    allow: reflect.string("allow"), allowFullscreen: reflect.boolean("allowfullscreen"), width: reflect.string("width"),
    height: reflect.string("height"), referrerPolicy: reflect.string("referrerpolicy"),
    loading: reflect.enumerated("loading", ["lazy", "eager"], "eager"), align: reflect.string("align"),
    scrolling: reflect.string("scrolling"), frameBorder: reflect.string("frameborder"), longDesc: reflect.url("longdesc"),
    marginHeight: reflect.string("marginheight"), marginWidth: reflect.string("marginwidth"), csp: reflect.string("csp"),
    credentialless: reflect.boolean("credentialless"), allowPaymentRequest: reflect.boolean("allowpaymentrequest"),
  },
  members: {
    get contentDocument() { return frameHooks.contentWindow(this)?.document ?? null; },
    get contentWindow() { return frameHooks.contentWindow(this); },
    getSVGDocument() { return null; },
    get featurePolicy() { return { allowedFeatures: () => [], allowsFeature: () => false, features: () => [], getAllowlistForFeature: () => [] }; },
  },
});

defineElement({
  name: "HTMLObjectElement",
  tags: ["object"],
  attributes: {
    data: reflect.url("data"), type: reflect.string("type"), name: reflect.string("name"), useMap: reflect.string("usemap"),
    width: reflect.string("width"), height: reflect.string("height"), align: reflect.string("align"), archive: reflect.string("archive"),
    border: reflect.string("border"), code: reflect.string("code"), codeBase: reflect.url("codebase"), codeType: reflect.string("codetype"),
    declare: reflect.boolean("declare"), hspace: reflect.unsigned("hspace"), standby: reflect.string("standby"), vspace: reflect.unsigned("vspace"),
  },
  members: {
    get contentDocument() { return null; },
    get contentWindow() { return null; },
    getSVGDocument() { return null; },
  },
});

// <dialog> (HTML 4.11.4): `open` says it is showing; `show()` and `showModal()` open it, `close()` closes it with a return
// value and a `close` event. Nothing is laid out, so a modal dialog is not modal -- it only says it is open.
const queueEvent = (target, event) => queueMicrotask(() => target.dispatchEvent(event));
defineElement({
  name: "HTMLDialogElement",
  tags: ["dialog"],
  attributes: { open: reflect.boolean("open") },
  members: {
    get returnValue() { return this._returnValue === undefined ? "" : this._returnValue; },
    set returnValue(value) { Object.defineProperty(this, "_returnValue", { value: String(value), writable: true, configurable: true }); },
    get closedBy() { return attributeValue(this, "closedby") ?? "auto"; },
    set closedBy(value) { setAttributeValue(this, "closedby", value); },
    show() {
      if (attributeValue(this, "open") !== null) {
        if (this._modal) throw new DOMException("Failed to execute 'show' on 'HTMLDialogElement': The dialog is already open as a modal dialog, and therefore cannot be opened as a non-modal dialog.", "InvalidStateError");
        return;
      }
      setAttributeValue(this, "open", "");
    },
    showModal() {
      if (attributeValue(this, "open") !== null) {
        if (this._modal) return;
        throw new DOMException("Failed to execute 'showModal' on 'HTMLDialogElement': The element already has an 'open' attribute, and therefore cannot be opened modally.", "InvalidStateError");
      }
      if (!this.isConnected) throw new DOMException("Failed to execute 'showModal' on 'HTMLDialogElement': The element is not in a Document.", "InvalidStateError");
      setAttributeValue(this, "open", "");
      Object.defineProperty(this, "_modal", { value: true, writable: true, configurable: true });
    },
    close(returnValue) {
      if (attributeValue(this, "open") === null) return;
      removeAttributeValue(this, "open");
      if (this._modal) this._modal = false;
      if (returnValue !== undefined) this.returnValue = returnValue;
      queueEvent(this, new Event("close"));
    },
    requestClose(returnValue) {
      if (attributeValue(this, "open") === null) return;
      const cancel = new Event("cancel", { cancelable: true });
      queueMicrotask(() => { if (this.dispatchEvent(cancel)) this.close(returnValue); });
    },
  },
});

// <details>: `open` says the disclosure shows its content; `name` groups details so only one is open.
defineElement({
  name: "HTMLDetailsElement",
  tags: ["details"],
  attributes: { open: reflect.boolean("open"), name: reflect.string("name") },
});

// <progress> (HTML 4.10.13): `value` is the progress made, `max` the whole; with no `value` the progress is indeterminate.
defineElement({
  name: "HTMLProgressElement",
  tags: ["progress"],
  members: {
    get value() {
      const number = Number(attributeValue(this, "value"));
      if (attributeValue(this, "value") === null || !Number.isFinite(number) || number < 0) return 0;
      return Math.min(number, this.max);
    },
    set value(value) { setAttributeValue(this, "value", String(Math.max(0, Number(value)))); },
    get max() {
      const number = Number(attributeValue(this, "max"));
      return attributeValue(this, "max") !== null && Number.isFinite(number) && number > 0 ? number : 1;
    },
    set max(value) {
      if (Number(value) > 0) setAttributeValue(this, "max", String(Number(value)));
    },
    get position() {
      const text = attributeValue(this, "value");
      const number = Number(text);
      if (text === null || !Number.isFinite(number) || number < 0) return -1;
      return Math.min(number, this.max) / this.max;
    },
  },
});

// <meter> (HTML 4.10.14): a value in a range, between `min` and `max`, with the `low`, `high` and `optimum` marks.
const meterNumber = (element, name, fallback) => {
  const text = attributeValue(element, name);
  const number = text === null ? NaN : Number(text);
  return Number.isFinite(number) ? number : fallback;
};
const meterMembers = {
  get min() { return meterNumber(this, "min", 0); },
  set min(value) { setAttributeValue(this, "min", String(Number(value))); },
  get max() { return Math.max(this.min, meterNumber(this, "max", 1)); },
  set max(value) { setAttributeValue(this, "max", String(Number(value))); },
  get value() { return Math.min(Math.max(meterNumber(this, "value", 0), this.min), this.max); },
  set value(value) { setAttributeValue(this, "value", String(Number(value))); },
  get low() { return Math.min(Math.max(meterNumber(this, "low", this.min), this.min), this.max); },
  set low(value) { setAttributeValue(this, "low", String(Number(value))); },
  get high() { return Math.min(Math.max(meterNumber(this, "high", this.max), this.low), this.max); },
  set high(value) { setAttributeValue(this, "high", String(Number(value))); },
  get optimum() { return Math.min(Math.max(meterNumber(this, "optimum", (this.min + this.max) / 2), this.min), this.max); },
  set optimum(value) { setAttributeValue(this, "optimum", String(Number(value))); },
};
defineElement({ name: "HTMLMeterElement", tags: ["meter"], members: meterMembers });

defineElement({
  name: "HTMLDataListElement",
  tags: ["datalist"],
  members: { get options() { return htmlCollection(() => [...elementsUnder(this)].filter((node) => node.tagName === "OPTION")); } },
});
defineElement({
  name: "HTMLLegendElement",
  tags: ["legend"],
  attributes: { align: reflect.string("align") },
  members: {
    get form() {
      const parent = this.parentNode;
      return parent && parent.tagName === "FIELDSET" ? parent.form : null;
    },
  },
});
