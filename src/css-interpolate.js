// A value part of the way from one computed value to another (CSS Values 4, 3; CSS Transforms 1, 11-13; Filter Effects 1).
//
// Two values that are written alike -- the same words, numbers and colours in the same places -- have each number and colour
// between those of the two; a transform or a filter goes function by function, and two transforms of different functions as
// their matrices do. Values that are not alike have nothing between them.
//
// Not done: what lies between two different lists of 3D transform functions, which changes over halfway.
import { computedColour, isColour } from "./css-colour.js";
import { splitTopLevel } from "./cssom.js";
import { numberText, rgbText } from "./css-value.js";

const mix = (a, b, p) => a + (b - a) * p;

// ---- a value's tokens -----------------------------------------------------------------------------------------------------

const NUMBER = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z]+|%)?$/i;
const TOKEN = /url\((?:"[^"]*"|'[^']*'|[^)]*)\)|"[^"]*"|'[^']*'|calc\((?:[^()]|\([^()]*\))*\)|(?:rgb|hsl|hwb)a?\([^()]*\)|#[\da-f]{3,8}\b|[a-z-]+\(|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:[a-z]+|%)?|[a-z_-][\w-]*|[(),/]/gi;

// A length and a percentage are one number with two parts; any other unit is a number of its own.
function numberOf(text) {
  const calc = /^calc\((.*)\)$/is.exec(text);
  if (calc !== null) {
    const sum = { px: 0, percent: 0 };
    const parts = calc[1].trim().split(/\s+(?=[+-]\s)/);
    for (const part of parts) {
      const found = NUMBER.exec(part.replace(/^([+-])\s+/, "$1"));
      const kind = found && ({ px: "px", "%": "percent" })[found[2]?.toLowerCase()];
      if (!kind) return null;
      sum[kind] += Number(found[1]);
    }
    return { ...sum, unit: "length" };
  }
  const [, amount, unit = ""] = NUMBER.exec(text) ?? [];
  if (amount === undefined) return null;
  const lower = unit.toLowerCase();
  if (lower === "px") return { px: Number(amount), percent: 0, unit: "length" };
  if (lower === "%") return { px: 0, percent: Number(amount), unit: "length" };
  return { value: Number(amount), unit: lower };
}

const channels = (text) => {
  const found = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(computedColour(text) ?? "");
  return found && [Number(found[1]), Number(found[2]), Number(found[3]), found[4] === undefined ? 1 : Number(found[4])];
};

function tokensOf(text) {
  return (text.match(TOKEN) ?? []).map((word) => {
    const number = numberOf(word);
    if (number !== null) return { number };
    if (isColour(word)) {
      const colour = channels(word);
      if (colour !== null) return { colour };
    }
    return { word: word.toLowerCase(), text: word };
  });
}

const lengthText = ({ px, percent }) => (percent === 0 ? `${numberText(px)}px` : px === 0 ? `${numberText(percent)}%`
  : `calc(${numberText(percent)}% + ${numberText(px)}px)`);
const isZero = (n) => n.unit === "" && n.value === 0;

// Between two numbers, or null where they are of different kinds; a bare 0 is one of any.
function betweenNumbers(a, b) {
  if (a.unit !== b.unit) {
    if (isZero(a)) return betweenNumbers(b.unit === "length" ? { px: 0, percent: 0, unit: "length" } : { value: 0, unit: b.unit }, b);
    if (isZero(b)) return betweenNumbers(a, a.unit === "length" ? { px: 0, percent: 0, unit: "length" } : { value: 0, unit: a.unit });
    return null;
  }
  if (a.unit === "length") {
    return (p) => {
      const [px, percent] = [mix(a.px, b.px, p), mix(a.percent, b.percent, p)];
      return px === 0 && percent === 0 && a.percent !== 0 ? "0%" : lengthText({ px, percent });
    };
  }
  return (p) => numberText(mix(a.value, b.value, p)) + a.unit;
}

// Between two colours, each channel by its opacity.
const betweenColours = (a, b) => (p) => {
  const alpha = Math.max(0, Math.min(1, mix(a[3], b[3], p)));
  const at = (i) => (alpha === 0 ? 0 : Math.max(0, Math.min(255, Math.round(mix(a[i] * a[3], b[i] * b[3], p) / alpha))));
  return rgbText(at(0), at(1), at(2), Math.round(alpha * 255), Math.round(alpha * 1000) / 1000);
};

const write = (pieces) => pieces.join(" ").replace(/\( /g, "(").replace(/ ([),])/g, "$1");

function alike(from, to) {
  const [a, b] = [tokensOf(from), tokensOf(to)];
  if (a.length !== b.length || a.length === 0) return null;
  const parts = [];
  let moves = false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].number && b[i].number) {
      const between = betweenNumbers(a[i].number, b[i].number);
      if (between === null) return null;
      parts.push(between);
      moves = true;
    } else if (a[i].colour && b[i].colour) {
      parts.push(betweenColours(a[i].colour, b[i].colour));
      moves = true;
    } else if (a[i].word !== undefined && a[i].word === b[i].word) {
      parts.push(() => a[i].text);
    } else {
      return null;
    }
  }
  return moves ? (p) => write(parts.map((part) => part(p))) : null;
}

// ---- lists of functions ---------------------------------------------------------------------------------------------------

const callsOf = (text) => (/^\s*none\s*$/i.test(text) ? [] : (text.match(/[a-z0-9-]+\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/gi) ?? []).map((call) => {
  const at = call.indexOf("(");
  return { name: call.slice(0, at).toLowerCase(), parts: splitTopLevel(call.slice(at + 1, -1), ",").map((part) => part.trim()), text: call };
}));

const TURNS = { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 };
const degrees = (text) => { const n = numberOf(text); return n === null ? NaN : n.unit === "" ? n.value : n.value * (TURNS[n.unit] ?? NaN); };
const factor = (text) => (text.endsWith("%") ? parseFloat(text) / 100 : Number(text));
const ZERO = "0px";

// What each transform function is one of, and its parts as that one's.
const PRIMITIVES = {
  translate: ([x, y = ZERO]) => ["translate3d", [x, y, ZERO]],
  translatex: ([x]) => ["translate3d", [x, ZERO, ZERO]],
  translatey: ([y]) => ["translate3d", [ZERO, y, ZERO]],
  translatez: ([z]) => ["translate3d", [ZERO, ZERO, z]],
  translate3d: (parts) => ["translate3d", parts],
  scale: ([x, y = x]) => ["scale3d", [x, y, "1"].map(factor)],
  scalex: ([x]) => ["scale3d", [factor(x), 1, 1]],
  scaley: ([y]) => ["scale3d", [1, factor(y), 1]],
  scalez: ([z]) => ["scale3d", [1, 1, factor(z)]],
  scale3d: (parts) => ["scale3d", parts.map(factor)],
  rotate: ([a]) => ["rotate", [degrees(a)]],
  rotatez: ([a]) => ["rotate", [degrees(a)]],
  rotatex: ([a]) => ["rotatex", [degrees(a)]],
  rotatey: ([a]) => ["rotatey", [degrees(a)]],
  skew: ([x, y = "0deg"]) => ["skew", [degrees(x), degrees(y)]],
  skewx: ([x]) => ["skewx", [degrees(x)]],
  skewy: ([y]) => ["skewy", [degrees(y)]],
  matrix: (parts) => ["matrix", parts.map(Number)],
};
const NEUTRAL = {
  translate3d: [ZERO, ZERO, ZERO], scale3d: [1, 1, 1], rotate: [0], rotatex: [0], rotatey: [0], skew: [0, 0], skewx: [0], skewy: [0], matrix: [1, 0, 0, 1, 0, 0],
};
const WRITTEN = {
  translate3d: (v) => (v[2] === ZERO ? `translate(${v[0]}, ${v[1]})` : `translate3d(${v.join(", ")})`),
  scale3d: (v) => (v[2] === 1 ? `scale(${v[0]}, ${v[1]})` : `scale3d(${v.join(", ")})`),
};
const angles = (name) => (v) => `${name}(${v.map((a) => `${a}deg`).join(", ")})`;

function betweenFunctions(name, a, b) {
  if (name === "matrix") return betweenMatrices(a, b);
  if (name === "translate3d") {
    const parts = a.map((from, i) => {
      const [x, y] = [numberOf(from), numberOf(b[i])];
      return x && y && betweenNumbers(isZero(x) ? numberOf(ZERO) : x, y);
    });
    return parts.every(Boolean) ? (p) => WRITTEN.translate3d(parts.map((part) => part(p))) : null;
  }
  if (![...a, ...b].every(Number.isFinite)) return null;
  const writes = WRITTEN[name] ?? angles({ rotatex: "rotateX", rotatey: "rotateY", skewx: "skewX", skewy: "skewY" }[name] ?? name);
  return (p) => writes(a.map((from, i) => mix(from, b[i], p)));
}

// A matrix in the plane as what it is made of (CSS Transforms 1, 13): a move, two scales, a turn, and what is left.
function decompose([a, b, c, d, e, f]) {
  let [r11, r12, r21, r22] = [a, b, c, d];
  let [sx, sy] = [Math.hypot(r11, r12), Math.hypot(r21, r22)];
  if (r11 * r22 - r12 * r21 < 0) { if (r11 < r22) sx = -sx; else sy = -sy; }
  if (sx) { r11 /= sx; r12 /= sx; }
  if (sy) { r21 /= sy; r22 /= sy; }
  const angle = Math.atan2(r12, r11);
  if (angle) {
    const [sin, cos] = [-r12, r11];
    [r11, r12, r21, r22] = [cos * r11 + sin * r21, cos * r12 + sin * r22, -sin * r11 + cos * r21, -sin * r12 + cos * r22];
  }
  return { e, f, sx, sy, angle: (angle * 180) / Math.PI, r11, r12, r21, r22 };
}

function betweenMatrices(from, to) {
  if (![...from, ...to].every(Number.isFinite)) return null;
  const [a, b] = [decompose(from), decompose(to)];
  // The short way round, and not by mirroring twice.
  if ((a.sx < 0 && b.sy < 0) || (a.sy < 0 && b.sx < 0)) { a.sx = -a.sx; a.sy = -a.sy; a.angle += a.angle < 0 ? 180 : -180; }
  if (!a.angle) a.angle = 360;
  if (!b.angle) b.angle = 360;
  if (Math.abs(a.angle - b.angle) > 180) { if (a.angle > b.angle) a.angle -= 360; else b.angle -= 360; }
  return (p) => {
    const at = (key) => mix(a[key], b[key], p);
    const turn = (at("angle") * Math.PI) / 180;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const [r11, r12, r21, r22] = [at("r11"), at("r12"), at("r21"), at("r22")];
    const [sx, sy] = [at("sx"), at("sy")];
    const m = [(cos * r11 - sin * r12) * sx, (sin * r11 + cos * r12) * sx, (cos * r21 - sin * r22) * sy, (sin * r21 + cos * r22) * sy, at("e"), at("f")];
    return `matrix(${m.map((v) => (Math.abs(v) < 1e-12 ? 0 : v)).join(", ")})`;
  };
}

function betweenTransforms(from, to, matrixOf) {
  const [a, b] = [callsOf(from), callsOf(to)];
  const parts = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const [x, y] = [a[i], b[i]].map((call) => call && PRIMITIVES[call.name]?.(call.parts));
    let between = null;
    if (!a[i] || !b[i] ? x || y : x && y && x[0] === y[0]) {
      const name = (x ?? y)[0];
      between = betweenFunctions(name, x ? x[1] : NEUTRAL[name], y ? y[1] : NEUTRAL[name]);
    } else if (a[i] && b[i] && a[i].name === b[i].name) {
      between = alike(a[i].text, b[i].text);
    }
    if (between === null) {
      // The rest of both as their matrices.
      const [rest, other] = [a, b].map((calls) => matrixOf(calls.slice(i).map((call) => call.text).join(" ") || "none"));
      between = rest && other && betweenMatrices(rest, other);
      if (!between) return null;
      parts.push(between);
      break;
    }
    parts.push(between);
  }
  return parts.length === 0 ? null : (p) => parts.map((part) => part(p)).join(" ");
}

const UNFILTERED = {
  blur: "0px", brightness: "1", contrast: "1", saturate: "1", opacity: "1", grayscale: "0", sepia: "0", invert: "0", "hue-rotate": "0deg",
  "drop-shadow": "rgba(0, 0, 0, 0) 0px 0px 0px",
};

function betweenFilters(from, to) {
  const [a, b] = [callsOf(from), callsOf(to)];
  const parts = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const { name } = a[i] ?? b[i];
    if (a[i] && b[i] && a[i].name !== b[i].name) return null;
    const neutral = `${name}(${UNFILTERED[name]})`;
    const between = alike(a[i]?.text ?? neutral, b[i]?.text ?? neutral);
    if (between === null) return null;
    parts.push(between);
  }
  return parts.length === 0 ? null : (p) => parts.map((part) => part(p)).join(" ");
}

function betweenShadows(from, to) {
  const [a, b] = [from, to].map((text) => (/^\s*none\s*$/i.test(text) ? [] : splitTopLevel(text, ",").map((shadow) => shadow.trim())));
  const parts = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const model = a[i] ?? b[i];
    const nothing = `rgba(0, 0, 0, 0) ${tokensOf(model).slice(1).map((token) => (token.number ? "0px" : token.text)).join(" ")}`;
    const between = alike(a[i] ?? nothing, b[i] ?? nothing);
    if (between === null) return null;
    parts.push(between);
  }
  return parts.length === 0 ? null : (p) => parts.map((part) => part(p)).join(", ");
}

// ---- a property's values --------------------------------------------------------------------------------------------------

const SIGNED = /^(?:margin\w*|inset\w*|top|right|bottom|left|letterSpacing|wordSpacing|textIndent|outlineOffset|zIndex|order|strokeDashoffset|backgroundPosition\w*|objectPosition|transformOrigin|perspectiveOrigin|verticalAlign|translate|rotate|scale|--.*)$/;
const WHOLE = new Set(["zIndex", "order", "columnCount", "orphans", "widows"]);
// Whose values are words, or lists the elements hold; nothing lies between two of them.
const DISCRETE = /^(?:display|position|content|fontFamily|gridTemplateAreas|willChange|cursor|animation\w*|transition\w*)$/;

/// What lies between the values `from` and `to` of `property`, both as they compute: `(p) => value`, p from 0 to 1 and, for an
/// easing that overshoots, past them; null where nothing does. `matrixOf(transform)` is its matrix in the plane, or null.
export function interpolation(property, from, to, matrixOf) {
  if (DISCRETE.test(property)) return null;
  if (property === "visibility") {
    if (from !== "visible" && to !== "visible") return null;
    return (p) => (p <= 0 ? from : p >= 1 ? to : "visible");
  }
  if (property === "transform") return betweenTransforms(from, to, matrixOf);
  if (property === "filter" || property === "backdropFilter") return betweenFilters(from, to);
  if (property === "boxShadow" || property === "textShadow") return betweenShadows(from, to);
  const between = alike(from, to);
  if (between === null) return null;
  if (WHOLE.has(property)) return (p) => String(Math.floor(Number(between(p)) + 0.5));
  if (SIGNED.test(property)) return between;
  return (p) => { const value = between(p); return p >= 0 && p <= 1 ? value : value.replace(/(^|[\s,(])-(?:\d+\.?\d*|\.\d+)(?=px|%|\s|,|\)|$)/g, "$10"); };
}

/// `base` and `value`, both as they compute, added (Web Animations' `composite: "add"`); `value` where they cannot be.
export function added(property, base, value) {
  if (property === "transform" || property === "filter") return /^none$/i.test(base) ? value : /^none$/i.test(value) ? base : `${base} ${value}`;
  const [a, b] = [tokensOf(base), tokensOf(value)];
  if (a.length !== 1 || b.length !== 1 || !a[0].number || !b[0].number || a[0].number.unit !== b[0].number.unit) return value;
  const [x, y] = [a[0].number, b[0].number];
  return x.unit === "length" ? lengthText({ px: x.px + y.px, percent: x.percent + y.percent }) : numberText(x.value + y.value) + x.unit;
}
