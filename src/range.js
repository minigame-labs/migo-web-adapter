// Range and StaticRange (DOM 5): two places in a tree and what is between them -- `document.createRange()`, `new Range()`.
// Pages make one to turn markup into nodes (`createContextualFragment`), to select an element's text for a copy button, and
// to measure or take out a run of nodes. A range stays where it was while the tree changes under it (live-ranges.js).
//
// The adapter lays out no text, so the box of a Text node is the box of the element it is in.

import { DocumentFragment, clientRects } from "./element.js";
import { domRect, domRectList } from "./dom-rect.js";
import DOMException from "./dom-exception.js";
import { followTree } from "./live-ranges.js";
import { parseHtmlFragment } from "./html-fragment.js";
import { rootOfTree, treeChildren, treeParent } from "./node-members.js";

const isNode = (value) => value !== null && typeof value === "object" && typeof value.nodeType === "number";
// Text, CDATASection, ProcessingInstruction and Comment hold a string; their length is its.
const holdsData = (node) => node.nodeType === 3 || node.nodeType === 4 || node.nodeType === 7 || node.nodeType === 8;
const isText = (node) => node.nodeType === 3 || node.nodeType === 4;
export const lengthOfNode = (node) => (node.nodeType === 10 ? 0 : holdsData(node) ? node.data.length : treeChildren(node).length);
const indexOf = (node) => treeChildren(treeParent(node)).indexOf(node);
const holds = (ancestor, node) => { for (let n = node; n; n = treeParent(n)) if (n === ancestor) return true; return false; };
const next = (node, root) => {
  const first = treeChildren(node)[0];
  if (first) return first;
  return nextBeside(node, root);
};
const nextBeside = (node, root) => {
  for (let n = node; n && n !== root; n = treeParent(n)) {
    const parent = treeParent(n);
    const sibling = parent && treeChildren(parent)[indexOf(n) + 1];
    if (sibling) return sibling;
  }
  return null;
};

// DOM 5.2: the position of one boundary point against another of the same tree: -1 before, 0 equal, 1 after.
export function comparePoints(nodeA, offsetA, nodeB, offsetB) {
  if (nodeA === nodeB) return Math.sign(offsetA - offsetB);
  const chain = (node) => { const out = []; for (let n = node; n; n = treeParent(n)) out.unshift(n); return out; };
  const a = chain(nodeA), b = chain(nodeB);
  let depth = 0;
  while (depth < a.length && depth < b.length && a[depth] === b[depth]) depth++;
  // One of them is above the other: the point in the upper one is before the child the lower one is in, or after it.
  if (depth === a.length) return indexOf(b[depth]) < offsetA ? 1 : -1;
  if (depth === b.length) return indexOf(a[depth]) < offsetB ? -1 : 1;
  return Math.sign(indexOf(a[depth]) - indexOf(b[depth]));
}

const refuse = (method, message, name, on = "Range") => new DOMException(`Failed to execute '${method}' on '${on}': ${message}`, name);
function checkNode(value, method, on = "Range") {
  if (!isNode(value)) throw new TypeError(`Failed to execute '${method}' on '${on}': parameter 1 is not of type 'Node'.`);
}
const unsignedLong = (value) => Number(value) >>> 0;
/// `offset` as a place in `node`, or the exception `method` throws for one it does not have.
export function checkOffset(node, offset, method, on = "Range") {
  const at = unsignedLong(offset);
  if (node.nodeType === 10) throw refuse(method, "The node provided is of type '" + node.nodeName + "'.", "InvalidNodeTypeError", on);
  if (at > lengthOfNode(node)) {
    throw refuse(method, holdsData(node) ? `The offset ${at} is larger than the node's length (${lengthOfNode(node)}).` : at > 0x7fffffff ? `The offset ${at} is invalid.` : `There is no child at offset ${at}.`, "IndexSizeError", on);
  }
  return at;
}

const MAKE = Symbol("range");

export class AbstractRange {
  #start;
  #end;
  constructor(token, start, end) {
    if (token !== MAKE) throw new TypeError("Failed to construct 'AbstractRange': Illegal constructor");
    this.#start = start;
    this.#end = end;
  }
  get startContainer() { return this.#start[0]; }
  get startOffset() { return this.#start[1]; }
  get endContainer() { return this.#end[0]; }
  get endOffset() { return this.#end[1]; }
  get collapsed() { return this.#start[0] === this.#end[0] && this.#start[1] === this.#end[1]; }
}
Object.defineProperty(AbstractRange.prototype, Symbol.toStringTag, { value: "AbstractRange", configurable: true });

// Two places as they were given, that follow nothing.
export class StaticRange extends AbstractRange {
  constructor(init) {
    if (init === null || typeof init !== "object") throw new TypeError("Failed to construct 'StaticRange': 1 argument required, but only 0 present.");
    for (const name of ["endContainer", "endOffset", "startContainer", "startOffset"]) {
      if (init[name] === undefined) throw new TypeError(`Failed to construct 'StaticRange': Failed to read the '${name}' property from 'StaticRangeInit': Required member is undefined.`);
    }
    for (const node of [init.startContainer, init.endContainer]) {
      if (!isNode(node)) throw new TypeError("Failed to construct 'StaticRange': Failed to read the 'startContainer' property from 'StaticRangeInit': Failed to convert value to 'Node'.");
      if (node.nodeType === 10 || node.nodeType === 2) throw new DOMException("Failed to construct 'StaticRange': Neither startContainer nor endContainer can be a DocumentType or Attribute node.", "InvalidNodeTypeError");
    }
    super(MAKE, [init.startContainer, unsignedLong(init.startOffset)], [init.endContainer, unsignedLong(init.endOffset)]);
  }
}
Object.defineProperty(StaticRange.prototype, Symbol.toStringTag, { value: "StaticRange", configurable: true });

export class Range extends AbstractRange {
  #points;
  #watcher = null;

  constructor() {
    const document = globalThis.document;
    const start = [document, 0], end = [document, 0];
    super(MAKE, start, end);
    this.#points = [start, end];
    followTree(this);
  }

  // The tree's changes move the two places (live-ranges.js); a selection hears that its range moved.
  _boundaries() { return this.#points; }
  _moved() { if (this.#watcher) this.#watcher(); }
  _watch(watcher) { this.#watcher = watcher; }

  get commonAncestorContainer() {
    let node = this.startContainer;
    while (!holds(node, this.endContainer)) node = treeParent(node);
    return node;
  }

  // DOM 5.5, "set the start or end": the other place comes along when it would be on the wrong side, or in another tree.
  #set(which, node, offset) {
    const point = this.#points[which], other = this.#points[1 - which];
    point[0] = node;
    point[1] = offset;
    if (rootOfTree(node) !== rootOfTree(other[0]) || comparePoints(node, offset, other[0], other[1]) === (which === 0 ? 1 : -1)) {
      other[0] = node;
      other[1] = offset;
    }
    this._moved();
  }
  #beside(node, method, step) {
    checkNode(node, method);
    const parent = treeParent(node);
    if (!parent) throw refuse(method, "the given Node has no parent.", "InvalidNodeTypeError");
    return [parent, indexOf(node) + step];
  }

  setStart(node, offset) { checkNode(node, "setStart"); this.#set(0, node, checkOffset(node, offset, "setStart")); }
  setEnd(node, offset) { checkNode(node, "setEnd"); this.#set(1, node, checkOffset(node, offset, "setEnd")); }
  setStartBefore(node) { this.#set(0, ...this.#beside(node, "setStartBefore", 0)); }
  setStartAfter(node) { this.#set(0, ...this.#beside(node, "setStartAfter", 1)); }
  setEndBefore(node) { this.#set(1, ...this.#beside(node, "setEndBefore", 0)); }
  setEndAfter(node) { this.#set(1, ...this.#beside(node, "setEndAfter", 1)); }
  collapse(toStart = false) {
    const [node, offset] = this.#points[toStart ? 0 : 1];
    this.#set(toStart ? 1 : 0, node, offset);
  }
  selectNode(node) {
    const [parent, index] = this.#beside(node, "selectNode", 0);
    this.#set(0, parent, index);
    this.#set(1, parent, index + 1);
  }
  selectNodeContents(node) {
    checkNode(node, "selectNodeContents");
    checkOffset(node, 0, "selectNodeContents");
    this.#set(0, node, 0);
    this.#set(1, node, lengthOfNode(node));
  }

  compareBoundaryPoints(how, source) {
    const kind = Number(how) & 0xffff;
    if (!(source instanceof Range)) throw new TypeError("Failed to execute 'compareBoundaryPoints' on 'Range': parameter 2 is not of type 'Range'.");
    if (kind > 3) throw refuse("compareBoundaryPoints", "The comparison method provided must be one of 'START_TO_START', 'START_TO_END', 'END_TO_END', or 'END_TO_START'.", "NotSupportedError");
    if (rootOfTree(this.startContainer) !== rootOfTree(source.startContainer)) throw refuse("compareBoundaryPoints", "The source range is in a different document than this range.", "WrongDocumentError");
    const mine = this.#points[kind === 0 || kind === 3 ? 0 : 1];
    const theirs = source.#points[kind === 0 || kind === 1 ? 0 : 1];
    return comparePoints(...mine, ...theirs);
  }
  comparePoint(node, offset) {
    checkNode(node, "comparePoint");
    if (rootOfTree(node) !== rootOfTree(this.startContainer)) throw refuse("comparePoint", "The node provided and the Range are not in the same tree.", "WrongDocumentError");
    const at = checkOffset(node, offset, "comparePoint");
    if (comparePoints(node, at, ...this.#points[0]) < 0) return -1;
    return comparePoints(node, at, ...this.#points[1]) > 0 ? 1 : 0;
  }
  isPointInRange(node, offset) {
    checkNode(node, "isPointInRange");
    if (rootOfTree(node) !== rootOfTree(this.startContainer)) return false;
    const at = checkOffset(node, offset, "isPointInRange");
    return comparePoints(node, at, ...this.#points[0]) >= 0 && comparePoints(node, at, ...this.#points[1]) <= 0;
  }
  intersectsNode(node) {
    checkNode(node, "intersectsNode");
    if (rootOfTree(node) !== rootOfTree(this.startContainer)) return false;
    const parent = treeParent(node);
    if (!parent) return true;
    const index = indexOf(node);
    return comparePoints(parent, index, ...this.#points[1]) < 0 && comparePoints(parent, index + 1, ...this.#points[0]) > 0;
  }

  cloneRange() {
    const copy = new Range();
    copy.#points[0].splice(0, 2, ...this.#points[0]);
    copy.#points[1].splice(0, 2, ...this.#points[1]);
    return copy;
  }
  // Does nothing (DOM 5.5): there for content written before ranges were collected.
  detach() {}

  cloneContents() { return this.#contents(true); }
  extractContents() { return this.#contents(false); }
  deleteContents() { this.#contents(false); }

  // DOM 5.5, "extract" and "clone the contents": what is between the two places in a fragment. An element only one of them is
  // in is there as a copy that holds the part of its contents between them.
  #contents(cloning) {
    const fragment = new DocumentFragment();
    if (this.collapsed) return fragment;
    const [[first, from], [last, to]] = this.#points.map((point) => point.slice());
    const piece = (node, start, end) => {
      const copy = node.cloneNode(false);
      copy.data = node.data.slice(start, end);
      fragment.appendChild(copy);
      if (!cloning) node.replaceData(start, end - start, "");
    };
    if (first === last && holdsData(first)) { piece(first, from, to); return fragment; }

    const common = this.commonAncestorContainer;
    const childHolding = (node) => { let n = node; while (treeParent(n) !== common) n = treeParent(n); return n; };
    const partialFirst = first === common ? null : childHolding(first);
    const partialLast = last === common ? null : childHolding(last);
    const children = treeChildren(common);
    const contained = children.slice(partialFirst ? children.indexOf(partialFirst) + 1 : from, partialLast ? children.indexOf(partialLast) : to);
    if (contained.some((node) => node.nodeType === 10)) throw refuse(cloning ? "cloneContents" : "extractContents", "The Range contains a doctype.", "HierarchyRequestError");
    // Where the range is once its contents are out: its start, or beside the outermost element only its start was in.
    const after = partialFirst ? [common, children.indexOf(partialFirst) + 1] : [first, from];

    const part = (node, start, end) => {
      if (holdsData(node)) { piece(node, start[1], end[1]); return; }
      const copy = node.cloneNode(false);
      fragment.appendChild(copy);
      const inner = new Range();
      inner.#points[0].splice(0, 2, ...start);
      inner.#points[1].splice(0, 2, ...end);
      copy.appendChild(inner.#contents(cloning));
    };
    if (partialFirst) part(partialFirst, [first, from], [partialFirst, lengthOfNode(partialFirst)]);
    for (const node of contained) fragment.appendChild(cloning ? node.cloneNode(true) : node);
    if (partialLast) part(partialLast, [partialLast, 0], [last, to]);
    if (!cloning) {
      this.#points[0].splice(0, 2, ...after);
      this.#points[1].splice(0, 2, ...after);
      this._moved();
    }
    return fragment;
  }

  // DOM 5.5, "insert": `node` at the start of the range, in the middle of a text node if the start is there.
  insertNode(node) {
    checkNode(node, "insertNode");
    this.#insert(node, "insertNode");
  }
  #insert(node, method) {
    const [start, offset] = this.#points[0];
    if (start.nodeType === 7 || start.nodeType === 8 || (isText(start) && !start.parentNode) || start === node) {
      throw refuse(method, start === node ? "Unable to insert a node into the Range starting point itself." : isText(start) ? "This operation would split a text node, but there's no parent into which to insert." : `Nodes of type '${node.nodeName}' may not be inserted inside nodes of type '${start.nodeName}'.`, "HierarchyRequestError");
    }
    if (holds(node, start)) throw refuse(method, "The new child element contains the parent.", "HierarchyRequestError");
    let reference = isText(start) ? start : treeChildren(start)[offset] || null;
    const parent = reference ? reference.parentNode : start;
    if (isText(start)) reference = start.splitText(offset);
    if (node === reference) reference = reference.nextSibling;
    if (node.parentNode) node.parentNode.removeChild(node);
    let end = reference ? indexOf(reference) : lengthOfNode(parent);
    end += node.nodeType === 11 ? lengthOfNode(node) : 1;
    if (reference) parent.insertBefore(node, reference);
    else parent.appendChild(node);
    if (this.collapsed) this.#set(1, parent, end);
  }

  surroundContents(parent) {
    checkNode(parent, "surroundContents");
    const common = this.commonAncestorContainer;
    // Only text may be there in part.
    const cut = (node) => { for (let n = node; n !== common; n = treeParent(n)) if (!holdsData(n)) return true; return false; };
    if (cut(this.startContainer) || cut(this.endContainer)) throw refuse("surroundContents", "The Range has partially selected a non-Text node.", "InvalidStateError");
    if (parent.nodeType === 9 || parent.nodeType === 10 || parent.nodeType === 11) throw refuse("surroundContents", `The node provided is of type '${parent.nodeName}'.`, "InvalidNodeTypeError");
    const contents = this.extractContents();
    while (parent.firstChild) parent.removeChild(parent.firstChild);
    this.#insert(parent, "surroundContents");
    parent.appendChild(contents);
    this.selectNode(parent);
  }

  // The nodes wholly or partly in the range, in tree order.
  #nodes() {
    const [[first, from], [last, to]] = this.#points;
    const root = rootOfTree(first);
    let node = holdsData(first) ? first : treeChildren(first)[from] || nextBeside(first, root);
    const stop = holdsData(last) ? nextBeside(last, root) : treeChildren(last)[to] || nextBeside(last, root);
    const nodes = [];
    for (; node && node !== stop; node = next(node, root)) nodes.push(node);
    return nodes;
  }

  // The data of its text, without what is outside it.
  toString() {
    const [[first, from], [last, to]] = this.#points;
    let text = "";
    for (const node of this.collapsed ? [] : this.#nodes()) {
      if (isText(node)) text += node.data.slice(node === first ? from : 0, node === last ? to : undefined);
    }
    return text;
  }

  // Markup as nodes, parsed as if it were set in the element the range starts in. Its scripts run once they are inserted, unlike
  // innerHTML's (HTML 8.5.7).
  createContextualFragment(markup) {
    if (arguments.length < 1) throw new TypeError("Failed to execute 'createContextualFragment' on 'Range': 1 argument required, but only 0 present.");
    const start = this.startContainer;
    let context = start.nodeType === 1 ? start : holdsData(start) ? start.parentNode : null;
    if (!context || context === globalThis.document.documentElement) context = globalThis.document.body;
    const fragment = new DocumentFragment();
    for (const node of parseHtmlFragment(String(markup), globalThis.document, (parent, child) => parent.appendChild(child), context)) fragment.appendChild(node);
    for (const script of fragment.querySelectorAll("script")) script._migoLoaded = false;
    return fragment;
  }

  // CSSOM View 9: the boxes of the elements wholly in it whose parent is not, and of its text.
  getClientRects() { return domRectList(this.#rects()); }
  getBoundingClientRect() {
    const rects = this.#rects();
    const some = rects.filter((rect) => rect.width !== 0 && rect.height !== 0);
    if (some.length === 0) return rects[0] || domRect(0, 0, 0, 0);
    const left = Math.min(...some.map((rect) => rect.left)), top = Math.min(...some.map((rect) => rect.top));
    return domRect(left, top, Math.max(...some.map((rect) => rect.right)) - left, Math.max(...some.map((rect) => rect.bottom)) - top);
  }
  #rects() {
    if (this.collapsed) return [];
    const boxed = new Set(), rects = [];
    const add = (element) => { if (!boxed.has(element)) { boxed.add(element); rects.push(...clientRects(element)); } };
    const whole = (node) => {
      const parent = treeParent(node);
      return !!parent && comparePoints(parent, indexOf(node), ...this.#points[0]) >= 0 && comparePoints(parent, indexOf(node) + 1, ...this.#points[1]) <= 0;
    };
    const inside = new Set();
    for (const node of this.#nodes()) {
      const parent = treeParent(node);
      if (inside.has(parent)) { inside.add(node); continue; }
      if (node.nodeType === 1 && whole(node)) { inside.add(node); add(node); }
      else if (isText(node) && node.data.trim() !== "" && parent && parent.nodeType === 1) add(parent);
    }
    return rects;
  }
}
for (const [name, value] of Object.entries({ START_TO_START: 0, START_TO_END: 1, END_TO_END: 2, END_TO_START: 3 })) {
  for (const holder of [Range, Range.prototype]) Object.defineProperty(holder, name, { value, enumerable: true });
}
Object.defineProperty(Range.prototype, Symbol.toStringTag, { value: "Range", configurable: true });
