// DOMParser and XMLSerializer, for XML.
//
// Egret builds a DOMParser while its web platform loads and parses every bitmap font and XML asset with it; Cocos's SAXParser and
// Laya's XML utilities use the same pair for .fnt, .tmx and .plist files. The runtime has no DOM, so a parser has to come with the
// adapter: `text/xml`, `application/xml`, `application/xhtml+xml` and `image/svg+xml` are parsed as XML, into the nodes below;
// `text/html` is parsed into a document of the page's kind of node (document.js, `createInertDocument`; html-fragment.js says how
// much of HTML's parser there is). DOMPurify parses what it is to sanitize so, and with neither that nor `createDocument` to fall
// back on it threw while Cesium 1.141 made its first widget: every Cesium page was black.
//
// What it builds is the DOM a script reads an XML file with: a document with `documentElement` and `childNodes`; elements with
// `nodeName`, `localName`, `namespaceURI`, `attributes` (array-like, `name` / `value`), `getAttribute`, `childNodes`, the sibling and
// parent links, `textContent`, `getElementsByTagName`, `querySelector` and the other lookups (query.js); text, CDATA, comment and processing-instruction nodes. An element's
// attributes can be set and removed (setAttribute, setAttributeNS, removeAttribute, removeAttributeNS, removeAttributeNode,
// toggleAttribute), as DOM has it for an element of an XML document -- names kept as given, never lower-cased -- and the
// serializer writes what they are now: They Took My Cat (js13k 2026) animates an SVG it parsed by setting each part's
// `transform` and serializing the document into an image, frame by frame, and "e.setAttribute is not a function" stopped it.
// The tree can be changed too (appendChild, insertBefore, removeChild, replaceChild, `textContent`), with nodes the document makes,
// and the serializer declares the namespaces an element or attribute made so is in. Not built: the DOCTYPE node of a parsed
// document (read and dropped) and entity declarations (an entity other than the five and the numeric ones is a parse error). A document that is not well-formed answers, as
// Chrome and Firefox do, a document whose root is a <parsererror> element carrying the message, not an exception: callers
// test for it by tag name.

import DOMException from "./dom-exception.js";
import { isValidAttributeLocalName, validateAndExtract } from "./attributes.js";
import { nodesRemoved, traversalMembers } from "./node-iterator.js";
import { createInertDocument } from "./document.js";
import { parseHtmlDocument } from "./html-fragment.js";
import { byClassName, closest, matches, queryAllStatic, queryFirst } from "./query.js";

const ELEMENT = 1, ATTRIBUTE = 2, TEXT = 3, CDATA = 4, PROCESSING_INSTRUCTION = 7, COMMENT = 8, DOCUMENT = 9, DOCUMENT_TYPE = 10, FRAGMENT = 11;
const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";
const XMLNS_NAMESPACE = "http://www.w3.org/2000/xmlns/";
const XHTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const PARSER_ERROR_NAMESPACE = "http://www.mozilla.org/newlayout/xml/parsererror.xml";

// A NodeList, an HTMLCollection and a NamedNodeMap are array-like with `item()`; these are arrays with it, which is not
// enumerable, so what iterates or compares an array still sees only its members. Cesium reads a tile map's TileSet
// elements with `item(i)`. An HTMLCollection also has `namedItem()`, the element with that id or name.
function withItem(list) {
  Object.defineProperty(list, "item", { value: (index) => list[index >>> 0] ?? null });
  return list;
}
function collection(list) {
  withItem(list);
  Object.defineProperty(list, "namedItem", { value: (name) => list.find((el) => el.getAttribute("id") === name || el.getAttribute("name") === name) ?? null });
  return list;
}
function namedNodeMap(list) {
  withItem(list);
  Object.defineProperty(list, "getNamedItem", { value: (name) => list.find((a) => a.name === name) ?? null });
  return list;
}

class XMLNode {
  constructor(nodeType, nodeName) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.parentNode = null;
    this.ownerDocument = null;
    this.childNodes = withItem([]);
  }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get previousSibling() { return this._sibling(-1); }
  get nextSibling() { return this._sibling(1); }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === ELEMENT ? this.parentNode : null; }
  get nodeValue() { return null; }
  get textContent() {
    let out = "";
    for (const child of this.childNodes) {
      if (child.nodeType === TEXT || child.nodeType === CDATA) out += child.data;
      else if (child.nodeType === ELEMENT) out += child.textContent;
    }
    return out;
  }
  hasChildNodes() { return this.childNodes.length > 0; }
  _sibling(step) {
    if (!this.parentNode) return null;
    const siblings = this.parentNode.childNodes;
    return siblings[siblings.indexOf(this) + step] || null;
  }
  _append(child) {
    child.parentNode = this;
    this.childNodes.push(child);
  }

  appendChild(node) { return this._insert("appendChild", node, null); }
  insertBefore(node, child) { return this._insert("insertBefore", node, child ?? null); }
  removeChild(child) {
    if (!child || child.parentNode !== this) throw notAChild("removeChild", "The node to be removed is not a child of this node.");
    child._remove();
    return child;
  }
  replaceChild(node, child) {
    if (!child || child.parentNode !== this) throw notAChild("replaceChild", "The node to be replaced is not a child of this node.");
    if (node === child) return child;
    this._check("replaceChild", node, child);
    let next = child.nextSibling;
    if (next === node) next = node.nextSibling;
    child._remove();
    this._insert("replaceChild", node, next);
    return child;
  }
  remove() { if (this.parentNode) this._remove(); }
  contains(node) {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  cloneNode(deep = false) {
    const copy = this._copy();
    copy.ownerDocument = this.ownerDocument;
    if (deep) for (const child of this.childNodes) copy._append(child.cloneNode(true));
    return copy;
  }

  // DOM 4.2.3, "ensure pre-insert validity": `replaced` is on its way out.
  _check(method, node, replaced) {
    if (!isXMLNode(node)) {
      throw new TypeError(`Failed to execute '${method}' on 'Node': parameter 1 is not a node of an XML document.`);
    }
    const refuse = (message) => new DOMException(`Failed to execute '${method}' on 'Node': ${message}`, "HierarchyRequestError");
    if (![ELEMENT, DOCUMENT, FRAGMENT].includes(this.nodeType)) throw refuse("This node type does not support this method.");
    if (node.contains(this)) throw refuse("The new child element contains the parent.");
    if (node.nodeType === DOCUMENT) throw refuse("Nodes of type '#document' may not be inserted inside other nodes.");
    if (this.nodeType !== DOCUMENT) {
      if (node.nodeType === DOCUMENT_TYPE) throw refuse("Nodes of type 'doctype' may not be inserted inside other nodes.");
      return;
    }
    const added = node.nodeType === FRAGMENT ? node.childNodes : [node];
    if (added.some((n) => n.nodeType === TEXT || n.nodeType === CDATA)) throw refuse("Nodes of type '#text' may not be inserted inside nodes of type '#document'.");
    const roots = this.childNodes.filter((n) => n !== replaced && n !== node).concat(added).filter((n) => n.nodeType === ELEMENT);
    if (roots.length > 1) throw refuse("Only one element on document allowed.");
  }
  _insert(method, node, before) {
    if (before !== null && before.parentNode !== this) {
      throw notAChild(method, "The node before which the new node is to be inserted is not a child of this node.");
    }
    this._check(method, node, null);
    const next = before === node ? node.nextSibling : before;
    for (const added of node.nodeType === FRAGMENT ? node.childNodes.slice() : [node]) {
      if (added.parentNode) added._remove();
      this.childNodes.splice(next === null ? this.childNodes.length : this.childNodes.indexOf(next), 0, added);
      added.parentNode = this;
      if (added.ownerDocument !== this._document) own(added, this._document);
    }
    return node;
  }
  _remove() {
    const parent = this.parentNode, previous = this.previousSibling, next = this.nextSibling;
    parent.childNodes.splice(parent.childNodes.indexOf(this), 1);
    this.parentNode = null;
    nodesRemoved(parent, [this], previous, next);
  }
  // The document a node put here belongs to.
  get _document() { return this.nodeType === DOCUMENT ? this : this.ownerDocument; }
  _setText(text) {
    for (const child of this.childNodes.slice()) child._remove();
    const data = text === null || text === undefined ? "" : String(text);
    if (data) this._append(Object.assign(new XMLText(data), { ownerDocument: this._document }));
  }
}

const notAChild = (method, message) => new DOMException(`Failed to execute '${method}' on 'Node': ${message}`, "NotFoundError");
function own(node, document) {
  node.ownerDocument = document;
  for (const child of node.childNodes) own(child, document);
}

// What a document, a fragment and an element find among their descendants (DOM 4.2.6, ParentNode). Quintus reads a Tiled map
// it parsed with `doc.querySelectorAll("[source]")`, and stopped where the document had none. `:scope` names the element
// asked, and in a document or a fragment the root element.
const parentNodeMembers = {
  children: { get() { return collection(this.childNodes.filter((n) => n.nodeType === ELEMENT)); } },
  firstElementChild: { get() { return this.childNodes.find((n) => n.nodeType === ELEMENT) || null; } },
  lastElementChild: { get() { return this.childNodes.findLast((n) => n.nodeType === ELEMENT) || null; } },
  childElementCount: { get() { return this.children.length; } },
  querySelector: { value(selector) { return queryFirst(this, selector, this.nodeType === ELEMENT ? this : null); }, writable: true },
  querySelectorAll: { value(selector) { return queryAllStatic(this, selector, this.nodeType === ELEMENT ? this : null); }, writable: true },
};
const lookupMembers = {
  getElementsByClassName: { value(names) { return byClassName(this, names); }, writable: true },
  getElementsByTagNameNS: {
    value(namespace, name) {
      const ns = namespaceOf(namespace), local = String(name);
      return collection(Array.from(this.getElementsByTagName("*"))
        .filter((el) => (ns === "*" || (el.namespaceURI || null) === ns) && (local === "*" || el.localName === local)));
    },
    writable: true,
  },
};
const install = (kind, members) => {
  for (const [name, descriptor] of Object.entries(members)) {
    Object.defineProperty(kind.prototype, name, { configurable: true, enumerable: true, ...descriptor });
  }
};

/// Whether `node` is one of a parsed or made XML document's, not of the page's kind.
export const isXMLNode = (node) => node instanceof XMLNode;
export const isXMLAttr = (attr) => attr instanceof XMLAttr;

/// A copy of `node` for `document`, whose nodes are the page's kind.
export function importedXMLNode(node, deep, document) {
  let copy;
  switch (node.nodeType) {
    case ELEMENT:
      copy = document.createElementNS(node.namespaceURI, node.nodeName);
      for (const a of node.attributes) {
        if (a.namespaceURI === null) copy.setAttribute(a.name, a.value);
        else copy.setAttributeNS(a.namespaceURI, a.name, a.value);
      }
      break;
    case FRAGMENT: copy = document.createDocumentFragment(); break;
    case TEXT: case CDATA: return document.createTextNode(node.data);
    case COMMENT: return document.createComment(node.data);
    default:
      throw new DOMException(`Failed to execute 'importNode' on 'Document': a node of type ${node.nodeType} is not supported here.`, "NotSupportedError");
  }
  if (deep) {
    for (const child of node.childNodes) {
      if (child.nodeType !== PROCESSING_INSTRUCTION) copy.appendChild(importedXMLNode(child, true, document));
    }
  }
  return copy;
}

class XMLFragment extends XMLNode {
  constructor() { super(FRAGMENT, "#document-fragment"); }
  get textContent() { return super.textContent; }
  set textContent(text) { this._setText(text); }
  _copy() { return new XMLFragment(); }
}

class XMLDocumentType extends XMLNode {
  constructor(name, publicId, systemId) {
    super(DOCUMENT_TYPE, name);
    this.name = name;
    this.publicId = publicId;
    this.systemId = systemId;
  }
  get textContent() { return null; }
  _copy() { return new XMLDocumentType(this.name, this.publicId, this.systemId); }
}

class XMLCharacterData extends XMLNode {
  constructor(nodeType, nodeName, data) {
    super(nodeType, nodeName);
    this.data = data;
  }
  get nodeValue() { return this.data; }
  set nodeValue(text) { this.data = text === null || text === undefined ? "" : String(text); }
  get textContent() { return this.data; }
  set textContent(text) { this.nodeValue = text; }
  _copy() { return new this.constructor(this.data); }
  get length() { return this.data.length; }
}

class XMLText extends XMLCharacterData {
  constructor(data) { super(TEXT, "#text", data); }
  get wholeText() { return this.data; }
}
class XMLCDATASection extends XMLCharacterData {
  constructor(data) { super(CDATA, "#cdata-section", data); }
}
class XMLComment extends XMLCharacterData {
  constructor(data) { super(COMMENT, "#comment", data); }
}
class XMLProcessingInstruction extends XMLCharacterData {
  constructor(target, data) { super(PROCESSING_INSTRUCTION, target, data); this.target = target; }
  _copy() { return new XMLProcessingInstruction(this.target, this.data); }
}

// An attribute parsed with a ":" in its name has the prefix before it; one setAttribute made has none, whatever its name holds.
class XMLAttr {
  constructor(name, value, namespaceURI, ownerElement, prefix = name.includes(":") ? name.slice(0, name.indexOf(":")) : null) {
    this.nodeType = ATTRIBUTE;
    this.name = name;
    this.nodeName = name;
    this.localName = prefix === null ? name : name.slice(prefix.length + 1);
    this.prefix = prefix;
    this.namespaceURI = namespaceURI;
    this._value = value;
    this.ownerElement = ownerElement;
    this.specified = true;
  }
  get value() { return this._value; }
  set value(text) { this._value = String(text); }
  get nodeValue() { return this._value; }
  set nodeValue(text) { this._value = text === null ? "" : String(text); }
  get textContent() { return this._value; }
  set textContent(text) { this._value = text === null ? "" : String(text); }
}

const namespaceOf = (namespace) => (namespace === null || namespace === undefined || namespace === "" ? null : String(namespace));

class XMLElement extends XMLNode {
  constructor(name, namespaceURI, prefix = name.includes(":") ? name.slice(0, name.indexOf(":")) : null) {
    super(ELEMENT, name);
    this.tagName = name;
    this.localName = prefix === null ? name : name.slice(prefix.length + 1);
    this.prefix = prefix;
    this.namespaceURI = namespaceURI;
    this.attributes = namedNodeMap([]);
  }
  get textContent() { return super.textContent; }
  set textContent(text) { this._setText(text); }
  _copy() {
    const copy = new XMLElement(this.nodeName, this.namespaceURI, this.prefix);
    for (const a of this.attributes) copy.attributes.push(new XMLAttr(a.name, a.value, a.namespaceURI, copy, a.prefix));
    return copy;
  }
  // How query.js tells one from the page's elements: its names are compared as they are written.
  get _isXML() { return true; }
  get id() { return this.getAttribute("id") ?? ""; }
  set id(value) { this.setAttribute("id", value); }
  get className() { return this.getAttribute("class") ?? ""; }
  set className(value) { this.setAttribute("class", value); }
  get nextElementSibling() {
    let node = this.nextSibling;
    while (node && node.nodeType !== ELEMENT) node = node.nextSibling;
    return node;
  }
  get previousElementSibling() {
    let node = this.previousSibling;
    while (node && node.nodeType !== ELEMENT) node = node.previousSibling;
    return node;
  }
  matches(selector) { return matches(this, selector); }
  closest(selector) { return closest(this, selector); }
  getAttribute(name) {
    const attr = this.getAttributeNode(name);
    return attr ? attr.value : null;
  }
  getAttributeNode(name) {
    const qualifiedName = String(name);
    return this.attributes.find((a) => a.name === qualifiedName) || null;
  }
  hasAttribute(name) { return this.getAttributeNode(name) !== null; }
  hasAttributes() { return this.attributes.length > 0; }
  getAttributeNames() { return this.attributes.map((a) => a.name); }
  getAttributeNodeNS(namespaceURI, localName) {
    const ns = namespaceOf(namespaceURI), local = String(localName);
    return this.attributes.find((a) => a.localName === local && (a.namespaceURI || null) === ns) || null;
  }
  getAttributeNS(namespaceURI, localName) {
    const attr = this.getAttributeNodeNS(namespaceURI, localName);
    return attr ? attr.value : null;
  }
  hasAttributeNS(namespaceURI, localName) { return this.getAttributeNodeNS(namespaceURI, localName) !== null; }
  // DOM 4.9: the first attribute of that qualified name has its value changed, or one with no namespace and no prefix is
  // added last.
  setAttribute(name, value) {
    const qualifiedName = String(name), text = String(value);
    if (!isValidAttributeLocalName(qualifiedName)) {
      throw new DOMException(`Failed to execute 'setAttribute' on 'Element': '${qualifiedName}' is not a valid attribute name.`, "InvalidCharacterError");
    }
    const attr = this.getAttributeNode(qualifiedName);
    if (attr) attr.value = text;
    else this.attributes.push(new XMLAttr(qualifiedName, text, null, this, null));
  }
  // One of that namespace and local name has its value changed and keeps its prefix; else one is added as named.
  setAttributeNS(namespaceURI, name, value) {
    const { ns, prefix, local } = validateAndExtract("setAttributeNS", namespaceURI, name);
    const text = String(value);
    const attr = this.getAttributeNodeNS(ns, local);
    if (attr) attr.value = text;
    else this.attributes.push(new XMLAttr(String(name), text, ns, this, prefix));
  }
  removeAttribute(name) {
    const attr = this.getAttributeNode(name);
    if (attr) this._removeAttribute(attr);
  }
  removeAttributeNS(namespaceURI, localName) {
    const attr = this.getAttributeNodeNS(namespaceURI, localName);
    if (attr) this._removeAttribute(attr);
  }
  removeAttributeNode(attr) {
    if (!this.attributes.includes(attr)) {
      throw new DOMException("Failed to execute 'removeAttributeNode' on 'Element': The node provided is owned by another element.", "NotFoundError");
    }
    this._removeAttribute(attr);
    return attr;
  }
  toggleAttribute(name, force) {
    const qualifiedName = String(name);
    if (!isValidAttributeLocalName(qualifiedName)) {
      throw new DOMException(`Failed to execute 'toggleAttribute' on 'Element': '${qualifiedName}' is not a valid attribute name.`, "InvalidCharacterError");
    }
    const on = force === undefined ? undefined : !!force;
    const attr = this.getAttributeNode(qualifiedName);
    if (attr) {
      if (on === true) return true;
      this._removeAttribute(attr);
      return false;
    }
    if (on === false) return false;
    this.attributes.push(new XMLAttr(qualifiedName, "", null, this, null));
    return true;
  }
  _removeAttribute(attr) {
    this.attributes.splice(this.attributes.indexOf(attr), 1);
    attr.ownerElement = null;
  }
  getElementsByTagName(name) {
    const out = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType !== ELEMENT) continue;
        if (name === "*" || child.nodeName === name) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return collection(out);
  }
}

class XMLDocument extends XMLNode {
  constructor() {
    super(DOCUMENT, "#document");
    this.ownerDocument = null;
    this.xmlStandalone = false;
    this.xmlVersion = "1.0";
    this.inputEncoding = "UTF-8";
    this.contentType = "application/xml";
  }
  get documentElement() { return this.childNodes.find((n) => n.nodeType === ELEMENT) || null; }
  get doctype() { return this.childNodes.find((n) => n.nodeType === DOCUMENT_TYPE) || null; }
  get textContent() { return null; }
  set textContent(text) { void text; }
  _copy() { return Object.assign(new XMLDocument(), { contentType: this.contentType, xmlStandalone: this.xmlStandalone, xmlVersion: this.xmlVersion }); }

  _made(node) {
    node.ownerDocument = this;
    return node;
  }
  // DOM 4.5: an element createElement makes is in no namespace, but in an XHTML document.
  createElement(name) {
    const local = String(name);
    if (!isValidElementName(local)) throw invalidName("createElement", local);
    return this._made(new XMLElement(local, this.contentType === "application/xhtml+xml" ? XHTML_NAMESPACE : null, null));
  }
  createElementNS(namespace, name) {
    const { ns, prefix } = validateAndExtract("createElementNS", namespace, name, "Document");
    return this._made(new XMLElement(String(name), ns, prefix));
  }
  createTextNode(data) { return this._made(new XMLText(String(data))); }
  createComment(data) { return this._made(new XMLComment(String(data))); }
  createCDATASection(data) {
    const text = String(data);
    if (text.includes("]]>")) {
      throw new DOMException("Failed to execute 'createCDATASection' on 'Document': String cannot contain ']]>' since that is the end delimiter of a CData section.", "InvalidCharacterError");
    }
    return this._made(new XMLCDATASection(text));
  }
  createProcessingInstruction(target, data) {
    const name = String(target), text = String(data);
    if (!isValidElementName(name) || text.includes("?>")) throw invalidName("createProcessingInstruction", name);
    return this._made(new XMLProcessingInstruction(name, text));
  }
  createDocumentFragment() { return this._made(new XMLFragment()); }
  importNode(node, deep = false) {
    if (!isXMLNode(node) || node.nodeType === DOCUMENT) {
      throw new DOMException("Failed to execute 'importNode' on 'Document': only a node of an XML document is supported here.", "NotSupportedError");
    }
    const copy = node.cloneNode(Boolean(deep));
    own(copy, this);
    return copy;
  }
  adoptNode(node) {
    if (!isXMLNode(node) || node.nodeType === DOCUMENT) {
      throw new DOMException("Failed to execute 'adoptNode' on 'Document': only a node of an XML document is supported here.", "NotSupportedError");
    }
    node.remove();
    own(node, this);
    return node;
  }
  getElementsByTagName(name) {
    const root = this.documentElement;
    if (!root) return collection([]);
    return collection((name === "*" || root.nodeName === name ? [root] : []).concat(root.getElementsByTagName(name)));
  }
  getElementById(id) {
    const find = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType !== ELEMENT) continue;
        if (child.getAttribute("id") === id) return child;
        const found = find(child);
        if (found) return found;
      }
      return null;
    };
    return find(this);
  }
}

Object.assign(XMLDocument.prototype, traversalMembers);
for (const [kind, name] of [[XMLDocument, "XMLDocument"], [XMLFragment, "DocumentFragment"], [XMLDocumentType, "DocumentType"],
  [XMLElement, "Element"], [XMLText, "Text"], [XMLCDATASection, "CDATASection"], [XMLComment, "Comment"],
  [XMLProcessingInstruction, "ProcessingInstruction"], [XMLAttr, "Attr"]]) {
  Object.defineProperty(kind.prototype, Symbol.toStringTag, { value: name, configurable: true });
}
for (const kind of [XMLDocument, XMLFragment, XMLElement]) install(kind, parentNodeMembers);
for (const kind of [XMLDocument, XMLElement]) install(kind, lookupMembers);

const isValidElementName = (name) => NAME_START.test(name[0] || "") && [...name].every((c) => NAME_CHAR.test(c));
const invalidName = (method, name) => new DOMException(`Failed to execute '${method}' on 'Document': '${name}' is not a valid name.`, "InvalidCharacterError");

/// DOMImplementation.createDocument (DOM 4.5.1).
export function createXMLDocument(namespace, qualifiedName, doctype) {
  const doc = new XMLDocument();
  const name = qualifiedName === null ? "" : String(qualifiedName);
  const root = name === "" ? null : doc.createElementNS(namespace, name);
  if (doctype) doc._append(doc._made(new XMLDocumentType(String(doctype.name), String(doctype.publicId), String(doctype.systemId))));
  if (root) doc._append(root);
  const ns = namespaceOf(namespace);
  doc.contentType = ns === XHTML_NAMESPACE ? "application/xhtml+xml" : ns === SVG_NAMESPACE ? "image/svg+xml" : "application/xml";
  return doc;
}

class XMLParseError extends Error {}

const NAME_START = /[A-Za-z_:À-￿]/;
const NAME_CHAR = /[-A-Za-z0-9_:.·À-￿]/;
const NAMED_ENTITIES = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

function decode(text, fail) {
  if (!text.includes("&")) return text;
  // One pass over the raw text: an '&' that does not begin a reference is an error, and what a reference decodes to is never
  // looked at again (`&amp;lt;` is the text "&lt;").
  return text.replace(/&(?:(#x[0-9A-Fa-f]+|#[0-9]+|[A-Za-z_][-A-Za-z0-9_.]*);)?/g, (whole, body) => {
    if (body === undefined) {
      fail("a bare '&' (write it as &amp;)");
      return whole;
    }
    if (body[0] === "#") {
      const code = body[1] === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!(code > 0 && code <= 0x10ffff) || (code >= 0xd800 && code < 0xe000)) fail(`the character reference ${whole} is not a character`);
      return String.fromCodePoint(code);
    }
    if (!(body in NAMED_ENTITIES)) fail(`the entity ${whole} is not defined`);
    return NAMED_ENTITIES[body];
  });
}

// Parse `source` into an XMLDocument, or throw XMLParseError saying where it stopped.
function parseXML(source) {
  const doc = new XMLDocument();
  let at = 0;
  const line = () => 1 + (source.slice(0, at).match(/\n/g) || []).length;
  const fail = (message) => { throw new XMLParseError(`${message} (line ${line()})`); };
  const startsWith = (s) => source.startsWith(s, at);
  const skipSpace = () => { while (at < source.length && /[ \t\r\n]/.test(source[at])) at += 1; };
  const readName = () => {
    if (!NAME_START.test(source[at] || "")) fail("a name was expected");
    const from = at;
    at += 1;
    while (at < source.length && NAME_CHAR.test(source[at])) at += 1;
    return source.slice(from, at);
  };
  const until = (terminator, what) => {
    const end = source.indexOf(terminator, at);
    if (end === -1) fail(`${what} is not closed`);
    const text = source.slice(at, end);
    at = end + terminator.length;
    return text;
  };

  if (source.charCodeAt(0) === 0xfeff) at = 1;
  const stack = [];                       // open elements
  const scopes = [{ xml: XML_NAMESPACE, xmlns: XMLNS_NAMESPACE }];
  let current = doc;
  let sawRoot = false;
  let rootClosed = false;

  if (startsWith("<?xml") && /[ \t\r\n?]/.test(source[at + 5] || "")) {
    const declaration = until("?>", "the XML declaration");
    const standalone = /standalone\s*=\s*["']yes["']/.exec(declaration);
    doc.xmlStandalone = !!standalone;
    const version = /version\s*=\s*["']([^"']*)["']/.exec(declaration);
    if (version) doc.xmlVersion = version[1];
  }

  while (at < source.length) {
    if (source[at] !== "<") {
      const end = source.indexOf("<", at);
      const raw = source.slice(at, end === -1 ? source.length : end);
      at = end === -1 ? source.length : end;
      if (!current || current === doc) {
        if (raw.trim() !== "") fail("text is not allowed outside the root element");
        continue;
      }
      if (raw.includes("]]>")) fail("']]>' is not allowed in text");
      current._append(Object.assign(new XMLText(decode(raw, fail)), { ownerDocument: doc }));
      continue;
    }
    if (startsWith("<!--")) {
      at += 4;
      const text = until("-->", "a comment");
      current._append(Object.assign(new XMLComment(text), { ownerDocument: doc }));
    } else if (startsWith("<![CDATA[")) {
      if (current === doc) fail("CDATA is not allowed outside the root element");
      at += 9;
      const text = until("]]>", "a CDATA section");
      current._append(Object.assign(new XMLCDATASection(text), { ownerDocument: doc }));
    } else if (startsWith("<?")) {
      at += 2;
      const target = readName();
      if (target.toLowerCase() === "xml") fail("the XML declaration must be first");
      const data = until("?>", "a processing instruction").replace(/^[ \t\r\n]+/, "");
      current._append(Object.assign(new XMLProcessingInstruction(target, data), { ownerDocument: doc }));
    } else if (startsWith("<!DOCTYPE")) {
      // Read to the matching '>' (an internal subset has [ ... ] of its own) and drop it.
      let depth = 0;
      while (at < source.length) {
        const c = source[at++];
        if (c === "[") depth += 1;
        else if (c === "]") depth -= 1;
        else if (c === ">" && depth <= 0) break;
      }
    } else if (startsWith("</")) {
      at += 2;
      const name = readName();
      skipSpace();
      if (source[at] !== ">") fail("an end tag was not closed");
      at += 1;
      const open = stack.pop();
      if (!open || open.nodeName !== name) fail(`the end tag </${name}> does not match ${open ? `<${open.nodeName}>` : "any open element"}`);
      scopes.pop();
      current = stack[stack.length - 1] || doc;
      if (!stack.length) rootClosed = true;
    } else {
      at += 1;
      const name = readName();
      if (rootClosed) fail("only one root element is allowed");
      const attributes = [];
      for (;;) {
        const before = at;
        skipSpace();
        if (source[at] === ">" || (source[at] === "/" && source[at + 1] === ">")) break;
        if (at === before) fail("a space was expected between attributes");
        const attrName = readName();
        skipSpace();
        if (source[at] !== "=") fail(`the attribute ${attrName} has no value`);
        at += 1;
        skipSpace();
        const quote = source[at];
        if (quote !== '"' && quote !== "'") fail(`the value of ${attrName} is not quoted`);
        at += 1;
        const end = source.indexOf(quote, at);
        if (end === -1) fail(`the value of ${attrName} is not closed`);
        const rawValue = source.slice(at, end);
        if (rawValue.includes("<")) fail(`the value of ${attrName} contains '<'`);
        at = end + 1;
        if (attributes.some((a) => a.name === attrName)) fail(`the attribute ${attrName} is repeated`);
        // Whitespace in a value is normalised to a space, as the specification has it, before entities are decoded.
        attributes.push({ name: attrName, value: decode(rawValue.replace(/[\t\r\n]/g, " "), fail) });
      }
      const scope = Object.create(scopes[scopes.length - 1]);
      for (const a of attributes) {
        if (a.name === "xmlns") scope[""] = a.value || null;
        else if (a.name.startsWith("xmlns:")) scope[a.name.slice(6)] = a.value;
      }
      const prefix = name.includes(":") ? name.slice(0, name.indexOf(":")) : "";
      const namespaceURI = prefix in scope ? scope[prefix] : (prefix ? fail(`the prefix ${prefix} is not declared`) : null);
      const element = new XMLElement(name, namespaceURI === undefined ? null : namespaceURI);
      element.ownerDocument = doc;
      for (const a of attributes) {
        const apfx = a.name.includes(":") ? a.name.slice(0, a.name.indexOf(":")) : "";
        const ans = a.name === "xmlns" || apfx === "xmlns" ? XMLNS_NAMESPACE : (apfx ? scope[apfx] : null);
        if (apfx && apfx !== "xmlns" && !(apfx in scope)) fail(`the prefix ${apfx} is not declared`);
        element.attributes.push(new XMLAttr(a.name, a.value, ans || null, element));
      }
      current._append(element);
      sawRoot = true;
      if (source[at] === "/") {
        at += 2;
        if (current === doc || !stack.length) rootClosed = true;
      } else {
        at += 1;
        stack.push(element);
        scopes.push(scope);
        current = element;
      }
    }
  }
  if (stack.length) fail(`<${stack[stack.length - 1].nodeName}> is not closed`);
  if (!sawRoot) fail("the document has no root element");
  return doc;
}

function parserErrorDocument(message) {
  const doc = new XMLDocument();
  const root = new XMLElement("parsererror", PARSER_ERROR_NAMESPACE);
  root.ownerDocument = doc;
  const text = Object.assign(new XMLText(message), { ownerDocument: doc });
  root._append(text);
  doc._append(root);
  return doc;
}

const XML_TYPES = new Set(["text/xml", "application/xml", "application/xhtml+xml", "image/svg+xml"]);

/// The XML `string` is, as a document, or null where it is not well-formed: what an XMLHttpRequest's document response is
/// when a browser's XML parser fails (DOMParser answers the same text with a `<parsererror>` document).
export function parseXMLDocument(string, mime = "text/xml") {
  let doc;
  try {
    doc = parseXML(String(string));
  } catch (error) {
    if (error instanceof XMLParseError) return null;
    throw error;
  }
  doc.contentType = mime;
  return doc;
}

export class DOMParser {
  parseFromString(string, type) {
    const mime = String(type).toLowerCase();
    if (!XML_TYPES.has(mime)) {
      if (mime === "text/html") {
        return parseHtmlDocument(String(string), createInertDocument());
      }
      throw new TypeError(`DOMParser.parseFromString: '${type}' is not a valid MIME type for parsing`);
    }
    let doc;
    try {
      doc = parseXML(String(string));
    } catch (error) {
      if (!(error instanceof XMLParseError)) throw error;
      doc = parserErrorDocument(error.message);
    }
    doc.contentType = mime;
    return doc;
  }
}

const escapeText = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (s) => escapeText(s).replace(/"/g, "&quot;");

// `scope` is what the elements above declare: prefix (or "" for the default) to namespace. An element or attribute in a
// namespace its prefix does not stand for there gets the declaration (DOM Parsing 3.2.1.1), under the prefix it has.
function serialize(node, scope = { "": null, xml: XML_NAMESPACE, xmlns: XMLNS_NAMESPACE }) {
  switch (node.nodeType) {
    case DOCUMENT: case FRAGMENT: return node.childNodes.map((child) => serialize(child, scope)).join("");
    case ELEMENT: {
      const inner = Object.assign({}, scope);
      let declared = "";
      const declare = (prefix, ns) => {
        inner[prefix] = ns;
        declared += ` xmlns${prefix && ":" + prefix}="${escapeAttribute(ns ?? "")}"`;
      };
      let written = node.attributes;
      for (const a of written) {
        if (a.name === "xmlns") inner[""] = a.value || null;
        else if (a.name.startsWith("xmlns:")) inner[a.name.slice(6)] = a.value;
      }
      const prefix = node.prefix || "";
      if ((inner[prefix] ?? null) !== node.namespaceURI) {
        const own = prefix ? `xmlns:${prefix}` : "xmlns";
        written = written.filter((a) => a.name !== own);
        declare(prefix, node.namespaceURI);
      }
      for (const a of written) if (a.prefix && (inner[a.prefix] ?? null) !== a.namespaceURI) declare(a.prefix, a.namespaceURI);
      const attributes = declared + written.map((a) => ` ${a.name}="${escapeAttribute(a.value)}"`).join("");
      if (!node.childNodes.length) return `<${node.nodeName}${attributes}/>`;
      return `<${node.nodeName}${attributes}>${node.childNodes.map((child) => serialize(child, inner)).join("")}</${node.nodeName}>`;
    }
    case DOCUMENT_TYPE: {
      const id = node.publicId ? ` PUBLIC "${node.publicId}"${node.systemId ? ` "${node.systemId}"` : ""}` : node.systemId ? ` SYSTEM "${node.systemId}"` : "";
      return `<!DOCTYPE ${node.name}${id}>`;
    }
    case TEXT: return escapeText(node.data);
    case CDATA: return `<![CDATA[${node.data}]]>`;
    case COMMENT: return `<!--${node.data}-->`;
    case PROCESSING_INSTRUCTION: return `<?${node.target}${node.data ? " " + node.data : ""}?>`;
    default: throw new TypeError("XMLSerializer.serializeToString: the argument is not a node this adapter built");
  }
}

export class XMLSerializer {
  serializeToString(node) {
    if (!node || typeof node.nodeType !== "number") throw new TypeError("XMLSerializer.serializeToString: parameter 1 is not of type 'Node'");
    return serialize(node);
  }
}
