// The document's Selection (Selection API): `getSelection()` of the window and of the document. Pages clear it when a drag
// begins, select an element's text for a copy button, and editors and React keep it across an update. What is selected is
// what a script selects -- the adapter draws no text for a player to select -- and `selectionchange` tells of it, once a task.

import { Event } from "./events.js";
import { AbstractRange, Range, checkOffset, comparePoints, lengthOfNode } from "./range.js";
import { rootOfTree } from "./node-members.js";
import DOMException from "./dom-exception.js";

const MAKE = Symbol("selection");
const isNode = (value) => value !== null && typeof value === "object" && typeof value.nodeType === "number";

export class Selection {
  #range = null;
  // Which end is the focus: a range a page adds says nothing of it ("none", taken as the end).
  #direction = "none";
  #telling = false;

  constructor(token) { if (token !== MAKE) throw new TypeError("Failed to construct 'Selection': Illegal constructor"); }

  // The range while it is in the document: one whose place was taken out of it is no selection.
  get #shown() { return this.#range && rootOfTree(this.#range.startContainer) === globalThis.document ? this.#range : null; }

  #take(range, direction = "none") {
    if (this.#range) this.#range._watch(null);
    this.#range = range;
    this.#direction = direction;
    if (range) range._watch(() => this.#changed());
    this.#changed();
  }
  #changed() {
    if (this.#telling) return;
    this.#telling = true;
    setTimeout(() => { this.#telling = false; globalThis.document.dispatchEvent(new Event("selectionchange")); }, 0);
  }
  #place(which) {
    const range = this.#shown;
    if (!range) return [null, 0];
    return which ? [range.startContainer, range.startOffset] : [range.endContainer, range.endOffset];
  }

  get anchorNode() { return this.#place(this.#direction !== "backward")[0]; }
  get anchorOffset() { return this.#place(this.#direction !== "backward")[1]; }
  get focusNode() { return this.#place(this.#direction === "backward")[0]; }
  get focusOffset() { return this.#place(this.#direction === "backward")[1]; }
  // The names Chromium has beside the standard's.
  get baseNode() { return this.anchorNode; }
  get baseOffset() { return this.anchorOffset; }
  get extentNode() { return this.focusNode; }
  get extentOffset() { return this.focusOffset; }
  get isCollapsed() { const range = this.#shown; return !range || range.collapsed; }
  get rangeCount() { return this.#shown ? 1 : 0; }
  get type() { const range = this.#shown; return !range ? "None" : range.collapsed ? "Caret" : "Range"; }
  get direction() { return this.isCollapsed ? "none" : this.#direction; }

  getRangeAt(index) {
    const range = this.#shown;
    if (!range || Number(index) >>> 0 !== 0) throw new DOMException(`Failed to execute 'getRangeAt' on 'Selection': ${Number(index) >>> 0} is not a valid index.`, "IndexSizeError");
    return range;
  }
  addRange(range) {
    if (!(range instanceof Range)) throw new TypeError("Failed to execute 'addRange' on 'Selection': parameter 1 is not of type 'Range'.");
    if (this.#shown || rootOfTree(range.startContainer) !== globalThis.document) return;
    this.#take(range);
  }
  removeRange(range) {
    if (!(range instanceof AbstractRange)) throw new TypeError("Failed to execute 'removeRange' on 'Selection': parameter 1 is not of type 'Range'.");
    if (range !== this.#shown) throw new DOMException("Failed to execute 'removeRange' on 'Selection': Range not found.", "NotFoundError");
    this.#take(null);
  }
  removeAllRanges() { if (this.#range) this.#take(null); }
  empty() { this.removeAllRanges(); }

  collapse(node, offset = 0) {
    if (node === null || node === undefined) { this.removeAllRanges(); return; }
    this.#between(node, offset, node, offset, "collapse");
  }
  setPosition(node, offset = 0) {
    if (node === null || node === undefined) { this.removeAllRanges(); return; }
    this.#between(node, offset, node, offset, "setPosition");
  }
  collapseToStart() { this.#collapseTo(true, "collapseToStart"); }
  collapseToEnd() { this.#collapseTo(false, "collapseToEnd"); }
  #collapseTo(start, method) {
    const range = this.#shown;
    if (!range) throw new DOMException(`Failed to execute '${method}' on 'Selection': there is no selection.`, "InvalidStateError");
    const [node, offset] = this.#place(start);
    this.#between(node, offset, node, offset, method);
  }
  extend(node, offset = 0) {
    if (!isNode(node)) throw new TypeError("Failed to execute 'extend' on 'Selection': parameter 1 is not of type 'Node'.");
    if (rootOfTree(node) !== globalThis.document) return;
    if (!this.#shown) throw new DOMException("Failed to execute 'extend' on 'Selection': This Selection object doesn't have any Ranges.", "InvalidStateError");
    this.#between(this.anchorNode, this.anchorOffset, node, offset, "extend");
  }
  setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset) {
    if (anchorNode === null || focusNode === null) { this.removeAllRanges(); return; }
    this.#between(anchorNode, anchorOffset, focusNode, focusOffset, "setBaseAndExtent");
  }
  selectAllChildren(node) { this.#between(node, 0, node, isNode(node) ? lengthOfNode(node) : 0, "selectAllChildren"); }
  // From the anchor to the focus, whichever is first.
  #between(anchor, anchorOffset, focus, focusOffset, method) {
    for (const node of [anchor, focus]) if (!isNode(node)) throw new TypeError(`Failed to execute '${method}' on 'Selection': parameter 1 is not of type 'Node'.`);
    const from = checkOffset(anchor, anchorOffset, method, "Selection"), to = checkOffset(focus, focusOffset, method, "Selection");
    if (rootOfTree(anchor) !== globalThis.document || rootOfTree(focus) !== globalThis.document) return;
    const backwards = comparePoints(anchor, from, focus, to) > 0;
    const range = new Range();
    range.setStart(...(backwards ? [focus, to] : [anchor, from]));
    range.setEnd(...(backwards ? [anchor, from] : [focus, to]));
    this.#take(range, backwards ? "backward" : "forward");
  }

  containsNode(node, partly = false) {
    const range = this.#shown;
    if (!isNode(node)) throw new TypeError("Failed to execute 'containsNode' on 'Selection': parameter 1 is not of type 'Node'.");
    if (!range || rootOfTree(node) !== globalThis.document) return false;
    if (partly) return range.intersectsNode(node);
    const all = new Range();
    if (node === globalThis.document) return false;
    all.selectNode(node);
    return comparePoints(range.startContainer, range.startOffset, all.startContainer, all.startOffset) <= 0
      && comparePoints(range.endContainer, range.endOffset, all.endContainer, all.endOffset) >= 0;
  }
  deleteFromDocument() { const range = this.#shown; if (range) range.deleteContents(); }
  // Moves by words and lines of laid-out text, which there is none of.
  modify() {}
  toString() { const range = this.#shown; return range ? range.toString() : ""; }
}
Object.defineProperty(Selection.prototype, Symbol.toStringTag, { value: "Selection", configurable: true });

const selection = new Selection(MAKE);
export function getSelection() { return selection; }
