// NodeFilter, NodeIterator and TreeWalker (DOM 6): `document.createNodeIterator(root, whatToShow, filter)` and
// `createTreeWalker`. DOMPurify, which Cesium bundles, walks what it sanitizes with a NodeIterator and takes nodes out as it
// goes, so an iterator is told of a removal (`nodesRemoved`) and goes on from beside what was removed.
//
// They read only `childNodes` and `parentNode`, so they walk the page's nodes and a parsed XML document's alike.

import DOMException from "./dom-exception.js";

export class NodeFilter {
  constructor() { throw new TypeError("Illegal constructor"); }
}
for (const [name, value] of Object.entries({
  FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3,
  SHOW_ALL: 0xffffffff, SHOW_ELEMENT: 0x1, SHOW_ATTRIBUTE: 0x2, SHOW_TEXT: 0x4, SHOW_CDATA_SECTION: 0x8,
  SHOW_ENTITY_REFERENCE: 0x10, SHOW_ENTITY: 0x20, SHOW_PROCESSING_INSTRUCTION: 0x40, SHOW_COMMENT: 0x80,
  SHOW_DOCUMENT: 0x100, SHOW_DOCUMENT_TYPE: 0x200, SHOW_DOCUMENT_FRAGMENT: 0x400, SHOW_NOTATION: 0x800,
})) Object.defineProperty(NodeFilter, name, { value, enumerable: true });

const ACCEPT = 1, REJECT = 2, SKIP = 3;
const CREATE = Symbol("traversal");

const childrenOf = (node) => node.childNodes || [];
const firstChild = (node) => childrenOf(node)[0] || null;
const lastChild = (node) => { const c = childrenOf(node); return c[c.length - 1] || null; };
function sibling(node, step) {
  const parent = node.parentNode;
  if (!parent) return null;
  const siblings = childrenOf(parent);
  return siblings[Array.prototype.indexOf.call(siblings, node) + step] || null;
}
function contains(ancestor, node) {
  for (let n = node; n; n = n.parentNode) if (n === ancestor) return true;
  return false;
}
// The first node after `node` and all it holds, in tree order, within `root`.
function after(node, root) {
  for (let n = node; n && n !== root; n = n.parentNode) {
    const next = sibling(n, 1);
    if (next) return next;
  }
  return null;
}
function lastWithin(node) {
  let n = node;
  for (let last = lastChild(n); last; last = lastChild(n)) n = last;
  return n;
}

class Traversal {
  #filtering = false;

  constructor(token, root, whatToShow, filter) {
    if (token !== CREATE) throw new TypeError("Illegal constructor");
    Object.defineProperties(this, {
      root: { value: root, enumerable: true },
      whatToShow: { value: whatToShow, enumerable: true },
      filter: { value: filter, enumerable: true },
    });
  }

  // DOM 6, "filter": a filter that walks its own traversal is refused.
  _accepts(node) {
    if (this.#filtering) throw new DOMException("Failed to execute 'acceptNode' on 'NodeFilter': the filter is already running.", "InvalidStateError");
    if (((this.whatToShow >>> (node.nodeType - 1)) & 1) === 0) return SKIP;
    const filter = this.filter;
    if (filter === null) return ACCEPT;
    this.#filtering = true;
    try {
      return Number(typeof filter === "function" ? filter(node) : filter.acceptNode(node)) & 0xffff;
    } finally {
      this.#filtering = false;
    }
  }
}

// The iterators there are, for `nodesRemoved`; one a page has dropped leaves with its next removal.
const iterators = new Set();

export class NodeIterator extends Traversal {
  #reference;
  #before = true;

  constructor(token, root, whatToShow, filter) {
    super(token, root, whatToShow, filter);
    this.#reference = root;
    iterators.add(new WeakRef(this));
  }

  get referenceNode() { return this.#reference; }
  get pointerBeforeReferenceNode() { return this.#before; }

  nextNode() {
    let node = this.#reference, before = this.#before;
    for (;;) {
      if (before) before = false;
      else {
        node = firstChild(node) || after(node, this.root);
        if (!node) return null;
      }
      if (this._accepts(node) === ACCEPT) break;
    }
    this.#reference = node;
    this.#before = false;
    return node;
  }

  previousNode() {
    let node = this.#reference, before = this.#before;
    for (;;) {
      if (!before) before = true;
      else {
        if (node === this.root) return null;
        const previous = sibling(node, -1);
        node = previous ? lastWithin(previous) : node.parentNode;
        if (!node) return null;
      }
      if (this._accepts(node) === ACCEPT) break;
    }
    this.#reference = node;
    this.#before = true;
    return node;
  }

  // Does nothing (DOM 6.1): there for content written before iterators were collected.
  detach() {}

  // DOM 6.1, the pre-removing steps, for `node`, which was in `parent` between `previous` and `next`.
  _removed(node, parent, previous, next) {
    if (!contains(node, this.#reference) || !contains(this.root, parent)) return;
    if (this.#before) {
      const following = next || after(parent, this.root);
      if (following) { this.#reference = following; return; }
      this.#before = false;
    }
    this.#reference = previous ? lastWithin(previous) : parent;
  }
}

/// `removed`, which were `parent`'s children between `previous` and `next`, are out of the tree.
export function nodesRemoved(parent, removed, previous, next) {
  if (iterators.size === 0) return;
  for (const ref of iterators) {
    const iterator = ref.deref();
    if (!iterator) { iterators.delete(ref); continue; }
    for (const node of removed) iterator._removed(node, parent, previous, next);
  }
}

export class TreeWalker extends Traversal {
  #current;

  constructor(token, root, whatToShow, filter) {
    super(token, root, whatToShow, filter);
    this.#current = root;
  }

  get currentNode() { return this.#current; }
  set currentNode(node) {
    if (!node || typeof node.nodeType !== "number") {
      throw new TypeError("Failed to set the 'currentNode' property on 'TreeWalker': Failed to convert value to 'Node'.");
    }
    this.#current = node;
  }

  parentNode() {
    let node = this.#current;
    while (node && node !== this.root) {
      node = node.parentNode;
      if (node && this._accepts(node) === ACCEPT) return (this.#current = node);
    }
    return null;
  }

  firstChild() { return this.#child(firstChild, 1); }
  lastChild() { return this.#child(lastChild, -1); }
  nextSibling() { return this.#sibling(firstChild, 1); }
  previousSibling() { return this.#sibling(lastChild, -1); }

  nextNode() {
    let node = this.#current, result = ACCEPT;
    for (;;) {
      const child = result === REJECT ? null : firstChild(node);
      node = child || after(node, this.root);
      if (!node) return null;
      result = this._accepts(node);
      if (result === ACCEPT) return (this.#current = node);
    }
  }

  previousNode() {
    let node = this.#current;
    while (node !== this.root) {
      let previous = sibling(node, -1);
      while (previous) {
        node = previous;
        let result = this._accepts(node);
        while (result !== REJECT && lastChild(node)) {
          node = lastChild(node);
          result = this._accepts(node);
        }
        if (result === ACCEPT) return (this.#current = node);
        previous = sibling(node, -1);
      }
      if (node === this.root || !node.parentNode) return null;
      node = node.parentNode;
      if (this._accepts(node) === ACCEPT) return (this.#current = node);
    }
    return null;
  }

  // DOM 6.2, "traverse children": the first in the direction of `step` that is accepted, a skipped one's children in its place.
  #child(end, step) {
    let node = end(this.#current);
    while (node) {
      const result = this._accepts(node);
      if (result === ACCEPT) return (this.#current = node);
      if (result === SKIP && end(node)) { node = end(node); continue; }
      for (;;) {
        const next = sibling(node, step);
        if (next) { node = next; break; }
        const parent = node.parentNode;
        if (!parent || parent === this.root || parent === this.#current) return null;
        node = parent;
      }
    }
    return null;
  }

  // DOM 6.2, "traverse siblings".
  #sibling(end, step) {
    let node = this.#current;
    if (node === this.root) return null;
    for (;;) {
      let next = sibling(node, step);
      while (next) {
        node = next;
        const result = this._accepts(node);
        if (result === ACCEPT) return (this.#current = node);
        next = result === REJECT ? null : end(node);
        if (!next) next = sibling(node, step);
      }
      node = node.parentNode;
      if (!node || node === this.root || this._accepts(node) === ACCEPT) return null;
    }
  }
}

function make(Kind, method, args) {
  const [root, whatToShow = 0xffffffff, filter = null] = args;
  if (!root || typeof root.nodeType !== "number") {
    throw new TypeError(`Failed to execute '${method}' on 'Document': parameter 1 is not of type 'Node'.`);
  }
  if (filter !== null && typeof filter !== "function" && typeof filter !== "object") {
    throw new TypeError(`Failed to execute '${method}' on 'Document': parameter 3 is not of type 'NodeFilter'.`);
  }
  return new Kind(CREATE, root, Number(whatToShow) >>> 0, filter);
}

/// The two methods, for every kind of document.
export const traversalMembers = {
  createNodeIterator(...args) { return make(NodeIterator, "createNodeIterator", args); },
  createTreeWalker(...args) { return make(TreeWalker, "createTreeWalker", args); },
};
