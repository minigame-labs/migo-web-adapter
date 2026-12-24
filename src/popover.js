// The Popover API (HTML 6.12): `showPopover()`, `hidePopover()`, `togglePopover()` and the `popover` attribute. An element with
// it is not rendered until it is shown (style-sheets.js) and matches `:popover-open` while it is (query.js); the page hears
// `beforetoggle`, which can keep one from being shown, and `toggle`. An "auto" one closes the others that hold it not.
import { ToggleEvent } from "./events.js";
import { styleSheetsChanged } from "./style-sheets.js";
import { openPopovers, popoverKind } from "./popover-state.js";
import DOMException from "./dom-exception.js";

// The toggle events of one task are told as one, from the first state to the last.
const telling = new Map();
function tellToggle(element, oldState, newState) {
  const queued = telling.get(element);
  if (queued) { queued.newState = newState; return; }
  const change = { oldState, newState };
  telling.set(element, change);
  setTimeout(() => { telling.delete(element); element.dispatchEvent(new ToggleEvent("toggle", change)); }, 0);
}

function check(element, method, open) {
  const refuse = (message, name) => new DOMException(`Failed to execute '${method}' on 'HTMLElement': ${message}`, name);
  if (popoverKind(element) === null) throw refuse("Not supported on elements that are not popovers.", "NotSupportedError");
  if (openPopovers.has(element) !== open) return false;
  if (!element.isConnected) throw refuse("Invalid on disconnected popover elements.", "InvalidStateError");
  return true;
}

function hide(element) {
  element.dispatchEvent(new ToggleEvent("beforetoggle", { oldState: "open", newState: "closed" }));
  if (!openPopovers.delete(element)) return;
  styleSheetsChanged();
  tellToggle(element, "open", "closed");
}

function show(element, method) {
  if (!check(element, method, false)) return;
  if (!element.dispatchEvent(new ToggleEvent("beforetoggle", { cancelable: true, oldState: "closed", newState: "open" }))) return;
  if (!check(element, method, false)) return;
  if (popoverKind(element) === "auto") for (const other of [...openPopovers].reverse()) if (popoverKind(other) !== "manual" && !other.contains(element)) hide(other);
  openPopovers.add(element);
  styleSheetsChanged();
  tellToggle(element, "closed", "open");
}

export function installPopover(HTMLElement) {
  Object.defineProperties(HTMLElement.prototype, Object.getOwnPropertyDescriptors({
    showPopover() { show(this, "showPopover"); },
    hidePopover() { if (check(this, "hidePopover", true)) hide(this); },
    togglePopover(options) {
      const force = typeof options === "boolean" ? options : options && options.force;
      const open = openPopovers.has(this);
      if (open && force !== true) this.hidePopover();
      else if (!open && force !== false) show(this, "togglePopover");
      else check(this, "togglePopover", open);
      return openPopovers.has(this);
    },
  }));
}
