// What DOM says of every node beside its tree: the constants, `isSameNode`, `isEqualNode`, `compareDocumentPosition`,
// `normalize` and `baseURI` (DOM 4.4). A node had a `nodeType` and the tree operations; a script that asked `node.nodeType ===
// Node.ELEMENT_NODE` -- how the jQuery family, Vue and the markup-walking libraries tell an element from text -- compared with
// `undefined`, and a library that put nodes in document order with `compareDocumentPosition` threw.

import { attributeValue } from "./own-attributes.js";
import { parentThroughShadow } from "./shadow-tree.js";
import { textJoined } from "./live-ranges.js";

export const NODE_CONSTANTS = {
  ELEMENT_NODE: 1,
  ATTRIBUTE_NODE: 2,
  TEXT_NODE: 3,
  CDATA_SECTION_NODE: 4,
  ENTITY_REFERENCE_NODE: 5,
  ENTITY_NODE: 6,
  PROCESSING_INSTRUCTION_NODE: 7,
  COMMENT_NODE: 8,
  DOCUMENT_NODE: 9,
  DOCUMENT_TYPE_NODE: 10,
  DOCUMENT_FRAGMENT_NODE: 11,
  NOTATION_NODE: 12,
  DOCUMENT_POSITION_DISCONNECTED: 1,
  DOCUMENT_POSITION_PRECEDING: 2,
  DOCUMENT_POSITION_FOLLOWING: 4,
  DOCUMENT_POSITION_CONTAINS: 8,
  DOCUMENT_POSITION_CONTAINED_BY: 16,
  DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC: 32,
};

// The node above `node` in the tree. The page's <html> is the document's child, which the adapter keeps beside the tree (the
// document reads it as `documentElement`), so it has no `parentNode` but this one.
export function treeParent(node) {
  if (node.parentNode) return node.parentNode;
  const document = globalThis.document;
  return document && node === document.documentElement ? document : null;
}

/// The root of the tree `node` is in (DOM's getRootNode): the document, where it is in the page, a ShadowRoot in a shadow tree
/// -- with `{ composed: true }` the root its outermost host has.
export function rootOfTree(node, options) {
  for (let up; (up = treeParent(node) || (options && options.composed ? parentThroughShadow(node) : null));) node = up;
  return node;
}

// The children of `node` as the tree has them: the document's is its <html>.
export function treeChildren(node) {
  if (node === globalThis.document) return node.documentElement ? [node.documentElement] : [];
  return Array.isArray(node.childNodes) ? node.childNodes : [];
}

// A number a node of a tree that has no document keeps, so two trees are ordered the same way every time they are compared
// (DOM: "the result is consistent, but arbitrary").
const orders = new WeakMap();
let nextOrder = 1;
const orderOf = (root) => {
  let order = orders.get(root);
  if (order === undefined) orders.set(root, order = nextOrder++);
  return order;
};

const attributesEqual = (a, b) => {
  const namesA = typeof a.getAttributeNames === "function" ? a.getAttributeNames() : [];
  const namesB = typeof b.getAttributeNames === "function" ? b.getAttributeNames() : [];
  if (namesA.length !== namesB.length) return false;
  for (const name of namesA) if (attributeValue(a, name) !== attributeValue(b, name)) return false;
  return true;
};

export const nodeMembers = {
  baseURI: {
    get() {
      const document = globalThis.document;
      return document ? document.baseURI : "about:blank";
    },
  },

  isSameNode: {
    value(other) { return this === (other === undefined ? null : other); },
  },

  // Whether two nodes are equal as markup (DOM 4.4): the same kind, the same name and namespace, the same attributes in any
  // order, the same data for text, and children that are equal in turn.
  isEqualNode: {
    value(other) {
      if (other === null || other === undefined || typeof other !== "object") return false;
      if (this === other) return true;
      if (this.nodeType !== other.nodeType) return false;
      switch (this.nodeType) {
        case 1:
          if ((this.namespaceURI || null) !== (other.namespaceURI || null) || this.localName !== other.localName) return false;
          if (!attributesEqual(this, other)) return false;
          break;
        case 3:
        case 4:
        case 7:
        case 8:
          if (this.data !== other.data) return false;
          break;
        default:
          break;
      }
      const mine = treeChildren(this);
      const theirs = treeChildren(other);
      if (mine.length !== theirs.length) return false;
      for (let i = 0; i < mine.length; i++) if (!mine[i].isEqualNode(theirs[i])) return false;
      return true;
    },
  },

  // Where `other` is, relative to this node, as a bit mask (DOM 4.4): disconnected, preceding, following, containing,
  // contained by. For two nodes of one tree it is tree order: an ancestor precedes and contains what is under it.
  compareDocumentPosition: {
    value(other) {
      if (this === other) return 0;
      const chain = (node) => { const out = []; for (let n = node; n; n = treeParent(n)) out.unshift(n); return out; };
      const mine = chain(this);
      const theirs = chain(other);
      if (mine[0] !== theirs[0]) {
        // Two trees: ordered, and told apart from the same tree's, by the tree.
        const following = orderOf(mine[0]) < orderOf(theirs[0]);
        return 1 | 32 | (following ? 4 : 2);
      }
      let depth = 0;
      while (depth < mine.length && depth < theirs.length && mine[depth] === theirs[depth]) depth++;
      if (depth === mine.length) return 16 | 4; // this contains `other`: it is contained by this, and follows it.
      if (depth === theirs.length) return 8 | 2; // `other` contains this.
      const siblings = treeChildren(mine[depth - 1]);
      return siblings.indexOf(mine[depth]) < siblings.indexOf(theirs[depth]) ? 4 : 2;
    },
  },

  // Puts the Text nodes under this one in the form a parser would give them (DOM 4.4): an empty one is removed, and a run of
  // them is the first with the data of the rest.
  normalize: {
    value() {
      for (let child = this.childNodes[0]; child;) {
        if (child.nodeType === 3) {
          const rest = [];
          for (let next = child.nextSibling; next && next.nodeType === 3; next = next.nextSibling) rest.push(next);
          let length = child.data.length;
          const more = rest.map((next) => next.data).join("");
          if (more !== "") child.appendData(more);
          for (const next of rest) {
            textJoined(child, length, next);
            length += next.data.length;
            this.removeChild(next);
          }
          if (length === 0) {
            const after = child.nextSibling;
            this.removeChild(child);
            child = after;
            continue;
          }
        } else if (child.nodeType === 1 && typeof child.normalize === "function") {
          child.normalize();
        }
        child = child.nextSibling;
      }
    },
  },
};

/// The members above on `Node` and its prototype: the constants, and the methods and `baseURI` the Document keeps its own of.
export function installNodeMembers(Node) {
  for (const [name, value] of Object.entries(NODE_CONSTANTS)) {
    for (const holder of [Node, Node.prototype]) Object.defineProperty(holder, name, { value, configurable: true });
  }
  for (const [name, descriptor] of Object.entries(nodeMembers)) {
    Object.defineProperty(Node.prototype, name, "value" in descriptor ? { configurable: true, writable: true, ...descriptor } : { configurable: true, ...descriptor });
  }
}
