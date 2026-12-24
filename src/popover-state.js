// The popovers that are shown, in the order they were (popover.js shows and hides them; the selectors and the user agent's
// style sheet ask).
import { attributeValue } from "./own-attributes.js";

export const openPopovers = new Set();

/// `node` is out of the document: a popover that is it, or in it, is closed, and tells nobody.
export function popoversRemoved(node) {
  if (openPopovers.size === 0) return;
  for (const popover of openPopovers) {
    for (let at = popover; at; at = at.parentNode) if (at === node) { openPopovers.delete(popover); break; }
  }
}

/// The state the `popover` attribute names, null without one: "auto" for none written, "manual" for one there is no such state of.
export function popoverKind(element) {
  const value = attributeValue(element, "popover");
  if (value === null) return null;
  const name = value.toLowerCase();
  return name === "" || name === "auto" ? "auto" : name === "hint" ? "hint" : "manual";
}
