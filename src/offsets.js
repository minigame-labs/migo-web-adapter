// `offsetParent`, `offsetLeft` and `offsetTop` (CSSOM View 7.1), of an element and of the canvas: the nearest ancestor its
// place is given in, and that place, before any transform, in whole px. A game takes a press to its canvas's own coordinates
// with them, `event.pageX - canvas.offsetLeft`: the canvas answered 0 and no parent wherever the page had it, and every press
// on one that was centred, or under a header, was out by where it was.
//
// The parent is the nearest ancestor that is positioned, or is the containing block of what is positioned in it for another
// reason (a transform), or is <body>, or, for an element that is not positioned itself, a table or a cell of one. The
// place is in the parent's padding box -- but in <body> it is in <html>'s box, or, when <body> is positioned, from
// <body>'s own corner, as Chromium 155 has them.
import { borderBoxesAround, borderBoxesOf, containsFixed, givenBox, isCanvas, lengthIn, screenPlacement } from "./layout.js";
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
  // In the px of the element, whatever it is drawn as.
  const from = (box, { left, top }) => ({ parent: box.element, left: (own.x - left) / own.zoom, top: (own.y - top) / own.zoom });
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
  return { parent: null, left: own.x / own.zoom, top: own.y / own.zoom };
}

/// The distances of a positioned element's margin edges from its containing block's, in px a side, as the layout has them
/// (what a computed style answers for `top`, `right`, `bottom` and `left`); null for one that is not positioned, or has no box.
export function insetsOf(element) {
  const position = positionOf(element);
  if (position === "static" || position === "sticky" || !element.isConnected) return null;
  const innerWidth = +globalThis.innerWidth || 0;
  const innerHeight = +globalThis.innerHeight || 0;
  const boxes = isCanvas(element) ? borderBoxesOf(element, innerWidth, innerHeight) : borderBoxesAround(element, innerWidth, innerHeight);
  const own = boxes[boxes.length - 1];
  if (!own || own.element !== element) return null;
  const inside = ({ x, y, contentWidth, contentHeight, border }, padding) => ({
    left: x + border.left + padding.left, top: y + border.top + padding.top,
    right: x + contentWidth - border.right - padding.right, bottom: y + contentHeight - border.bottom - padding.bottom,
  });
  if (position === "relative") {
    const parent = boxes[boxes.length - 2];
    const block = parent ? inside(parent, parent.padding) : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    const inset = (side, basis) => lengthIn(element, String(cascadedValue(element, side) || "auto"), basis);
    const along = (a, b, basis) => {
      const [before, after] = [inset(a, basis), inset(b, basis)];
      return before !== null ? [before, after ?? -before] : [after !== null ? -after : 0, after ?? 0];
    };
    const [left, right] = along("left", "right", (block.right - block.left) / own.zoom);
    const [top, bottom] = along("top", "bottom", (block.bottom - block.top) / own.zoom);
    return { top, right, bottom, left };
  }
  const holds = ({ element: at }) => containsFixed(at) || (position === "absolute" && positionOf(at) !== "static");
  const holder = boxes.slice(0, -1).findLast(holds);
  const block = holder ? inside(holder, { left: 0, top: 0, right: 0, bottom: 0 }) : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  const { margin, zoom } = own;
  return {
    top: (own.y - margin.top - block.top) / zoom, right: (block.right - (own.x + own.contentWidth + margin.right)) / zoom,
    bottom: (block.bottom - (own.y + own.contentHeight + margin.bottom)) / zoom, left: (own.x - margin.left - block.left) / zoom,
  };
}

/// Where in `element` the point `x`, `y` of the page is (`offsetX` and `offsetY`), from inside its border and before its
/// transforms: a canvas a page scales with `transform` to fit the window is told of a press in its own px. Null for one the
/// adapter does not know the place of, and for the screen that fills the window.
export function pointIn(element, x, y) {
  if (!element.isConnected || !placed(element)) return null;
  const innerWidth = +globalThis.innerWidth || 0;
  const innerHeight = +globalThis.innerHeight || 0;
  if (element === theScreen() && screenPlacement(element, innerWidth, innerHeight) === null) return null;
  const own = (isCanvas(element) ? borderBoxesOf(element, innerWidth, innerHeight) : borderBoxesAround(element, innerWidth, innerHeight)).at(-1);
  if (!own || own.element !== element) return null;
  const { x0, y0, x1, y1, x2, y2 } = own.corners;
  // The point as shares of the box's top and left edges, as they are drawn.
  const [ax, ay, bx, by] = [x1 - x0, y1 - y0, x2 - x0, y2 - y0];
  const area = ax * by - ay * bx;
  if (area === 0) return null;
  const along = ((x - x0) * by - (y - y0) * bx) / area;
  const down = ((y - y0) * ax - (x - x0) * ay) / area;
  return { x: along * own.contentWidth - own.border.left, y: down * own.contentHeight - own.border.top };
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
