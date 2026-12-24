// `offsetParent`, `offsetLeft` and `offsetTop` (CSSOM View 7.1), of an element and of the canvas: the nearest ancestor its
// place is given in, and that place, before any transform, in whole px. A game takes a press to its canvas's own coordinates
// with them, `event.pageX - canvas.offsetLeft`: the canvas answered 0 and no parent wherever the page had it, and every press
// on one that was centred, or under a header, was out by where it was.
//
// The parent is the nearest ancestor that is positioned, or is the containing block of what is positioned in it for another
// reason (a transform), or is <body>, or, for an element that is not positioned itself, a table or a cell of one. The
// place is in the parent's padding box -- but in <body> it is in <html>'s box, or, when <body> is positioned, from
// <body>'s own corner, as Chromium 155 has them.
import { borderBoxesAround, borderBoxesOf, containsFixed, givenBox, isCanvas } from "./layout.js";
import { theScreen } from "./screen.js";
import { retarget } from "./shadow-tree.js";
import { cascadedValue } from "./style-sheets.js";

const NOWHERE = { parent: null, left: 0, top: 0 };
const TABLES = new Set(["TABLE", "TD", "TH"]);
const positionOf = (element) => String(cascadedValue(element, "position") || "static").trim().toLowerCase();

function offsetsOf(element) {
  const document = globalThis.document;
  if (!document || !element.isConnected || element === document.body || element === document.documentElement) return NOWHERE;
  const innerWidth = +globalThis.innerWidth || 0;
  const innerHeight = +globalThis.innerHeight || 0;
  const boxes = isCanvas(element) ? borderBoxesOf(element, innerWidth, innerHeight) : borderBoxesAround(element, innerWidth, innerHeight);
  const own = boxes[boxes.length - 1];
  if (!own || own.element !== element) return NOWHERE;
  const position = positionOf(element);
  const from = (box, { left, top }) => ({ parent: box.element, left: own.x - left, top: own.y - top });
  for (let i = boxes.length - 2; i >= 0; i--) {
    const box = boxes[i];
    const { element: at } = box;
    // One in a shadow tree the element is not in is passed over.
    if (retarget(at, element) !== at) continue;
    if (at === document.body) {
      if (position === "fixed" && !containsFixed(at)) break;
      if (positionOf(at) !== "static" || containsFixed(at)) return from(box, { left: box.x, top: box.y });
      const root = boxes[i - 1];
      return from(box, root ? { left: root.x, top: root.y } : { left: 0, top: 0 });
    }
    if (containsFixed(at) || (position !== "fixed" && positionOf(at) !== "static") || (position === "static" && TABLES.has(at.tagName))) {
      return from(box, { left: box.x + box.border.left, top: box.y + box.border.top });
    }
  }
  return { parent: null, left: own.x, top: own.y };
}

const rounded = (value) => Math.round(value) || 0; // not -0

export const offsetAccessors = {
  offsetParent: { get() { return offsetsOf(this).parent; } },
  offsetLeft: { get() { return placed(this) ? rounded(offsetsOf(this).left) : 0; } },
  offsetTop: { get() { return placed(this) ? rounded(offsetsOf(this).top) : 0; } },
};

// Whether the adapter knows where the element is: it lays out a canvas, and an element whose size its style gives. What
// holds text, or is among siblings of a size it does not know, is taken to be at its parent's corner.
const placed = (element) => (isCanvas(element) ? element !== theScreen() || element.isConnected : givenBox(element) !== null);
