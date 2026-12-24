// A `transform` list as its matrix (CSS Transforms 1 and 2), as a computed style writes it: `matrix(a, b, c, d, e, f)`, or
// `matrix3d()` of sixteen where a function of it is a 3D one. The layout has the same functions in the plane (layout.js,
// transformOf); this is what a page reads back.
import { numberText } from "./css-value.js";
import { splitTopLevel } from "./cssom.js";

const ANGLES = { deg: Math.PI / 180, grad: Math.PI / 200, rad: 1, turn: 2 * Math.PI };
const angleOf = (text) => {
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|grad|rad|turn)?$/i.exec(text);
  if (match === null || (match[2] === undefined && Number(match[1]) !== 0)) return NaN;
  return Number(match[1]) * (match[2] === undefined ? 1 : ANGLES[match[2].toLowerCase()]);
};
// A quarter turn's sine and cosine are exactly 0 and 1.
const exact = (v) => (Math.abs(v) < 1e-12 ? 0 : v);

const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// a . b, both column by column.
function product(a, b) {
  const out = new Array(16).fill(0);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 4; i++) out[column * 4 + row] += a[i * 4 + row] * b[column * 4 + i];
    }
  }
  return out;
}
const moved = (x, y, z) => { const m = identity(); m[12] = x; m[13] = y; m[14] = z; return m; };
const scaled = (x, y, z) => { const m = identity(); m[0] = x; m[5] = y; m[10] = z; return m; };
const skewed = (x, y) => { const m = identity(); m[4] = Math.tan(x); m[1] = Math.tan(y); return m; };
function turned(x, y, z, angle) {
  const length = Math.hypot(x, y, z);
  if (length === 0) return identity();
  const [u, v, w] = [x / length, y / length, z / length];
  const c = exact(Math.cos(angle));
  const s = exact(Math.sin(angle));
  const t = 1 - c;
  return [
    t * u * u + c, t * u * v + s * w, t * u * w - s * v, 0,
    t * u * v - s * w, t * v * v + c, t * v * w + s * u, 0,
    t * u * w + s * v, t * v * w - s * u, t * w * w + c, 0,
    0, 0, 0, 1,
  ];
}

/// The matrix of `text` on a box of `width` x `height`, or null where it is `none` or no transform. `lengthOf(text, basis)`
/// is a length in px, a percentage being of `basis`.
export function transformMatrix(text, lengthOf, width, height) {
  if (/^\s*none\s*$/i.test(text)) return null;
  let matrix = identity();
  let flat = true;
  for (const call of splitTopLevel(text, " ").join(" ").match(/[a-z0-9]+\((?:[^()]|\([^()]*\))*\)/gi) ?? []) {
    const name = call.slice(0, call.indexOf("(")).toLowerCase();
    const parts = splitTopLevel(call.slice(call.indexOf("(") + 1, -1), ",");
    const number = (i, fallback = NaN) => (parts[i] === undefined ? fallback : parts[i].endsWith("%") ? parseFloat(parts[i]) / 100 : Number(parts[i]));
    const angle = (i) => (parts[i] === undefined ? 0 : angleOf(parts[i]));
    const length = (i, basis) => (parts[i] === undefined ? 0 : lengthOf(parts[i], basis) ?? NaN);
    let next;
    switch (name) {
      case "matrix": { const n = [0, 1, 2, 3, 4, 5].map((i) => number(i)); next = [n[0], n[1], 0, 0, n[2], n[3], 0, 0, 0, 0, 1, 0, n[4], n[5], 0, 1]; break; }
      case "matrix3d": next = Array.from({ length: 16 }, (_, i) => number(i)); break;
      case "translate": next = moved(length(0, width), length(1, height), 0); break;
      case "translatex": next = moved(length(0, width), 0, 0); break;
      case "translatey": next = moved(0, length(0, height), 0); break;
      case "translatez": next = moved(0, 0, length(0, null)); break;
      case "translate3d": next = moved(length(0, width), length(1, height), length(2, null)); break;
      case "scale": next = scaled(number(0), number(1, number(0)), 1); break;
      case "scalex": next = scaled(number(0), 1, 1); break;
      case "scaley": next = scaled(1, number(0), 1); break;
      case "scalez": next = scaled(1, 1, number(0)); break;
      case "scale3d": next = scaled(number(0), number(1), number(2)); break;
      case "rotate": case "rotatez": next = turned(0, 0, 1, angle(0)); break;
      case "rotatex": next = turned(1, 0, 0, angle(0)); break;
      case "rotatey": next = turned(0, 1, 0, angle(0)); break;
      case "rotate3d": next = turned(number(0), number(1), number(2), angle(3)); break;
      case "skew": next = skewed(angle(0), angle(1)); break;
      case "skewx": next = skewed(angle(0), 0); break;
      case "skewy": next = skewed(0, angle(0)); break;
      case "perspective": {
        next = identity();
        if (!/^none$/i.test(parts[0] ?? "")) next[11] = -1 / Math.max(1, length(0, null));
        break;
      }
      default: return null;
    }
    if (!next.every(Number.isFinite)) return null;
    if (/3d$|z$|^rotate[xy]$|^perspective$/.test(name) ) flat = false;
    matrix = product(matrix, next);
  }
  const written = (indices) => indices.map((i) => numberText(Math.round(matrix[i] * 1e12) / 1e12)).join(", ");
  return flat ? `matrix(${written([0, 1, 4, 5, 12, 13])})` : `matrix3d(${written(matrix.map((_, i) => i))})`;
}
