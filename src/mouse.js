// What a browser adds to the mouse's down, move and up (UI Events 3.4 and 3.5, Pointer Events 11): how many clicks in a row
// a press is, the `click`, `auxclick`, `contextmenu` and `dblclick` a release makes, the `mouseover`, `mouseenter`, `mouseout`
// and `mouseleave` of a pointer that comes to another element, and the wheel's deltas in the unit Chromium gives.

import { MouseEvent, PointerEvent } from "./events.js";
import { anyShadow, flatParent } from "./shadow-tree.js";

// Two presses of a button are a double click within this time and distance (Windows' defaults, which Chromium takes).
const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_SLOP = 4;

/// DOM `button` as the bit it has in `buttons`: primary 1, auxiliary (middle) 4, secondary (right) 2, back 8, forward 16.
export const buttonBit = (button) => [1, 4, 2, 8, 16][button] || 0;

/// Counts the presses made in a row: `press(button, x, y, time)` answers which one this is, from 1.
export function createClickCounter() {
  let last = null;
  return (button, x, y, time) => {
    const again = last && last.button === button && time - last.time <= DOUBLE_CLICK_MS
      && Math.abs(x - last.x) <= DOUBLE_CLICK_SLOP && Math.abs(y - last.y) <= DOUBLE_CLICK_SLOP;
    last = { button, x, y, time, count: again ? last.count + 1 : 1 };
    return last.count;
  };
}

const parentOf = (node) => (anyShadow() && flatParent(node)) || (typeof node._eventParent === "function" ? node._eventParent() : node.parentNode) || null;

// An element and the elements it is in, itself first.
function lineage(node) {
  const line = [];
  for (; node && node.nodeType === 1 && line.length < 4096; node = parentOf(node)) line.push(node);
  return line;
}

/// Where the click of a press on `down` released on `up` goes: the nearest element that holds both, null when none does.
export function clickTarget(down, up) {
  if (!down || down === up) return up;
  const holders = new Set(lineage(down));
  return lineage(up).find((node) => holders.has(node)) || null;
}

/// The events of a release on `target`, in Chromium's order on Windows, sent with `send(event, target)`. `pointer` is what the
/// click says of the pointer that made it (`pointerId`, `pointerType`).
export function sendClick(send, target, init, pointer) {
  const event = { ...init, ...pointer, bubbles: true, cancelable: true, composed: true };
  if (init.button === 0) {
    send(new PointerEvent("click", event), target);
    if (init.detail === 2) send(new MouseEvent("dblclick", { ...init, bubbles: true, cancelable: true, composed: true }), target);
    return;
  }
  send(new PointerEvent("auxclick", event), target);
  if (init.button === 2) send(new PointerEvent("contextmenu", { ...event, detail: 0 }), target);
}

/// Follows the mouse from element to element: `over(target, init)` tells the one it left and the one it came to.
export function createMouseBoundary(send) {
  let current = null;
  return (target, init) => {
    const from = current;
    if (from === target) return;
    current = target;
    const left = lineage(from);
    const entered = lineage(target);
    const make = (type, relatedTarget) => {
      const bubbles = type === "mouseover" || type === "mouseout";
      return new MouseEvent(type, { ...init, button: 0, detail: 0, movementX: 0, movementY: 0, relatedTarget, bubbles, cancelable: bubbles, composed: bubbles });
    };
    if (from) {
      send(make("mouseout", target), from);
      for (const node of left) if (!entered.includes(node)) send(make("mouseleave", target), node);
    }
    send(make("mouseover", from), target);
    for (const node of entered.reverse()) if (!left.includes(node)) send(make("mouseenter", from), node);
  };
}

// A notch of a wheel: three lines from the host, which Chromium tells the page as 100 pixels, and as 120 in the old deltas.
const PIXELS_PER_LINE = 100 / 3;
const OLD_DELTA_PER_PIXEL = 1.2;

/// A wheel event's deltas as Chromium gives them, always in pixels: a page that does not read `deltaMode` takes three lines
/// for three pixels, and its zoom barely moved.
export function wheelDeltas({ deltaX = 0, deltaY = 0, deltaZ = 0, deltaMode = 0 }, pageWidth, pageHeight) {
  const x = deltaX * (deltaMode === 1 ? PIXELS_PER_LINE : deltaMode === 2 ? pageWidth : 1);
  const y = deltaY * (deltaMode === 1 ? PIXELS_PER_LINE : deltaMode === 2 ? pageHeight : 1);
  const old = (delta) => (delta === 0 ? 0 : -Math.sign(delta) * Math.max(1, Math.round(Math.abs(delta) * OLD_DELTA_PER_PIXEL)));
  return { deltaX: x, deltaY: y, deltaZ, deltaMode: 0, wheelDeltaX: old(x), wheelDeltaY: old(y) };
}
