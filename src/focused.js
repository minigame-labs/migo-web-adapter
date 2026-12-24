// The element that has the focus, in whatever tree it is (focus.js moves it). `document.activeElement` is what the document
// sees of it: the host, for an element in a shadow tree.
import { parentThroughShadow } from "./shadow-tree.js";

let focused = null;
export function setFocused(element) { focused = element; }

/// The element that has the focus, or <body>.
export const focusedElement = () => focused || (globalThis.document && globalThis.document.body) || null;

/// Whether the focus is on `node` or in it, a shadow tree's in its host.
export function holdsFocus(node) {
  for (let at = focused; at; at = parentThroughShadow(at)) if (at === node) return true;
  return false;
}
