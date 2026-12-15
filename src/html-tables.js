// <table> and the elements that make one (HTML 4.9): a table's `rows`, `tBodies`, `caption`, `tHead` and `tFoot`; its
// `insertRow`, `createTBody`, `deleteRow`; a row's `cells`, `rowIndex`, `insertCell`; a cell's `colSpan`, `rowSpan` and
// `cellIndex`. A page that builds a leaderboard with `table.insertRow()` and `row.insertCell()` -- the DOM's way, before
// templates -- found neither method, and one that reads `table.rows.length` found no `rows`.
//
// The table is not laid out; this is its tree and its attributes, as a page reads and builds them.

import DOMException from "./dom-exception.js";
import { htmlCollection } from "./html-collection.js";
import { defineElement, reflect } from "./html-elements.js";

const tagIs = (node, ...tags) => !!node && node.nodeType === 1 && tags.includes(node.tagName);
const childrenOf = (parent, ...tags) => (parent.childNodes || []).filter((node) => tagIs(node, ...tags));
const SECTIONS = ["THEAD", "TBODY", "TFOOT"];

// A table's rows (HTML 4.9.1): those of its <thead>, then those that are its own children or its <tbody>s', then those of
// its <tfoot>.
function rowsOf(table) {
  const head = childrenOf(table, "THEAD").flatMap((section) => childrenOf(section, "TR"));
  const body = [];
  for (const child of table.childNodes || []) {
    if (tagIs(child, "TR")) body.push(child);
    else if (tagIs(child, "TBODY")) body.push(...childrenOf(child, "TR"));
  }
  const foot = childrenOf(table, "TFOOT").flatMap((section) => childrenOf(section, "TR"));
  return [...head, ...body, ...foot];
}

const indexError = (method, interfaceName) => new DOMException(`Failed to execute '${method}' on '${interfaceName}': The provided index is out of range.`, "IndexSizeError");

// insertRow(index) of a table or a section (HTML 4.9.1, 4.9.5): -1 or the number of rows appends; an index in range inserts
// before that row; any other index is an IndexSizeError.
function insertRowInto(container, rows, index, interfaceName, parentOf) {
  const at = Number(index) | 0;
  if (at < -1 || at > rows.length) throw indexError("insertRow", interfaceName);
  const row = globalThis.document.createElement("tr");
  if (at === -1 || at === rows.length) parentOf().appendChild(row);
  else rows[at].parentNode.insertBefore(row, rows[at]);
  void container;
  return row;
}

function deleteRowFrom(rows, index, interfaceName) {
  const at = Number(index) | 0;
  if (at < -1 || at >= rows.length) throw indexError("deleteRow", interfaceName);
  if (at === -1) { if (rows.length) rows[rows.length - 1].remove(); } else rows[at].remove();
}

// The first child of `table` of one of the tags, and a replacement for it: setting `caption`, `tHead` or `tFoot` removes the
// one it has and puts the new one where the old one was, or first (caption, head) or last (foot).
function replaceSection(table, current, value, tag, method, place) {
  if (value !== null && !tagIs(value, tag)) {
    throw new DOMException(`Failed to set the '${method}' property on 'HTMLTableElement': The new ${method} must be a <${tag.toLowerCase()}> element.`, "HierarchyRequestError");
  }
  if (current) current.remove();
  if (value === null) return;
  if (place === "first") table.insertBefore(value, table.childNodes[0] || null);
  else table.appendChild(value);
}

const createSection = (table, tag, place, existing) => {
  if (existing) return existing;
  const section = globalThis.document.createElement(tag);
  replaceSection(table, null, section, tag.toUpperCase(), tag, place);
  return section;
};

export const HTMLTableElement = defineElement({
  name: "HTMLTableElement",
  tags: ["table"],
  attributes: {
    align: reflect.string("align"), bgColor: reflect.string("bgcolor"), border: reflect.string("border"),
    cellPadding: reflect.string("cellpadding"), cellSpacing: reflect.string("cellspacing"), frame: reflect.string("frame"),
    rules: reflect.string("rules"), summary: reflect.string("summary"), width: reflect.string("width"),
  },
  members: {
    get caption() { return childrenOf(this, "CAPTION")[0] ?? null; },
    set caption(value) { replaceSection(this, this.caption, value, "CAPTION", "caption", "first"); },
    get tHead() { return childrenOf(this, "THEAD")[0] ?? null; },
    set tHead(value) { replaceSection(this, this.tHead, value, "THEAD", "tHead", "first"); },
    get tFoot() { return childrenOf(this, "TFOOT")[0] ?? null; },
    set tFoot(value) { replaceSection(this, this.tFoot, value, "TFOOT", "tFoot", "last"); },
    get tBodies() { return htmlCollection(() => childrenOf(this, "TBODY")); },
    get rows() { return htmlCollection(() => rowsOf(this)); },
    createCaption() { return createSection(this, "caption", "first", this.caption); },
    deleteCaption() { const caption = this.caption; if (caption) caption.remove(); },
    createTHead() { return createSection(this, "thead", "first", this.tHead); },
    deleteTHead() { const head = this.tHead; if (head) head.remove(); },
    createTFoot() { return createSection(this, "tfoot", "last", this.tFoot); },
    deleteTFoot() { const foot = this.tFoot; if (foot) foot.remove(); },
    createTBody() {
      const body = globalThis.document.createElement("tbody");
      const bodies = childrenOf(this, "TBODY");
      const last = bodies[bodies.length - 1];
      if (last) this.insertBefore(body, last.nextSibling || null);
      else this.appendChild(body);
      return body;
    },
    insertRow(index = -1) {
      const rows = rowsOf(this);
      const at = Number(index) | 0;
      if (at < -1 || at > rows.length) throw indexError("insertRow", "HTMLTableElement");
      const row = globalThis.document.createElement("tr");
      if (rows.length === 0) {
        // A table with no rows gets its row in its last <tbody>, which it makes if it has none.
        const bodies = childrenOf(this, "TBODY");
        const body = bodies[bodies.length - 1] || this.appendChild(globalThis.document.createElement("tbody"));
        body.appendChild(row);
      } else if (at === -1 || at === rows.length) rows[rows.length - 1].parentNode.appendChild(row);
      else rows[at].parentNode.insertBefore(row, rows[at]);
      return row;
    },
    deleteRow(index) { deleteRowFrom(rowsOf(this), index, "HTMLTableElement"); },
  },
});

defineElement({
  name: "HTMLTableSectionElement",
  tags: ["thead", "tbody", "tfoot"],
  attributes: { align: reflect.string("align"), ch: reflect.string("char"), chOff: reflect.string("charoff"), vAlign: reflect.string("valign") },
  members: {
    get rows() { return htmlCollection(() => childrenOf(this, "TR")); },
    insertRow(index = -1) { return insertRowInto(this, childrenOf(this, "TR"), index, "HTMLTableSectionElement", () => this); },
    deleteRow(index) { deleteRowFrom(childrenOf(this, "TR"), index, "HTMLTableSectionElement"); },
  },
});

const cellsOf = (row) => childrenOf(row, "TD", "TH");

defineElement({
  name: "HTMLTableRowElement",
  tags: ["tr"],
  attributes: {
    align: reflect.string("align"), bgColor: reflect.string("bgcolor"), ch: reflect.string("char"), chOff: reflect.string("charoff"),
    vAlign: reflect.string("valign"),
  },
  members: {
    get rowIndex() {
      let table = this.parentNode;
      while (table && !tagIs(table, "TABLE")) table = table.parentNode;
      return table ? rowsOf(table).indexOf(this) : -1;
    },
    get sectionRowIndex() {
      const parent = this.parentNode;
      if (tagIs(parent, ...SECTIONS)) return childrenOf(parent, "TR").indexOf(this);
      if (tagIs(parent, "TABLE")) return childrenOf(parent, "TR").indexOf(this);
      return -1;
    },
    get cells() { return htmlCollection(() => cellsOf(this)); },
    insertCell(index = -1) {
      const cells = cellsOf(this);
      const at = Number(index) | 0;
      if (at < -1 || at > cells.length) throw indexError("insertCell", "HTMLTableRowElement");
      const cell = globalThis.document.createElement("td");
      if (at === -1 || at === cells.length) this.appendChild(cell);
      else this.insertBefore(cell, cells[at]);
      return cell;
    },
    deleteCell(index) {
      const cells = cellsOf(this);
      const at = Number(index) | 0;
      if (at < -1 || at >= cells.length) throw indexError("deleteCell", "HTMLTableRowElement");
      if (at === -1) { if (cells.length) cells[cells.length - 1].remove(); } else cells[at].remove();
    },
  },
});

defineElement({
  name: "HTMLTableCellElement",
  tags: ["td", "th"],
  attributes: {
    colSpan: reflect.unsigned("colspan", 1, { min: 1, max: 1000 }),
    rowSpan: reflect.unsigned("rowspan", 1, { min: 0, max: 65534 }),
    headers: reflect.string("headers"),
    abbr: reflect.string("abbr"),
    scope: reflect.enumerated("scope", ["row", "col", "rowgroup", "colgroup"]),
    axis: reflect.string("axis"),
    height: reflect.string("height"),
    width: reflect.string("width"),
    align: reflect.string("align"),
    ch: reflect.string("char"),
    chOff: reflect.string("charoff"),
    noWrap: reflect.boolean("nowrap"),
    vAlign: reflect.string("valign"),
    bgColor: reflect.string("bgcolor"),
  },
  members: {
    get cellIndex() {
      const row = this.parentNode;
      return tagIs(row, "TR") ? cellsOf(row).indexOf(this) : -1;
    },
  },
});

defineElement({
  name: "HTMLTableColElement",
  tags: ["col", "colgroup"],
  attributes: {
    span: reflect.unsigned("span", 1, { min: 1, max: 1000 }),
    align: reflect.string("align"), ch: reflect.string("char"), chOff: reflect.string("charoff"), vAlign: reflect.string("valign"),
    width: reflect.string("width"),
  },
});

defineElement({ name: "HTMLTableCaptionElement", tags: ["caption"], attributes: { align: reflect.string("align") } });
