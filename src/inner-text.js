// `innerText` (CSSOM View 4.2): the text an element renders, and the way to set it as text.
//
// It was a property nothing read or wrote: `el.innerText = score` left the element empty, so every HUD written that way
// stayed blank, and crocidb's Spacebar Clicker read `el.innerText.length` and stopped on undefined.
//
// Reading follows the standard's "rendered text collection steps" for the layout this adapter has -- it has the cascade
// (`display`, `visibility`, `white-space` as the page declares them) and a browser's default display for each tag, and no
// boxes: an element in the document yields its text with white space collapsed and dropped at the ends of a line, `<br>` a
// line break, a block starting and ending a line (a `<p>` two), table cells tab-separated and rows on lines of their own,
// and what is `display: none` (and `<script>`, `<style>`, the rest of what a browser hides) left out. An element that is
// not in the document is not being rendered: its text content, as the standard says.
import { cascadedStyle } from "./style-sheets.js";
import { flatChildren } from "./shadow-tree.js";

// What a browser's own style sheet hides.
const HIDDEN = new Set([
  "area", "base", "basefont", "datalist", "head", "link", "meta", "noembed", "noframes", "param", "rp", "script", "style",
  "template", "title", "source", "track",
]);
// Its block-level boxes (the standard's "block-level" ones: `display: block`, `list-item`, `table` and their kin).
const BLOCK = new Set([
  "address", "article", "aside", "blockquote", "body", "center", "details", "dialog", "dd", "div", "dl", "dt", "fieldset",
  "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hgroup", "hr", "html", "legend", "li",
  "listing", "main", "menu", "nav", "ol", "p", "plaintext", "pre", "search", "section", "summary", "table", "ul", "xmp",
]);
// The tags a browser's own style sheet gives `white-space: pre` (or `pre-wrap`).
const PRE = new Set(["pre", "listing", "xmp", "plaintext", "textarea"]);
const TABLE_DISPLAY = {
  caption: "table-caption", tr: "table-row", td: "table-cell", th: "table-cell", thead: "table-header-group",
  tbody: "table-row-group", tfoot: "table-footer-group", colgroup: "table-column-group", col: "table-column",
};

// An element's `display`: what the page declares, else what a browser gives its tag.
function displayOf(element, declared) {
  const value = typeof declared.display === "string" ? declared.display.trim().toLowerCase() : "";
  if (value !== "") return value.split(/\s+/)[0];
  const tag = element.tagName.toLowerCase();
  if (HIDDEN.has(tag)) return "none";
  if (TABLE_DISPLAY[tag]) return TABLE_DISPLAY[tag];
  return BLOCK.has(tag) ? "block" : "inline";
}

const COLLAPSIBLE = /[ \t\n\r\f]+/g;

// The standard's `items`: strings, and runs of required line breaks.
function collect(node, items, inherited) {
  if (node.nodeType === 3) {
    if (inherited.visible) items.push({ text: String(node.data), pre: inherited.pre });
    return;
  }
  if (node.nodeType !== 1) return;
  const declared = cascadedStyle(node);
  const display = displayOf(node, declared);
  if (display === "none") return;
  const visibility = typeof declared.visibility === "string" ? declared.visibility.trim().toLowerCase() : "";
  const whiteSpace = typeof declared.whiteSpace === "string" ? declared.whiteSpace.trim().toLowerCase() : "";
  const tag = node.tagName.toLowerCase();
  const context = {
    visible: visibility === "" ? inherited.visible : visibility === "visible",
    pre: whiteSpace === "" ? PRE.has(tag) || inherited.pre : whiteSpace.startsWith("pre"),
  };
  if (tag === "br") {
    items.push({ newline: true });
    return;
  }
  const blockLevel = !display.startsWith("inline") && display !== "contents" && !display.startsWith("table-") && display !== "ruby";
  const lines = tag === "p" ? 2 : 1;
  if (blockLevel || display === "table-caption") items.push({ required: lines });
  for (const child of flatChildren(node)) collect(child, items, context);
  if (display === "table-cell" && followedBy(node, "table-cell")) items.push({ text: "\t", pre: true });
  if (display === "table-row" && !lastRowOfItsTable(node)) items.push({ newline: true });
  if (blockLevel || display === "table-caption") items.push({ required: lines });
}

// Whether a later sibling of `node` is a box of `display` (the next cell in its row).
function followedBy(node, display) {
  const parent = node.parentNode;
  if (!parent) return false;
  let after = false;
  for (const sibling of parent.childNodes) {
    if (sibling === node) { after = true; continue; }
    if (after && sibling.nodeType === 1 && displayOf(sibling, cascadedStyle(sibling)) === display) return true;
  }
  return false;
}

function lastRowOfItsTable(row) {
  let table = row.parentNode;
  while (table && !(table.nodeType === 1 && table.tagName === "TABLE")) table = table.parentNode;
  if (!table) return !followedBy(row, "table-row");
  const rows = table.getElementsByTagName("tr");
  return rows[rows.length - 1] === row;
}

/// The text `element` renders; its text content when it is not in the document.
export function renderedText(element) {
  if (!inDocument(element)) return element.textContent;
  const items = [];
  const root = cascadedStyle(element);
  const whiteSpace = typeof root.whiteSpace === "string" ? root.whiteSpace.trim().toLowerCase() : "";
  const visibility = typeof root.visibility === "string" ? root.visibility.trim().toLowerCase() : "";
  const context = {
    visible: visibility === "" || visibility === "visible",
    pre: whiteSpace === "" ? PRE.has(element.tagName.toLowerCase()) : whiteSpace.startsWith("pre"),
  };
  if (displayOf(element, root) === "none") return element.textContent;
  for (const child of flatChildren(element)) collect(child, items, context);

  // The standard's last step: a run of required line breaks is as many line feeds as its largest, none at the start or the
  // end; white space collapses to one space, and is dropped at the start of a line and before a line break.
  let result = "";
  let pending = 0;
  const lineStart = () => result === "" || result.endsWith("\n") || pending > 0;
  const lineBreak = (text) => {
    result = result.replace(/ $/, "") + text;
  };
  for (const item of items) {
    if (item.required !== undefined) {
      pending = Math.max(pending, item.required);
      continue;
    }
    if (item.newline) {
      if (pending > 0 && result !== "") lineBreak("\n".repeat(pending));
      pending = 0;
      lineBreak("\n");
      continue;
    }
    let text = item.pre ? item.text.replace(/\r\n?/g, "\n") : item.text.replace(COLLAPSIBLE, " ");
    if (!item.pre) {
      if (text.startsWith(" ") && (lineStart() || result.endsWith(" "))) text = text.slice(1);
    }
    if (text === "") continue;
    if (pending > 0) {
      if (result !== "") lineBreak("\n".repeat(pending));
      pending = 0;
    }
    result += text;
  }
  return result.replace(/ $/, "");
}

/// `element.innerText = value`: its children become the text, a <br> where the text breaks a line.
export function setInnerText(element, value) {
  const text = value === null ? "" : String(value);
  const document = element.ownerDocument || globalThis.document;
  for (const child of element.childNodes.slice()) element.removeChild(child);
  const lines = text.split(/\r\n|\r|\n/);
  lines.forEach((line, index) => {
    if (line !== "") {
      const node = document.createTextNode(line);
      element.appendChild(node);
    }
    if (index < lines.length - 1) element.appendChild(document.createElement("br"));
  });
}

function inDocument(element) {
  if (typeof element.isConnected === "boolean") return element.isConnected;
  for (let node = element; node; node = node.parentNode) if (node === globalThis.document) return true;
  return false;
}
