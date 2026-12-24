// HTMLCollection (DOM 4.2.10): the live, ordered list of elements `element.children` answers. It is not an array: it has
// `length`, `item(index)`, `namedItem(name)`, an iterator and indexed and named properties (`children[0]`,
// `children.menu` -- the child whose id or name is "menu"), and it follows its parent as the parent changes, so a page
// that holds on to `parent.children` and reads it after appending sees the new child. A child list that held every
// node, text included, answered `children[0]` with the whitespace before the first tag, and `children.length` with the
// number of nodes.

import { attributeValue } from "./own-attributes.js";

const CREATE = Symbol("create an HTMLCollection");
// The function that gives each collection its elements, read at every access.
const sources = new WeakMap();

const elementsOf = (collection, method) => {
  const source = sources.get(collection);
  if (source === undefined) throw new TypeError(`Failed to execute '${method}' on 'HTMLCollection': Illegal invocation`);
  return source();
};

const isIndex = (name) => typeof name === "string" && /^(0|[1-9][0-9]*)$/.test(name) && Number(name) < 4294967295;
const nameOf = (element, attribute) => (typeof element.getAttribute === "function" ? attributeValue(element, attribute) : null);
const named = (elements, wanted) => {
  if (wanted === "") return null;
  for (const element of elements) {
    if (element.id === wanted) return element;
  }
  for (const element of elements) {
    if (nameOf(element, "name") === wanted) return element;
  }
  return null;
};

export class HTMLCollection {
  constructor(token, source) {
    if (token !== CREATE) throw new TypeError("Illegal constructor");
    sources.set(this, source);
  }

  get length() {
    return elementsOf(this, "length").length;
  }

  item(index) {
    if (arguments.length < 1) throw new TypeError("Failed to execute 'item' on 'HTMLCollection': 1 argument required, but only 0 present.");
    return elementsOf(this, "item")[index >>> 0] ?? null;
  }

  namedItem(name) {
    if (arguments.length < 1) throw new TypeError("Failed to execute 'namedItem' on 'HTMLCollection': 1 argument required, but only 0 present.");
    return this._named(String(name));
  }

  // What the name `name` answers, as namedItem and a named property give it: here an element or null; a kind of
  // collection may answer a list (a form's controls, RadioNodeList).
  _named(name) {
    return named(elementsOf(this, "namedItem"), name);
  }

  [Symbol.iterator]() {
    return elementsOf(this, "Symbol.iterator")[Symbol.iterator]();
  }
}
Object.defineProperty(HTMLCollection.prototype, Symbol.toStringTag, { value: "HTMLCollection", configurable: true });

// Indexed properties are the elements; named ones, for a name the collection's members do not have, are the elements by id
// or name, listed but not enumerable, as WebIDL has them.
const handler = {
  get(target, name, receiver) {
    if (isIndex(name)) return sources.get(target)()[Number(name)];
    if (typeof name === "string" && !(name in target)) {
      const found = target._named(name);
      if (found !== null) return found;
    }
    return Reflect.get(target, name, receiver);
  },
  has(target, name) {
    if (isIndex(name)) return Number(name) < sources.get(target)().length;
    return name in target || (typeof name === "string" && target._named(name) !== null);
  },
  set(target, name, value, receiver) {
    // An indexed or named property of a collection cannot be assigned (quietly, as a sloppy-mode script has it).
    if (isIndex(name)) return false;
    return Reflect.set(target, name, value, receiver);
  },
  deleteProperty(target, name) {
    if (isIndex(name)) return Number(name) >= sources.get(target)().length;
    return Reflect.deleteProperty(target, name);
  },
  ownKeys(target) {
    const elements = sources.get(target)();
    const keys = elements.map((_, index) => String(index));
    for (const element of elements) {
      for (const candidate of [element.id, nameOf(element, "name")]) {
        if (typeof candidate === "string" && candidate !== "" && !isIndex(candidate) && !keys.includes(candidate)) keys.push(candidate);
      }
    }
    return [...keys, ...Reflect.ownKeys(target)];
  },
  getOwnPropertyDescriptor(target, name) {
    if (isIndex(name)) {
      const element = sources.get(target)()[Number(name)];
      return element === undefined ? undefined : { value: element, writable: false, enumerable: true, configurable: true };
    }
    if (typeof name === "string" && !Reflect.getOwnPropertyDescriptor(target, name)) {
      const found = target._named(name);
      if (found !== null) return { value: found, writable: false, enumerable: false, configurable: true };
    }
    return Reflect.getOwnPropertyDescriptor(target, name);
  },
  defineProperty() {
    return false;
  },
};

// A collection over `source`, which answers the current elements each time it is called; `Kind` is the interface it is
// (HTMLCollection, or one that extends it, as HTMLOptionsCollection does).
export function htmlCollection(source, Kind = HTMLCollection) {
  const target = new Kind(CREATE, source);
  const collection = new Proxy(target, handler);
  sources.set(collection, source);
  return collection;
}
