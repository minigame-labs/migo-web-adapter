// `window.getComputedStyle`, for the one layout this adapter has: every element fills the viewport at the origin,
// with no padding, border or margin (see HTMLElement's client/offset metrics and getBoundingClientRect).
//
// Engines read it to turn a touch's page coordinates into canvas coordinates. EaselJS subtracts the canvas's
// padding and border from its bounding rectangle on every pointer event (`Stage._getElementRect`), so without
// this its handler threw on every tap and no display object ever heard a click. The values are the used ones a
// browser would report for that layout: lengths in px, and what the cascade gives the element (style-sheets.js: its
// style attribute and the page's style sheets) where it gives it something.
import { cascadedStyle } from "./style-sheets.js";
import { computedFont } from "./computed-font.js";

const DEFAULTS = {
  display: "block", position: "static", visibility: "visible", opacity: "1", transform: "none", boxSizing: "content-box",
  paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px",
  borderTopWidth: "0px", borderRightWidth: "0px", borderBottomWidth: "0px", borderLeftWidth: "0px",
  marginTop: "0px", marginRight: "0px", marginBottom: "0px", marginLeft: "0px",
  webkitBoxOrient: "horizontal", webkitFontSmoothing: "auto", webkitLineClamp: "none", webkitTapHighlightColor: "rgba(0, 0, 0, 0.18)",
  webkitTextSecurity: "none", webkitTextStrokeWidth: "0px", webkitUserDrag: "auto", webkitUserModify: "read-only",
};

const camel = (name) => String(name).replace(/^-(?=(?:webkit|moz|ms)-)/, "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const kebab = (name) => String(name).replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()).replace(/^(?=(?:webkit|moz|ms)-)/, "-");

export function getComputedStyle(element) {
  const values = { ...DEFAULTS };
  const cascaded = cascadedStyle(element);
  for (const key of Object.keys(cascaded)) {
    const value = cascaded[key];
    if (typeof value === "string" && value !== "") values[key] = value;
  }
  // The font is the computed one: `font` expanded, inherited, its sizes in px (computed-font.js).
  Object.assign(values, computedFont(element));
  // Width and height are the layout's, not the declaration's: `100%` or `100vw` computes to the px it fills.
  values.width = `${(element && element.clientWidth) || 0}px`;
  values.height = `${(element && element.clientHeight) || 0}px`;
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
