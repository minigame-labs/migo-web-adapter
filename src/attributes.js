// `element.attributes` (a NamedNodeMap of Attr nodes), `getAttributeNode`, `setAttributeNode`, `removeAttributeNode`,
// and `document.createAttribute` (DOM 4.9.1-4.9.2).
//
// Libraries walk an element's attributes rather than ask for one by name: Ace, the editor Spector.js bundles -- and
// Phaser 4's dev build bundles Spector.js -- reads each <script>'s `attributes.length` for its data-ace-* options while
// it loads, and with no `attributes` it threw "Cannot read properties of undefined (reading 'length')", so the build
// never defined `Phaser` and no example ran.
//
// The attributes are what getAttribute answers for: an element's set attributes, and its `id` and `class` when they
// were set as properties (as a browser reflects them). An Attr is one per element and name, so `attributes[0] ===
// attributes[0]`, and reads and writes its element's attribute while it is attached; the map is live.
//
// The namespaced forms (setAttributeNS, getAttributeNS, hasAttributeNS, removeAttributeNS: DOM 4.9) are here too. An
// attribute is kept under its qualified name, as setAttribute keeps it, lower-cased; one set with a namespace or a prefix
// has the namespace, prefix and local name kept beside it, which is what `attr.namespaceURI`, `prefix` and `localName`
// answer and what getAttributeNS looks it up by. Cesium's toolbar builds its SVG buttons with
// `svg.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", ...)`, and the Viewer's constructor threw on it.
// Two attributes of one qualified name and different namespaces are one here, the second setting the first's value.

import { attributeValue, removeAttributeValue, setAttributeValue } from "./own-attributes.js";
import DOMException from "./dom-exception.js";

const INDEX = /^(?:0|[1-9]\d*)$/;

const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";
const XMLNS_NAMESPACE = "http://www.w3.org/2000/xmlns/";

// element -> Map(key -> { namespaceURI, prefix, localName }): the attributes set with a namespace or a prefix.
const namespaced = new WeakMap();

function recordOf(element, key) {
  const records = element && namespaced.get(element);
  return (records && records.get(key)) || null;
}

/// An attribute's key leaves the namespace records with it (removeAttribute calls this).
export function forgetAttributeNamespace(element, name) {
  const records = namespaced.get(element);
  if (records) records.delete(String(name).toLowerCase());
}

/// A copy of `from`'s namespaced attributes on `to` (cloneNode): the values are already there.
export function copyAttributeNamespaces(from, to) {
  const records = namespaced.get(from);
  if (records) namespaced.set(to, new Map(records));
}

/// DOM's name rules, as the standard has had them since 2025 and Chromium 159 applies them: a valid attribute local name
/// is not empty and holds no ASCII whitespace, NULL, "/", "=" or ">"; a valid namespace prefix the same but for "=".
/// They were XML's Name production, which refused "1a", "-a", "a<b" and "a:b:c" a browser takes.
export const isValidAttributeLocalName = (name) => name !== "" && !/[\t\n\f\r \0/=>]/.test(name);
const isValidNamespacePrefix = (prefix) => prefix !== "" && !/[\t\n\f\r \0/>]/.test(prefix);

/// DOM's "validate and extract" for an attribute: the namespace (null for none), prefix and local name of a qualified
/// name -- the prefix is what comes before its first ":" -- or a DOMException.
export function validateAndExtract(method, namespace, qualifiedName, interfaceName = "Element") {
  const ns = namespace === null || namespace === undefined || namespace === "" ? null : String(namespace);
  const name = String(qualifiedName);
  const fail = (message, type) => new DOMException(`Failed to execute '${method}' on '${interfaceName}': ${message}`, type);
  const colon = name.indexOf(":");
  const prefix = colon === -1 ? null : name.slice(0, colon);
  const local = colon === -1 ? name : name.slice(colon + 1);
  if ((prefix !== null && !isValidNamespacePrefix(prefix)) || !isValidAttributeLocalName(local)) {
    throw fail(`'${name}' is not a valid ${interfaceName === "Element" ? "attribute " : ""}name.`, "InvalidCharacterError");
  }
  if (prefix !== null && ns === null) throw fail("The namespace provided is null, and the name has a prefix.", "NamespaceError");
  if (prefix === "xml" && ns !== XML_NAMESPACE) throw fail("The 'xml' prefix is not in the XML namespace.", "NamespaceError");
  if ((name === "xmlns" || prefix === "xmlns") && ns !== XMLNS_NAMESPACE) {
    throw fail("The 'xmlns' name is not in the XMLNS namespace.", "NamespaceError");
  }
  if (ns === XMLNS_NAMESPACE && name !== "xmlns" && prefix !== "xmlns") {
    throw fail("The XMLNS namespace is for 'xmlns' attributes only.", "NamespaceError");
  }
  return { ns, prefix, local };
}

/// The key of `element`'s attribute in namespace `ns` (null for none) with local name `local`, null when it has none.
function keyFor(element, ns, local) {
  const want = String(local).toLowerCase();
  for (const key of namesOf(element)) {
    const record = recordOf(element, key);
    if ((record ? record.namespaceURI : null) === ns && (record ? record.localName : key) === want) return key;
  }
  return null;
}

/// setAttributeNS: an attribute of that namespace and local name has its value set, else one is made as `qualifiedName`.
export function setAttributeNS(element, namespace, qualifiedName, value) {
  const { ns, prefix, local } = validateAndExtract("setAttributeNS", namespace, qualifiedName);
  const existing = keyFor(element, ns, local);
  if (existing !== null) {
    setAttributeValue(element, existing, value);
    return;
  }
  const key = String(qualifiedName).toLowerCase();
  setAttributeValue(element, key, value);
  if (ns !== null || prefix !== null) {
    let records = namespaced.get(element);
    if (!records) namespaced.set(element, (records = new Map()));
    records.set(key, { namespaceURI: ns, prefix, localName: local.toLowerCase() });
  }
}

export function getAttributeNS(element, namespace, localName) {
  const ns = namespace === null || namespace === undefined || namespace === "" ? null : String(namespace);
  const key = keyFor(element, ns, localName);
  return key === null ? null : attributeValue(element, key);
}

export function hasAttributeNS(element, namespace, localName) {
  const ns = namespace === null || namespace === undefined || namespace === "" ? null : String(namespace);
  return keyFor(element, ns, localName) !== null;
}

export function removeAttributeNS(element, namespace, localName) {
  const ns = namespace === null || namespace === undefined || namespace === "" ? null : String(namespace);
  const key = keyFor(element, ns, localName);
  if (key !== null) removeAttributeValue(element, key);
}

/// An element's attribute names, in the order the map lists them; `style` last when only a change through the element's
/// style made it (Chromium writes that attribute when it is read, after the ones set before).
export function attributeNames(element) {
  const names = element._attrs ? [...element._attrs.keys()] : [];
  for (const reflected of ["class", "id"]) {
    if (!names.includes(reflected) && attributeValue(element, reflected) !== null) names.unshift(reflected);
  }
  if (!names.includes("style") && typeof element.getAttribute === "function" && attributeValue(element, "style") !== null) {
    names.push("style");
  }
  return names;
}

/// The names an element answers getAttributeNames with: the runtime's canvas and image keep theirs themselves.
export function namesOf(element) {
  return typeof element.getAttributeNames === "function" ? element.getAttributeNames() : attributeNames(element);
}

export class Attr {
  constructor(name, element = null, value = "") {
    this._name = String(name);
    this._element = element;
    this._value = String(value);
  }

  get name() { return this._name; }
  get localName() { const record = recordOf(this._element, this._name); return record ? record.localName : this._name; }
  get nodeName() { return this._name; }
  get namespaceURI() { const record = recordOf(this._element, this._name); return record ? record.namespaceURI : null; }
  get prefix() { const record = recordOf(this._element, this._name); return record ? record.prefix : null; }
  get ownerElement() { return this._element; }
  get specified() { return true; }
  get nodeType() { return 2; }

  get value() {
    if (!this._element) return this._value;
    const value = attributeValue(this._element, this._name);
    return value === null || value === undefined ? "" : String(value);
  }

  set value(value) {
    if (this._element) setAttributeValue(this._element, this._name, value);
    else this._value = String(value);
  }

  get nodeValue() { return this.value; }
  set nodeValue(value) { this.value = value; }
  get textContent() { return this.value; }
  set textContent(value) { this.value = value; }
  get [Symbol.toStringTag]() { return "Attr"; }
}

// An attribute of the page's kind; `instanceof Attr` answers for an XML document's too (xml-interfaces.js).
const isPageAttr = (attr) => Function.prototype[Symbol.hasInstance].call(Attr, attr);

/// The Attr of an element's attribute `name`, made once; null when it has no such attribute.
export function attributeNode(element, name) {
  const key = String(name).toLowerCase();
  if (attributeValue(element, key) === null) return null;
  const nodes = element._attrNodes || (element._attrNodes = new Map());
  let node = nodes.get(key);
  if (!node) {
    node = new Attr(key, element);
    nodes.set(key, node);
  }
  return node;
}

/// Attach `attr` to `element` (setAttributeNode): its value becomes the element's attribute, and the Attr it replaced
/// is returned, detached, holding the value it had.
export function setAttributeNode(element, attr, method = "setAttributeNode") {
  if (!isPageAttr(attr)) {
    throw new TypeError(`Failed to execute '${method}' on 'Element': parameter 1 is not of type 'Attr'.`);
  }
  if (attr._element && attr._element !== element) {
    throw new DOMException(`Failed to execute '${method}' on 'Element': The node provided is an attribute node that is already an attribute of another Element; attribute nodes must be explicitly cloned.`, "InUseAttributeError");
  }
  const key = attr.name.toLowerCase();
  const old = attributeNode(element, key);
  if (old === attr) return attr;
  const value = attr.value;
  if (old) detach(element, old);
  attr._element = element;
  (element._attrNodes || (element._attrNodes = new Map())).set(key, attr);
  setAttributeValue(element, key, value);
  return old;
}

function detach(element, attr) {
  attr._value = attr.value;
  attr._element = null;
  if (element._attrNodes) element._attrNodes.delete(attr.name.toLowerCase());
}

/// The Attr of attribute `name` leaves its element, holding `value` (removeAttribute calls this before it removes it).
export function forgetAttributeNode(element, name, value) {
  const node = element._attrNodes && element._attrNodes.get(String(name).toLowerCase());
  if (!node) return;
  node._value = value === null || value === undefined ? "" : String(value);
  node._element = null;
  element._attrNodes.delete(node.name.toLowerCase());
}

/// Remove `attr` from `element` (removeAttributeNode): it is returned detached, holding its value.
export function removeAttributeNode(element, attr, method = "removeAttributeNode") {
  if (!isPageAttr(attr) || attr._element !== element) {
    throw new DOMException(`Failed to execute '${method}' on 'Element': The node provided is owned by another element.`, "NotFoundError");
  }
  const key = attr.name.toLowerCase();
  detach(element, attr);
  removeAttributeValue(element, key);
  return attr;
}

/// An element's attributes as a NamedNodeMap: live, read by index, by name, and iterated.
// What the map `target` has for the property `key` (DOM 4.9.1): the attribute at an index, or by its name where the interface has
// nothing of that name -- `div.attributes.onfocusin`, which jQuery 1.9 reads as it loads: undefined, it threw, and every page
// built on it stopped at its first script. Null for any other key.
function attributeAt(target, key) {
  if (typeof key !== "string") return null;
  if (INDEX.test(key)) return target.item(Number(key));
  if (key in NamedNodeMap.prototype) return null;
  return attributeNode(target._element, key);
}

export class NamedNodeMap {
  constructor(element) {
    this._element = element;
    return new Proxy(this, {
      get(target, key) {
        const attr = attributeAt(target, key);
        return attr === null ? Reflect.get(target, key, target) : attr;
      },
      has(target, key) { return attributeAt(target, key) !== null || Reflect.has(target, key); },
      // An index is enumerable and a name is not ([LegacyUnenumerableNamedProperties]).
      getOwnPropertyDescriptor(target, key) {
        const attr = attributeAt(target, key);
        return attr === null ? undefined : { value: attr, writable: false, enumerable: INDEX.test(key), configurable: true };
      },
      ownKeys(target) {
        const names = namesOf(target._element);
        return [...new Set([...names.map((_, i) => String(i)), ...names.filter((name) => attributeAt(target, name) !== null)])];
      },
    });
  }

  get length() { return namesOf(this._element).length; }

  item(index) {
    const name = namesOf(this._element)[index >>> 0];
    return name === undefined ? null : attributeNode(this._element, name);
  }

  getNamedItem(name) { return attributeNode(this._element, name); }
  getNamedItemNS(namespace, localName) {
    const ns = namespace === null || namespace === undefined || namespace === "" ? null : String(namespace);
    const key = keyFor(this._element, ns, localName);
    return key === null ? null : attributeNode(this._element, key);
  }
  setNamedItem(attr) { return setAttributeNode(this._element, attr, "setNamedItem"); }
  setNamedItemNS(attr) { return setAttributeNode(this._element, attr, "setNamedItemNS"); }

  removeNamedItem(name) {
    const attr = attributeNode(this._element, name);
    if (!attr) {
      throw new DOMException(`Failed to execute 'removeNamedItem' on 'NamedNodeMap': No item with name '${name}' was found.`, "NotFoundError");
    }
    return removeAttributeNode(this._element, attr, "removeNamedItem");
  }

  *[Symbol.iterator]() {
    for (const name of namesOf(this._element)) yield attributeNode(this._element, name);
  }

  get [Symbol.toStringTag]() { return "NamedNodeMap"; }
}
