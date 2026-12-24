// Easing functions (CSS Easing 2): how far along a value is when its animation is `t` of the way through.
import { splitTopLevel } from "./cssom.js";

const NAMED = {
  linear: null, ease: [0.25, 0.1, 0.25, 1], "ease-in": [0.42, 0, 1, 1], "ease-out": [0, 0, 0.58, 1], "ease-in-out": [0.42, 0, 0.58, 1],
};
const POSITIONS = /^(?:start|end|jump-start|jump-end|jump-both|jump-none)$/;

function bezier(x1, y1, x2, y2) {
  const at = (a, b, s) => ((1 - 3 * b + 3 * a) * s + (3 * b - 6 * a)) * s * s + 3 * a * s;
  const slope = (a, b, s) => 3 * (1 - 3 * b + 3 * a) * s * s + 2 * (3 * b - 6 * a) * s + 3 * a;
  return (t) => {
    // Before and after the curve, along its tangent at the end.
    if (t <= 0) return t * (x1 > 0 ? y1 / x1 : y1 === 0 && x2 > 0 ? y2 / x2 : 0);
    if (t >= 1) return 1 + (t - 1) * (x2 < 1 ? (y2 - 1) / (x2 - 1) : y2 === 1 && x1 < 1 ? (y1 - 1) / (x1 - 1) : 0);
    let s = t;
    for (let i = 0; i < 8; i++) {
      const off = at(x1, x2, s) - t;
      if (Math.abs(off) < 1e-7) return at(y1, y2, s);
      const d = slope(x1, x2, s);
      if (Math.abs(d) < 1e-6) break;
      s -= off / d;
    }
    let low = 0;
    let high = 1;
    s = t;
    for (let i = 0; i < 40; i++) {
      if (at(x1, x2, s) < t) low = s; else high = s;
      s = (low + high) / 2;
    }
    return at(y1, y2, s);
  };
}

function steps(count, position) {
  const rises = position === "start" || position === "jump-start" || position === "jump-both";
  const jumps = position === "jump-both" ? count + 1 : position === "jump-none" ? count - 1 : count;
  return (t, before) => {
    let step = Math.floor(t * count);
    if (rises) step++;
    if (before && Number.isInteger(t * count)) step--;
    if (t >= 0 && step < 0) step = 0;
    if (t <= 1 && step > jumps) step = jumps;
    return step / jumps;
  };
}

// `linear(0, 0.8 25%, 1)`: its points, one without a place set evenly between those that have one.
function points(items) {
  const list = [];
  for (const item of items) {
    const words = item.trim().split(/\s+/);
    const places = words.filter((word) => word.endsWith("%")).map((word) => parseFloat(word) / 100);
    const outputs = words.filter((word) => !word.endsWith("%"));
    if (outputs.length !== 1 || outputs[0] === "" || places.length > 2 || ![Number(outputs[0]), ...places].every(Number.isFinite)) return null;
    for (const place of places.length > 0 ? places : [null]) list.push({ x: place, y: Number(outputs[0]) });
  }
  if (list.length < 2) return null;
  list[0].x ??= 0;
  list[list.length - 1].x ??= 1;
  let most = -Infinity;
  for (const point of list) if (point.x !== null) most = point.x = Math.max(most, point.x);
  for (let i = 1; i < list.length; i++) {
    if (list[i].x !== null) continue;
    let next = i;
    while (list[next].x === null) next++;
    const from = list[i - 1].x;
    for (let k = i; k < next; k++) list[k].x = from + ((list[next].x - from) * (k - i + 1)) / (next - i + 1);
  }
  return (t) => {
    let i = list.findLastIndex((point) => point.x <= t);
    i = Math.max(0, Math.min(list.length - 2, i));
    const [a, b] = [list[i], list[i + 1]];
    return a.x === b.x ? b.y : a.y + ((b.y - a.y) * (t - a.x)) / (b.x - a.x);
  };
}

const LINEAR = (t) => t;
const made = new Map();

/// The function of an easing's `text`, `(t, before) => how far`, `before` being whether the animation has yet to start; or
/// null where the text is no easing.
export function easingOf(text) {
  const key = String(text).trim().toLowerCase();
  let easing = made.get(key);
  if (easing === undefined) {
    easing = read(key);
    if (made.size < 512) made.set(key, easing);
  }
  return easing;
}

function read(text) {
  if (text in NAMED) return NAMED[text] === null ? LINEAR : bezier(...NAMED[text]);
  if (text === "step-start") return steps(1, "start");
  if (text === "step-end") return steps(1, "end");
  const call = /^(cubic-bezier|steps|linear)\((.*)\)$/s.exec(text);
  if (call === null) return null;
  const parts = splitTopLevel(call[2], ",").map((part) => part.trim());
  if (call[1] === "linear") return points(parts);
  if (call[1] === "cubic-bezier") {
    const numbers = parts.map((part) => (part === "" ? NaN : Number(part)));
    const [x1, , x2] = numbers;
    return numbers.length === 4 && numbers.every(Number.isFinite) && x1 >= 0 && x1 <= 1 && x2 >= 0 && x2 <= 1 ? bezier(...numbers) : null;
  }
  const [count, position = "end"] = [Number(parts[0]), parts[1]];
  if (parts.length > 2 || !Number.isInteger(count) || count < (position === "jump-none" ? 2 : 1) || !POSITIONS.test(position)) return null;
  return steps(count, position);
}
