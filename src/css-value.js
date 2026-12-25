// A CSS value as a style declaration reads it back (CSSOM 6.7.2, serializing a CSS value), as far as its tokens go: a number
// with its zero before the point and no more digits than it needs, units in lower case, a zero length as `0px`, a hex
// colour as `rgb()`, an address in quotes, one space after a comma. Not done: what a grammar of each property would take --
// reordering a shorthand's parts, filling in or dropping its defaults, refusing a value the property does not have.
//
// GSAP 1.x asks a browser whether it has `opacity` by the style of `<a style="opacity:.55">` reading "0.55", and was told
// it has not: it went on to write Internet Explorer's `filter`, and every fade threw. Libraries compare what they read with
// what a browser writes the same way.

// A number: sign, digits, exponent. An `e` with no digits after it begins a unit.
const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy;
const IDENTIFIER = /-{0,2}(?:[a-z_\u0080-\uffff]|\\.)(?:[\w\u0080-\uffff-]|\\.)*/iy;
const UNIT = /[a-z]+|%/iy;
const HEX = /#([\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])/iy;
const SPACE = /\s+/y;

// Whose values are names, strings or text of the page's: a number in one is not a number.
const VERBATIM = new Set(["fontFamily", "content", "animation", "animationName", "gridArea", "gridTemplateAreas", "gridRow", "gridColumn",
  "quotes", "willChange", "transitionProperty", "counterReset", "counterIncrement", "containerName", "d", "offsetPath", "cssText"]);
// Whose numbers are integers, however large, and not written with an exponent.
const INTEGER = new Set(["zIndex", "order", "columnCount", "orphans", "widows"]);
// Whose bare zeros are lengths.
const LENGTH = /^(?:top|right|bottom|left|width|height|(?:min|max)[A-Z]\w*|(?:margin|padding|inset|scrollMargin|scrollPadding)\w*|border(?:\w*(?:Width|Radius))?|outline(?:Width|Offset)?|fontSize|letterSpacing|wordSpacing|textIndent|(?:row|column)?[gG]ap|columnWidth|transformOrigin|perspectiveOrigin|perspective|backgroundPosition|objectPosition|boxShadow|textShadow|blockSize|inlineSize)$/;
// The same inside a function, and those whose bare zero is an angle; of rotate3d()'s four the last is one.
const LENGTH_FUNCTION = /^(?:translate(?:x|y|z|3d)?|perspective|inset|rect|circle|ellipse|polygon|blur|drop-shadow)$/;
const ANGLE_FUNCTION = /^(?:rotate(?:x|y|z)?|skew(?:x|y)?|hue-rotate)$/;

// Six significant digits, as Chromium writes a number (C's %g): 0.123457, 1e-05, 1.23457e+06.
export function numberText(value) {
  if (Number.isInteger(value) && value > -1e6 && value < 1e6) return String(value === 0 ? 0 : value);
  const digits = Number(value.toPrecision(6));
  const size = Math.abs(digits);
  if (size >= 1e-4 && size < 1e6) return String(digits);
  const [mantissa, power] = value.toExponential(5).split("e");
  return `${Number(mantissa)}e${power[0]}${power.slice(1).padStart(2, "0")}`;
}

function hexColour(digits) {
  const full = digits.length < 6 ? digits.replace(/./g, "$&$&") : digits;
  const part = (i) => parseInt(full.slice(i, i + 2), 16);
  return rgbText(part(0), part(2), part(4), full.length === 6 ? 255 : part(6));
}

/// A colour of `red`, `green`, `blue` and `alpha`, bytes, as CSS text; `exact` is the alpha it was given as, of 0 to 1.
export function rgbText(red, green, blue, alpha, exact = null) {
  const rgb = `${red}, ${green}, ${blue}`;
  if (alpha === 255 && (exact ?? 1) === 1) return `rgb(${rgb})`;
  if (exact !== null) return `rgba(${rgb}, ${numberText(exact)})`;
  // The fewest of two or three decimals that are still this alpha (CSSOM, serializing <alphavalue>).
  const two = Math.round((alpha * 100) / 255) / 100;
  const value = Math.round(two * 255) === alpha ? two : Math.round((alpha * 1000) / 255) / 1000;
  return `rgba(${rgb}, ${value})`;
}

/// `text` with the addresses in it resolved against `base`, as those a style sheet's file writes are against the file's own.
export const resolvedAddresses = (text, base) => (!/url\(/i.test(text) ? text
  : text.replace(/url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)]*?))\s*\)/gi, (whole, ...inner) => {
    try { return `url("${new URL(inner.slice(0, 3).find((address) => address !== undefined), base).href}")`; } catch (_) { return whole; }
  }));

function canonicalTokens(key, text) {
  const out = [];
  // The functions around the place read, each its name and how many commas have gone by.
  const functions = [];
  let at = 0;
  const take = (pattern) => {
    pattern.lastIndex = at;
    const found = pattern.exec(text);
    if (found !== null) at = pattern.lastIndex;
    return found;
  };
  const quoted = () => {
    const quote = text[at];
    let end = at + 1;
    while (end < text.length && text[end] !== quote) end += text[end] === "\\" ? 2 : 1;
    const string = text.slice(at, end + 1);
    at = end + 1;
    return string;
  };
  const address = () => {
    // Up to the parenthesis that closes it; in quotes it can hold one.
    take(SPACE);
    let inner;
    if (text[at] === "\"" || text[at] === "'") {
      inner = quoted().slice(1, -1);
      const close = text.indexOf(")", at);
      at = close < 0 ? text.length : close + 1;
    } else {
      const close = text.indexOf(")", at);
      inner = text.slice(at, close < 0 ? text.length : close).trim();
      at = close < 0 ? text.length : close + 1;
    }
    out.push(`url("${inner.replace(/(^|[^\\])"/g, "$1\\\"")}")`);
  };
  while (at < text.length) {
    const c = text[at];
    if (c === "\"" || c === "'") { out.push(quoted()); continue; }
    if ((c === " " || c < " ") && take(SPACE) !== null) {
      const before = out[out.length - 1];
      if (at < text.length && text[at] !== ")" && text[at] !== "," && before !== "(" && before !== ", ") out.push(" ");
      continue;
    }
    const hex = c === "#" ? take(HEX) : null;
    if (hex !== null) { out.push(hexColour(hex[1])); continue; }
    const inside = functions[functions.length - 1];
    const number = (c >= "0" && c <= "9") || c === "." || c === "-" || c === "+" ? take(NUMBER) : null;
    if (number !== null) {
      const value = Number(number[0]);
      const unit = take(UNIT)?.[0].toLowerCase() ?? "";
      if (unit === "" && value === 0) {
        const angle = inside && (ANGLE_FUNCTION.test(inside.name) || (inside.name === "rotate3d" && inside.commas === 3));
        const length = inside ? LENGTH_FUNCTION.test(inside.name) : LENGTH.test(key);
        out.push(angle ? "0deg" : length ? "0px" : "0");
      } else if (unit === "%" && !inside && /^opacity$/.test(key)) {
        out.push(numberText(value / 100));
      } else if (unit === "" && INTEGER.has(key) && Number.isInteger(value)) {
        out.push(String(Math.max(-2147483648, Math.min(2147483647, value))));
      } else {
        out.push(numberText(value) + unit);
      }
      continue;
    }
    const name = take(IDENTIFIER);
    if (name !== null) {
      if (text[at] !== "(") { out.push(name[0]); continue; }
      at++;
      const lower = name[0].toLowerCase();
      if (lower === "url") { address(); continue; }
      // A custom property's name and what it falls back to are the page's.
      functions.push({ name: lower, commas: 0 });
      out.push(name[0], "(");
      continue;
    }
    at++;
    if (c === "(") { functions.push({ name: "", commas: 0 }); out.push("("); }
    else if (c === ")") { functions.pop(); out.push(")"); }
    else if (c === ",") { if (inside) inside.commas++; out.push(", "); }
    else out.push(c);
  }
  return out.join("");
}

// A page animating a style writes the same few shapes of value again and again, and most are written as they read.
const PLAIN = /^(?:-?(?:0(?=[.])|[1-9]\d{0,3})(?:\.\d?[1-9])?(?:px|em|%|s|vw|vh)|[a-z-]+)$/;
// The like of `translate(12.5px, 0px) scale(1.25)`: numbers of six digits at most, none a zero without a unit.
const PLAIN_FUNCTIONS = /^(?:(?:^|(?!^) )[a-z]+(?:[XYZ]|3d)?\((?:(?:(?!\()|, )(?:0(?:px|%|deg)|-?(?:[1-9]\d{0,2}(?:\.\d{0,2}[1-9])?|0\.\d{0,2}[1-9])(?:px|%|deg|rad|em)?)(?=[,)]))+\))+$/;
const kept = new Map();
const KEPT = 2048;

/// `text`, set for the property kept under `key`, as reading the property answers it.
export function canonicalValue(key, text) {
  const value = text.trim();
  if ((PLAIN.test(value) && !(key === "opacity" && value.endsWith("%"))) || (key === "transform" && PLAIN_FUNCTIONS.test(value)) || VERBATIM.has(key) || value.includes("var(")) return value;
  const id = `${key}:${value}`;
  let canonical = kept.get(id);
  if (canonical === undefined) {
    canonical = canonicalTokens(key, value);
    if (kept.size >= KEPT) kept.clear();
    kept.set(id, canonical);
  }
  return canonical;
}
