// Focus moving (HTML 6.6.4, the focus update steps): `document.activeElement` becomes the element focused, or <body>
// when focus leaves one; the element that had it hears `blur` and `focusout`, the one that gets it `focus` and
// `focusin`, each event's `relatedTarget` the other. Key events go to the focused element (index.js). A text control
// takes the platform's keyboard while it has focus and gives it back when it loses focus (text-control.js), so focus
// moving to the game's canvas -- GDevelop focuses its canvas on every pointerdown -- closes the keyboard an <input> opened.
//
// What can be focused is what HTML says (6.6.2, a focusable area), as Chromium 153 answers it: an element in the document
// that is rendered -- neither it nor an ancestor display: none, its visibility not hidden -- and not a disabled form
// control, which has a `tabindex` that parses or is of a kind focused by default: <a> and <area> with an href, <button>,
// <input> but a hidden one, <select>, <textarea>, <iframe>, a <details>'s <summary>, an editing host. focus() on anything
// else does nothing; a canvas is focused once it has a tabindex, as Godot, Babylon.js, Ebitengine, Kaplay and Phaser give
// theirs. A press moves focus as a browser's does (focusForPress): to the nearest focusable element it landed in, or
// away to <body> -- tapping the game blurs the field a page was typing into, which used to keep focus and its keyboard.
import { attributeValue } from "./own-attributes.js";
import { FocusEvent } from "./events.js";
import { tabindexValue } from "./element.js";
import { isActuallyDisabled } from "./query.js";
import { cascadedValue } from "./style-sheets.js";
import { theScreen } from "./screen.js";
import { anyShadow, flatChildren, flatParent, isSlotted, parentThroughShadow, retarget, shadowOf } from "./shadow-tree.js";
import { focusedElement, setFocused } from "./focused.js";

/// `event` at `target`, which goes up through the ancestors, the document and the window when it bubbles, as a browser's
/// dispatch does. Whether no listener cancelled it.
export function fire(target, event) {
  target.dispatchEvent(event);
  return !event.defaultPrevented;
}

/// Focus to `element`, or away from the focused element to <body> when `element` is null. An element that is losing
/// focus is told before its events (`_focusLost`: a text control commits its value and closes the keyboard), and one
/// that gained it after them (`_focusGained`).
export function moveFocus(element) {
  const document = globalThis.document;
  if (!document) return;
  const body = document.body || null;
  const focused = focusedElement();
  const was = focused && focused !== body ? focused : null;
  const now = element && element !== body ? element : null;
  if (was === now) return;
  generation++;
  setFocused(now);
  if (was) {
    if (typeof was._focusLost === "function") was._focusLost();
    if (typeof was.dispatchEvent === "function") {
      fire(was, new FocusEvent("blur", { composed: true, relatedTarget: now }));
      fire(was, new FocusEvent("focusout", { bubbles: true, composed: true, relatedTarget: now }));
    }
  }
  if (now) {
    if (typeof now.dispatchEvent === "function") {
      fire(now, new FocusEvent("focus", { composed: true, relatedTarget: was }));
      fire(now, new FocusEvent("focusin", { bubbles: true, composed: true, relatedTarget: was }));
    }
    if (typeof now._focusGained === "function" && focusedElement() === now) now._focusGained();
  }
}

const tag = (element) => String(element.tagName || "").toUpperCase();
const attribute = (element, name) => (typeof element.getAttribute === "function" ? attributeValue(element, name) : null);

// The element an event at `node` bubbles to next: its parent, and for the screen the page never attached, <body> (where
// index.js's dispatch takes it).
function parentOf(node) {
  const parent = flatParent(node);
  if (parent) return parent;
  const document = globalThis.document;
  return node === theScreen() && document ? document.body : null;
}

function inDocument(element) {
  const document = globalThis.document;
  if (!document) return false;
  if (element === theScreen() && !element.parentNode) return true;
  return typeof document.contains === "function" && (document.contains(element) || (anyShadow() && element.isConnected === true && isSlotted(element)));
}

// Rendered: neither it nor an ancestor display: none, and its visibility -- inherited, so the nearest that sets one -- not
// hidden or collapse.
function rendered(element) {
  let visibility = "";
  for (let node = element; node && node.nodeType === 1; node = parentOf(node)) {
    if (String(cascadedValue(node, "display") ?? "").trim().toLowerCase() === "none") return false;
    if (!visibility) visibility = String(cascadedValue(node, "visibility") ?? "").trim().toLowerCase();
  }
  return visibility !== "hidden" && visibility !== "collapse";
}

function focusedByDefault(element) {
  switch (tag(element)) {
    case "A": case "AREA": return attribute(element, "href") !== null;
    case "BUTTON": case "SELECT": case "TEXTAREA": case "IFRAME": return true;
    case "INPUT": return String(attribute(element, "type") ?? "").trim().toLowerCase() !== "hidden";
    case "SUMMARY": {
      const parent = element.parentNode;
      if (!parent || tag(parent) !== "DETAILS") return false;
      return (parent.childNodes || []).find((child) => tag(child) === "SUMMARY") === element;
    }
  }
  const editable = attribute(element, "contenteditable");
  return editable !== null && ["", "true", "plaintext-only"].includes(String(editable).toLowerCase());
}

// How many times focus has moved (index.js holds a mouse press's mousedown back and compares it).
let generation = 0;
export function focusGeneration() {
  return generation;
}

/// Whether focus() can focus `element`.
export function focusable(element) {
  if (!element || typeof element !== "object" || element.nodeType !== 1) return false;
  if (!inDocument(element) || !rendered(element) || isActuallyDisabled(element)) return false;
  return tabindexValue(element) !== null || focusedByDefault(element);
}

/// HTMLElement.focus(): the element, if it can be focused.
export function focusElement(element) {
  const target = delegate(element) || element;
  if (focusable(target)) moveFocus(target);
}

// A host whose shadow tree was made with `delegatesFocus` gives the focus to the first in it that takes it, or leaves it
// where it is when that is in the tree already.
function delegate(element) {
  const shadow = shadowOf(element);
  if (shadow === null || !shadow.delegatesFocus) return null;
  const has = focusedElement();
  for (let node = has; node; node = parentThroughShadow(node)) if (node === shadow) return has;
  const first = (node) => {
    for (const child of flatChildren(node)) {
      if (child.nodeType !== 1) continue;
      const found = delegate(child) || (focusable(child) ? child : first(child));
      if (found) return found;
    }
    return null;
  };
  return first(element);
}

/// A press at `target` (a mousedown no listener cancelled; a tap whose pointerdown none did): focus to the nearest
/// focusable element it is in -- one that already has focus keeps it -- else away from the focused element.
export function focusForPress(target) {
  for (let node = target; node; node = parentOf(node)) {
    const into = delegate(node);
    if (into || focusable(node)) {
      moveFocus(into || node);
      return;
    }
  }
  moveFocus(null);
}

/// Focus away from `element` if it has it.
export function blurElement(element) {
  const focused = focusedElement();
  if (focused !== null && (focused === element || retarget(focused, element) === element)) moveFocus(null);
}
