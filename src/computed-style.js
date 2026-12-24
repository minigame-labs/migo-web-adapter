// `window.getComputedStyle`: what the cascade gives an element, the lengths of its box as the layout uses them.
//
// Engines read it to turn a touch's page coordinates into canvas coordinates. EaselJS subtracts the canvas's
// padding and border from its bounding rectangle on every pointer event (`Stage._getElementRect`), so without
// this its handler threw on every tap and no display object ever heard a click. An element with a box answers its used
// padding, border, margin, width and height, in px whatever unit they were written in (CSSOM 9): `* { padding: 0 }`
// answered "0", and winit, which takes the "px" off each to size its canvas, ended Bevy there. Anything else is what the
// cascade gives the element (style-sheets.js: its style attribute and the page's style sheets) where it gives it something.
import { cascadedStyle } from "./style-sheets.js";
import { computedFont } from "./computed-font.js";
import { isCanvas, usedEdges } from "./layout.js";

const DEFAULTS = {
  position: "static", visibility: "visible", opacity: "1", transform: "none",
  overflow: "visible", minWidth: "0px", minHeight: "0px", maxWidth: "none", maxHeight: "none",
  top: "auto", right: "auto", bottom: "auto", left: "auto", zIndex: "auto", float: "none",
  webkitBoxOrient: "horizontal", webkitFontSmoothing: "auto", webkitLineClamp: "none", webkitTapHighlightColor: "rgba(0, 0, 0, 0.18)",
  webkitTextSecurity: "none", webkitTextStrokeWidth: "0px", webkitUserDrag: "auto", webkitUserModify: "read-only",
};

const camel = (name) => String(name).replace(/^-(?=(?:webkit|moz|ms)-)/, "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const kebab = (name) => String(name).replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()).replace(/^(?=(?:webkit|moz|ms)-)/, "-");

const SIDES = ["Top", "Right", "Bottom", "Left"];
// A length as a computed style writes it: Chromium lays out in 64ths of a px and writes six significant digits.
const px = (length) => `${Number((Math.trunc(length * 64) / 64).toPrecision(6))}px`;
// Four sides' values as their shorthand writes them, its repeated ones left out.
const shorthandOf = ([top, right, bottom, left]) => (
  right !== left ? [top, right, bottom, left] : top !== bottom ? [top, right, bottom] : top !== right ? [top, right] : [top]).join(" ");

export function getComputedStyle(element) {
  const values = { ...DEFAULTS };
  const cascaded = cascadedStyle(element);
  const edges = usedEdges(element);
  if (edges.item) values.minWidth = values.minHeight = "auto"; // a flex or grid item's automatic minimum size
  if (isCanvas(element)) values.overflow = "clip"; // the user agent's style sheet
  for (const key of Object.keys(cascaded)) {
    const value = cascaded[key];
    if (typeof value === "string" && value !== "") values[key] = value;
  }
  // The font is the computed one: `font` expanded, inherited, its sizes in px (computed-font.js).
  Object.assign(values, computedFont(element));
  values.display = edges.display;
  values.boxSizing = edges.boxSizing;
  const sides = (name, valueOf) => {
    const [before, after] = name.split("*");
    const each = SIDES.map((side) => (values[before + side + after] = valueOf(side.toLowerCase(), before + side + after)));
    values[before + after] = shorthandOf(each);
  };
  // A percentage or `auto` with no box to resolve it is as it was written.
  const length = (used) => (side, name) => (used[side] === null ? cascaded[name] : px(used[side]));
  sides("padding*", length(edges.padding));
  sides("margin*", length(edges.margin));
  sides("border*Width", length(edges.border));
  sides("border*Style", (side) => edges.borderStyle[side]);
  // Width and height are the layout's, not the declaration's: `100%` or `100vw` computes to the px it fills. They are the
  // content box's, or the border box's where `box-sizing` says a width is.
  const { padding, border } = edges;
  const sizeOf = (client, a, b) => {
    const size = (element && element[client]) || 0;
    if (!edges.box) return `${size}px`;
    return px(Math.max(0, edges.boxSizing === "border-box" ? size + border[a] + border[b] : size - padding[a] - padding[b]));
  };
  if (values.display !== "none" || !element.isConnected) {
    values.width = sizeOf("clientWidth", "left", "right");
    values.height = sizeOf("clientHeight", "top", "bottom");
  } else {
    values.width = cascaded.width || "auto";
    values.height = cascaded.height || "auto";
  }
  // The names it answers for are its indexed properties (CSSOM 6.6.1). A page finds the browser's prefix in them,
  // `[].slice.call(getComputedStyle(root)).join("").match(/-(moz|webkit|ms)-/)[1]`: OpenFL's DOM renderer threw on the null.
  const names = Object.keys(values).map(kebab);
  const declaration = {
    ...names,
    ...values,
    get length() { return names.length; },
    item(index) { return names[index] ?? ""; },
    getPropertyValue(name) { const value = values[camel(name)]; return value === undefined ? "" : value; },
    getPropertyPriority() { return ""; },
  };
  return declaration;
}
