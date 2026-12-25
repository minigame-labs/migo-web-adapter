// `window.getComputedStyle` (CSSOM 9): each property's value as the page has it now, whatever unit or name it was written with.
//
// Engines read it to turn a touch's page coordinates into canvas coordinates. EaselJS subtracts the canvas's padding and
// border from its bounding rectangle on every pointer event (`Stage._getElementRect`), so without this its handler threw on
// every tap and no display object ever heard a click. An element with a box answers its used padding, border, margin, insets,
// width and height, in px whatever unit they were written in: `* { padding: 0 }` answered "0", and winit, which takes the
// "px" off each to size its canvas, ended Bevy there.
//
// Anything else is what the cascade gives the element (style-sheets.js: its style attribute and the page's style sheets),
// computed: a colour as `rgb()`, a length in px, a time in seconds, a transform as its matrix; and where nothing is said, the
// parent's or the property's initial value (computed-properties.js). `color` was undefined on an element that said nothing of
// it, and "red" or "#fff" on one that did, to a page that takes `rgb(...)` apart.
//
// The style is live, as a browser's is: it holds the element, and finds a value when it is read.
//
// Not done: the pseudo-elements' own rules -- one answers as one no rule makes -- and the shorthands of what no page reads
// (`grid`, `mask`, ...), which answer what was written.
import { updateStyles } from "./animated-values.js";
import { customPropertiesOf, customPropertyOf, declaredValue, valueSaid } from "./style-sheets.js";
import { computedFont } from "./computed-font.js";
import { givenBox, isCanvas, lengthIn, numberIn, timeIn, usedEdges, zoomFactor } from "./layout.js";
import { theScreen } from "./screen.js";
import { insetsOf } from "./offsets.js";
import { INHERITED, INITIAL_VALUES, LONGHANDS, PREFIXED } from "./computed-properties.js";
import { computedColour, isColour } from "./css-colour.js";
import { canonicalValue, numberText } from "./css-value.js";
import { CSSStyleDeclaration, keyOf, nameOf } from "./css-style.js";
import { splitTopLevel } from "./cssom.js";
import { transformMatrix } from "./css-transform.js";
import { documentBaseURI } from "./origin.js";
import { flatParent } from "./shadow-tree.js";

const SIDES = ["Top", "Right", "Bottom", "Left"];
const CORNERS = ["TopLeft", "TopRight", "BottomRight", "BottomLeft"];
const words = (text) => splitTopLevel(text, " ").filter((word) => word !== "");
const items = (text) => splitTopLevel(text, ",").map((item) => item.trim()).filter((item) => item !== "");

// A length as a computed style writes it: Chromium lays out in 64ths of a px and writes six significant digits, the last one
// even where it is as near to two. The 64ths are of the screen's pixels, and of what is
// drawn, `zoom` times as large.
const px = (length, zoom = 1) => {
  const ratio = +globalThis.devicePixelRatio > 0 ? +globalThis.devicePixelRatio : 1;
  const drawn = zoom * ratio;
  if (drawn !== 1) return `${Number((Math.trunc(length * drawn * 64 + Math.sign(length) * 1e-6) / 64 / drawn).toPrecision(6))}px`;
  const size = Math.trunc(length * 64) / 64;
  const written = size.toPrecision(6);
  // A 64th has six decimals: `exact` is all of it, and a tie is a 5 with nothing after it.
  const exact = size.toFixed(6);
  const decimals = (written.split(".")[1] ?? "").length;
  const tie = decimals < 6 && /^50*$/.test(exact.slice(exact.length - 6 + decimals));
  return `${Number(tie && Number(written.at(-1)) % 2 !== 0 ? exact.slice(0, exact.length - 6 + decimals) : written)}px`;
};
// Four sides' values as their shorthand writes them, its repeated ones left out.
const shorthandOf = ([top, right, bottom, left]) => (
  right !== left ? [top, right, bottom, left] : top !== bottom ? [top, right, bottom] : top !== right ? [top, right] : [top]).join(" ");
const ofFour = (text, index) => {
  const [top, right = top, bottom = top, left = right] = words(text);
  return [top, right, bottom, left][index];
};

// ---- a longhand's part of the shorthand it was written in ---------------------------------------------------------------

const LINE_STYLES = /^(?:none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset|auto)$/i;
const MATH = /^(?:calc|min|max|clamp)\(/i;
const isTime = (word) => timeIn(word) !== null;
const EASING = /^(?:ease|linear|ease-in|ease-out|ease-in-out|step-start|step-end|(?:cubic-bezier|steps|linear)\(.*\))$/i;
const LENGTH = /^(?:[+-]?(?:\d+\.?\d*|\.\d+)(?:[a-z]+|%)?|thin|medium|thick|(?:calc|min|max|clamp)\(.*\))$/i;
const colourIn = (text) => words(text).find(isColour);
const styleIn = (text) => words(text).find((word) => LINE_STYLES.test(word));
const widthIn = (text) => words(text).find((word) => LENGTH.test(word) && !isColour(word));

const EACH = {
  transitionDuration: (parts) => parts.filter((word) => isTime(word))[0] ?? "0s",
  transitionDelay: (parts) => parts.filter((word) => isTime(word))[1] ?? "0s",
  transitionTimingFunction: (parts) => parts.find((word) => EASING.test(word)) ?? "ease",
  transitionProperty: (parts) => parts.find((word) => !isTime(word) && !EASING.test(word) && !/^(?:normal|allow-discrete)$/i.test(word)) ?? "all",
};
EACH.animationDuration = EACH.transitionDuration;
EACH.animationDelay = EACH.transitionDelay;
EACH.animationTimingFunction = EACH.transitionTimingFunction;
const ANIMATION_WORDS = {
  animationIterationCount: [(word) => /^(?:infinite|\d+\.?\d*|\.\d+)$/i.test(word) || (MATH.test(word) && !isTime(word)), "1"],
  animationDirection: [(word) => /^(?:normal|reverse|alternate|alternate-reverse)$/i.test(word), "normal"],
  animationFillMode: [(word) => /^(?:none|forwards|backwards|both)$/i.test(word), "none"],
  animationPlayState: [(word) => /^(?:running|paused)$/i.test(word), "running"],
};
for (const [key, [is, initial]] of Object.entries(ANIMATION_WORDS)) EACH[key] = (parts) => parts.find(is) ?? initial;
EACH.animationName = (parts) => parts.find((word) => !isTime(word) && !EASING.test(word)
  && !Object.values(ANIMATION_WORDS).some(([is]) => is(word))) ?? "none";
const eachOf = (key) => (text) => items(text).map((item) => EACH[key](words(item))).join(", ");

const POSITION = /^(?:left|right|top|bottom|center|[+-]?(?:\d+\.?\d*|\.\d+)(?:[a-z]+|%)?|calc\(.*\))$/i;
// A background's layers, each as the words before its `/`, and those after.
const layers = (text) => items(text).map((layer) => splitTopLevel(layer, "/").map(words));
const IMAGE = /^(?:url|(?:-webkit-)?(?:repeating-)?(?:linear|radial|conic)-gradient|(?:-webkit-)?image-set|-webkit-gradient)\(/i;
const REPEAT = /^(?:repeat|no-repeat|repeat-x|repeat-y|space|round)$/i;
const FLEX = (text) => {
  const parts = words(text);
  if (parts.length === 1 && /^none$/i.test(parts[0])) return ["0", "0", "auto"];
  if (parts.length === 1 && /^auto$/i.test(parts[0])) return ["1", "1", "auto"];
  const numbers = parts.filter((word) => /^[+]?(?:\d+\.?\d*|\.\d+)$/.test(word));
  const basis = parts.find((word) => !numbers.includes(word));
  return [numbers[0] ?? "1", numbers[1] ?? "1", basis ?? "0%"];
};

// Each longhand's shorthands, the one that wins first, and how its part is found in the text of one.
const PART_OF = new Map();
const part = (key, shorthand, find) => PART_OF.set(key, [...(PART_OF.get(key) ?? []), [shorthand, find]]);
SIDES.forEach((side, i) => {
  part(`border${side}Color`, `border${side}`, colourIn);
  part(`border${side}Color`, "borderColor", (text) => ofFour(text, i));
  part(`border${side}Color`, "border", colourIn);
});
CORNERS.forEach((corner, i) => part(`border${corner}Radius`, "borderRadius", (text) => {
  const [across, down] = splitTopLevel(text, "/").map((radii) => ofFour(radii, i));
  return down === undefined || down === across ? across : `${across} ${down}`;
}));
part("overflowX", "overflow", (text) => words(text)[0]);
part("overflowY", "overflow", (text) => words(text)[1] ?? words(text)[0]);
part("rowGap", "gap", (text) => words(text)[0]);
part("columnGap", "gap", (text) => words(text)[1] ?? words(text)[0]);
["flexGrow", "flexShrink", "flexBasis"].forEach((key, i) => part(key, "flex", (text) => FLEX(text)[i]));
part("flexDirection", "flexFlow", (text) => words(text).find((word) => /^(?:row|column)/i.test(word)));
part("flexWrap", "flexFlow", (text) => words(text).find((word) => /wrap/i.test(word)));
part("outlineColor", "outline", colourIn);
part("outlineStyle", "outline", styleIn);
part("outlineWidth", "outline", widthIn);
part("textDecorationColor", "textDecoration", colourIn);
part("textDecorationLine", "textDecoration", (text) => words(text).filter((word) => /^(?:underline|overline|line-through|none)$/i.test(word)).join(" ") || undefined);
part("textDecorationStyle", "textDecoration", (text) => words(text).find((word) => /^(?:solid|double|dotted|dashed|wavy)$/i.test(word)));
part("listStyleImage", "listStyle", (text) => words(text).find((word) => IMAGE.test(word)));
part("listStylePosition", "listStyle", (text) => words(text).find((word) => /^(?:inside|outside)$/i.test(word)));
part("listStyleType", "listStyle", (text) => words(text).find((word) => !IMAGE.test(word) && !/^(?:inside|outside)$/i.test(word)));
part("backgroundImage", "background", (text) => layers(text).map((layer) => layer.flat().find((word) => IMAGE.test(word)) ?? "none").join(", "));
part("backgroundPosition", "background", (text) => layers(text).map(([before]) => before.filter((word) => POSITION.test(word)).join(" ") || "0% 0%").join(", "));
part("backgroundSize", "background", (text) => layers(text).map(([, after = []]) => after.filter((word) => POSITION.test(word) || /^(?:auto|cover|contain)$/i.test(word)).join(" ") || "auto").join(", "));
part("backgroundRepeat", "background", (text) => layers(text).map((layer) => layer.flat().filter((word) => REPEAT.test(word)).join(" ") || "repeat").join(", "));
const BOX = /^(?:border|padding|content)-box$/i;
// One box is both the origin and the clip; of two, the first is the origin.
part("backgroundOrigin", "background", (text) => layers(text).map((layer) => layer.flat().find((word) => BOX.test(word)) ?? "padding-box").join(", "));
part("backgroundClip", "background", (text) => layers(text).map((layer) => {
  const said = layer.flat().filter((word) => BOX.test(word) || /^text$/i.test(word));
  return said.find((word) => /^text$/i.test(word)) ?? said[1] ?? said[0] ?? "border-box";
}).join(", "));
part("backgroundAttachment", "background", (text) => layers(text).map((layer) => layer.flat().find((word) => /^(?:scroll|fixed|local)$/i.test(word)) ?? "scroll").join(", "));
for (const key of Object.keys(EACH)) part(key, key.startsWith("animation") ? "animation" : "transition", eachOf(key));

// ---- a shorthand, of its longhands ----------------------------------------------------------------------------------------

const pair = (a, b) => (get) => (get(a) === get(b) ? get(a) : `${get(a)} ${get(b)}`);
const four = (nameOfSide) => (get) => shorthandOf(SIDES.map((side) => get(nameOfSide(side))));
const line = (get, name) => [get(`${name}Width`), get(`${name}Style`), get(`${name}Color`)].join(" ");
// Each of a list's items, its parts that are not what a declaration leaves out; `all` or `none` where there are none.
const listed = (first, keys, empty) => (get) => {
  const columns = keys.map(([key, initial]) => [items(get(key)), initial]);
  return items(get(first)).map((_, i) => columns.map(([values, initial]) => [values[i % values.length], initial])
    .filter(([value, initial]) => value !== initial).map(([value]) => value).join(" ") || empty).join(", ");
};
// A delay is told from a duration by coming after it, so one is written with it.
const timed = (get, prefix) => (key) => (key === `${prefix}Duration` && items(get(`${prefix}Delay`)).some((delay) => delay !== "0s")
  ? items(get(key)).map((v) => (v === "0s" ? "0.0s" : v)).join(", ") : get(key));
const COMPOSED = {
  borderColor: four((side) => `border${side}Color`),
  borderStyle: four((side) => `border${side}Style`),
  borderWidth: four((side) => `border${side}Width`),
  padding: four((side) => `padding${side}`),
  margin: four((side) => `margin${side}`),
  inset: four((side) => side.toLowerCase()),
  border: (get) => {
    const sides = SIDES.map((side) => line(get, `border${side}`));
    return sides.every((side) => side === sides[0]) ? sides[0] : "";
  },
  borderRadius: (get) => {
    const radii = CORNERS.map((corner) => words(get(`border${corner}Radius`)));
    const across = shorthandOf(radii.map((radius) => radius[0]));
    const down = shorthandOf(radii.map((radius) => radius[1] ?? radius[0]));
    return across === down ? across : `${across} / ${down}`;
  },
  overflow: pair("overflowX", "overflowY"),
  gap: pair("rowGap", "columnGap"),
  gridGap: pair("rowGap", "columnGap"),
  gridRowGap: (get) => get("rowGap"),
  gridColumnGap: (get) => get("columnGap"),
  flex: (get) => `${get("flexGrow")} ${get("flexShrink")} ${get("flexBasis")}`,
  flexFlow: (get) => `${get("flexDirection")} ${get("flexWrap")}`,
  outline: (get) => `${get("outlineColor")} ${get("outlineStyle")} ${get("outlineWidth")}`,
  listStyle: (get) => `${get("listStylePosition")} ${get("listStyleImage")} ${get("listStyleType")}`,
  textDecoration: (get) => [get("textDecorationLine"), ...(get("textDecorationStyle") !== "solid" ? [get("textDecorationStyle")] : []),
    ...(get("textDecorationColor") !== get("color") ? [get("textDecorationColor")] : [])].join(" "),
  transition: (get) => listed("transitionProperty", [["transitionProperty", "all"], ["transitionDuration", "0s"],
    ["transitionTimingFunction", "ease"], ["transitionDelay", "0s"]], "all")(timed(get, "transition")).replaceAll("0.0s", "0s"),
  animation: (get) => listed("animationName", [["animationDuration", "0s"], ["animationTimingFunction", "ease"], ["animationDelay", "0s"],
    ["animationIterationCount", "1"], ["animationDirection", "normal"], ["animationFillMode", "none"], ["animationPlayState", "running"],
    ["animationName", "none"]], "none")(timed(get, "animation")).replaceAll("0.0s", "0s"),
  background: (get) => {
    const images = items(get("backgroundImage"));
    const [positions, sizes, repeats, attachments, origins, clips] = ["Position", "Size", "Repeat", "Attachment", "Origin", "Clip"].map((name) => items(get(`background${name}`)));
    const at = (list, i) => list[i % list.length];
    return images.map((image, i) => `${i === images.length - 1 ? `${get("backgroundColor")} ` : ""}${image} ${at(repeats, i)} ${at(attachments, i)} ${at(positions, i)} / ${at(sizes, i)} ${at(origins, i)} ${at(clips, i)}`).join(", ");
  },
  wordWrap: (get) => get("overflowWrap"),
};
for (const side of SIDES) COMPOSED[`border${side}`] = (get) => line(get, `border${side}`);
COMPOSED.webkitTextStroke = (get) => `${get("webkitTextStrokeWidth")} ${get("webkitTextStrokeColor")}`;
// A line of text is horizontal here and runs from the left, so a logical property is the one of its side.
for (const [axis, start, end, size] of [["Block", "Top", "Bottom", "height"], ["Inline", "Left", "Right", "width"]]) {
  COMPOSED[`${axis.toLowerCase()}Size`] = (get) => get(size);
  for (const [name, side] of [["margin*", 0], ["padding*", 0], ["inset*", 1]]) {
    const at = (Side) => (side === 1 ? Side.toLowerCase() : name.replace("*", Side));
    COMPOSED[name.replace("*", `${axis}Start`)] = (get) => get(at(start));
    COMPOSED[name.replace("*", `${axis}End`)] = (get) => get(at(end));
    COMPOSED[name.replace("*", axis)] = pair(at(start), at(end));
  }
  for (const of of ["Color", "Style", "Width"]) {
    COMPOSED[`border${axis}Start${of}`] = (get) => get(`border${start}${of}`);
    COMPOSED[`border${axis}End${of}`] = (get) => get(`border${end}${of}`);
    COMPOSED[`border${axis}${of}`] = pair(`border${start}${of}`, `border${end}${of}`);
  }
  COMPOSED[`border${axis}Start`] = (get) => line(get, `border${start}`);
  COMPOSED[`border${axis}End`] = (get) => line(get, `border${end}`);
}

// ---- one value, computed ------------------------------------------------------------------------------------------------

const FONT = new Set(["font", "fontFamily", "fontSize", "fontStretch", "fontStyle", "fontVariant", "fontWeight", "lineHeight"]);
const COLOURS = new Set([...INITIAL_VALUES.keys()].filter((key) => /Color$|^color$|^fill$|^stroke$/.test(key)));
const TIMES = new Set(["transitionDuration", "transitionDelay", "animationDuration", "animationDelay"]);
const HOLDS_COLOURS = new Set(["backgroundImage", "borderImageSource", "maskImage", "listStyleImage"]);
// Whose words are the page's own, not CSS's: kept in the case they are written in.
const NAMES = /^(?:animationName|content|quotes|grid\w*|containerName|viewTransitionName|counter\w*|willChange|transitionProperty|page|fontFamily)$/;

const RELATIVE = /(^|[\s,(/])([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(em|rem|ex|ch|vw|vh|vmin|vmax|in|cm|mm|q|pt|pc)(?![\w-])/gi;
const COLOUR = /#[\da-f]{3,8}(?![\w-])|(?<![\w-])(?:rgb|hsl|hwb)a?\([^()]*\)|(?<![\w-])[a-z]+(?![\w(-])/gi;
// What of `text` is not in quotes or an address, through `change`; an address through `addressed`.
const apart = (text, change, addressed = (whole) => whole) => text.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|url\((?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^)]*)\))/i)
  .map((piece, i) => (i % 2 === 0 ? change(piece) : /^url\(/i.test(piece) ? addressed(piece) : piece)).join("");
const absolute = (address) => {
  const inner = address.slice(4, -1).trim().replace(/^(["'])(.*)\1$/s, "$2");
  try { return `url("${new URL(inner, documentBaseURI()).href}")`; } catch (_) { return `url("${inner}")`; }
};

const PLACES = { left: "0%", top: "0%", center: "50%", right: "100%", bottom: "100%" };
// `right 10px bottom 20%`: from the left and the top.
function fromSides(parts) {
  const at = [["left", "right"], ["top", "bottom"]].map((sides) => {
    const i = parts.findIndex((word) => sides.includes(word));
    const by = i < 0 || parts[i + 1] === undefined || parts[i + 1] in PLACES ? null : parts[i + 1];
    if (by === null) return i < 0 ? "50%" : PLACES[parts[i]];
    if (parts[i] === sides[0]) return by;
    return by.endsWith("%") && !MATH.test(by) ? `${numberText(100 - parseFloat(by))}%` : `calc(100% - ${by})`;
  });
  return at.join(" ");
}
function placeOf(text) {
  let parts = words(text).map((word) => word.toLowerCase());
  if (parts.length > 2) return fromSides(parts);
  if (parts.length === 1) parts = /^(?:top|bottom)$/.test(parts[0]) ? ["center", parts[0]] : [parts[0], "center"];
  if (/^(?:top|bottom)$/.test(parts[0]) || /^(?:left|right)$/.test(parts[1])) parts.reverse();
  return parts.map((word) => PLACES[word] ?? word).join(" ");
}

// A shadow: its colour first, then its lengths, the ones left out as 0px.
function shadowOf(element, text, lengths) {
  if (/^none$/i.test(text.trim())) return "none";
  return items(text).map((shadow) => {
    const parts = words(shadow);
    const colour = parts.find(isColour) ?? "currentcolor";
    const inset = parts.some((word) => /^inset$/i.test(word));
    const sizes = parts.filter((word) => word !== colour && !/^inset$/i.test(word)).map((word) => lengthsIn(element, word === "0" ? "0px" : word));
    while (sizes.length < lengths) sizes.push("0px");
    return [colourOf(element, colour), ...sizes, ...(inset ? ["inset"] : [])].join(" ");
  }).join(", ");
}

const colourOf = (element, text) => (/^currentcolor$/i.test(text.trim()) ? computedValue(element, "color") : computedColour(text));

// `text` with its lengths in px.
function lengthsIn(element, text) {
  if (MATH.test(text) && !text.includes("%")) {
    const length = lengthIn(element, text);
    if (length !== null) return `${numberText(length)}px`;
    const number = numberIn(element, text);
    if (number !== null) return numberText(number);
  }
  return apart(text, (piece) => piece.replace(RELATIVE, (_, before, amount, unit) => {
    const length = lengthIn(element, amount + unit);
    return length === null ? before + amount + unit : `${before}${numberText(length)}px`;
  }));
}

const DEFAULT_CASE = /^[a-z][a-z-]*$/i;
const clamped = (text) => {
  const value = text.endsWith("%") ? parseFloat(text) / 100 : Number(text);
  return Number.isNaN(value) ? null : numberText(Math.max(0, Math.min(1, value)));
};

const COMPUTE = {
  opacity: (element, text) => clamped(lengthsIn(element, text)),
  zoom: (_, text) => numberText(zoomFactor(text)),
  letterSpacing: (element, text) => { const v = lengthsIn(element, text); return v === "0px" ? "normal" : v; },
  wordSpacing: (element, text) => (/^normal$/i.test(text) ? "0px" : lengthsIn(element, text)),
  strokeWidth: (element, text) => (/^[\d.]+$/.test(text) ? `${text}px` : lengthsIn(element, text)),
  aspectRatio: (_, text) => {
    const ratio = /^([\d.]+)(?:\s*\/\s*([\d.]+))?$/.exec(text);
    return ratio ? `${Number(ratio[1])} / ${Number(ratio[2] ?? 1)}` : text;
  },
  outlineWidth: (element, text) => ({ thin: "1px", medium: "3px", thick: "5px" })[text.toLowerCase()] ?? lengthsIn(element, text),
  boxShadow: (element, text) => shadowOf(element, text, 4),
  textShadow: (element, text) => shadowOf(element, text, 3),
  backgroundPosition: (element, text) => lengthsIn(element, items(text).map(placeOf).join(", ")),
  backgroundRepeat: (_, text) => text.toLowerCase().replace(/repeat-x/g, "repeat no-repeat").replace(/repeat-y/g, "no-repeat repeat")
    .replace(/\brepeat no-repeat\b/g, "repeat-x").replace(/\bno-repeat repeat\b/g, "repeat-y"),
  caretColor: (element, text) => (/^auto$/i.test(text) ? computedValue(element, "color") : undefined),
  transform: (element, text) => {
    const { width, height } = borderBox(element);
    return transformMatrix(text, (length, basis) => lengthIn(element, length, basis), width, height) ?? "none";
  },
  float: (element, text) => (/^(?:absolute|fixed)$/.test(computedValue(element, "position")) ? "none" : text.toLowerCase()),
};
const originOf = (element, text) => {
  const { width, height } = borderBox(element);
  if (!usedEdges(element).box) return lengthsIn(element, placeOf(text));
  const [x, y, z] = words(lengthsIn(element, placeOf(words(text).slice(0, 2).join(" ")))).concat(words(text).slice(2));
  const at = (value, basis) => { const v = lengthIn(element, value, basis); return v === null ? value : `${numberText(v)}px`; };
  return [at(x, width), at(y, height), ...(z !== undefined && z !== "0" && z !== "0px" ? [lengthsIn(element, z)] : [])].join(" ");
};
const FILTER = /([a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/gi;
COMPUTE.filter = COMPUTE.backdropFilter = (element, text) => apart(text, (piece) => piece.replace(FILTER, (_, name, inside) => {
  const lower = name.toLowerCase();
  if (lower === "drop-shadow") return `drop-shadow(${shadowOf(element, inside, 3)})`;
  return `${lower}(${inside.trim().endsWith("%") ? numberText(parseFloat(inside) / 100) : lengthsIn(element, inside.trim())})`;
}), absolute);
COMPUTE.transformOrigin = COMPUTE.perspectiveOrigin = originOf;

function borderBox(element) {
  const { border, box } = usedEdges(element);
  if (!box) return { width: 0, height: 0 };
  return { width: (element.clientWidth || 0) + border.left + border.right, height: (element.clientHeight || 0) + border.top + border.bottom };
}

/// `text`, declared for `key`, as it computes on `element`; null where the property has no such value.
function computed(element, key, text) {
  if (COLOURS.has(key)) {
    const special = COMPUTE[key]?.(element, text);
    if (special !== undefined) return special;
    return /^(?:none|auto)$/i.test(text.trim()) ? text.trim().toLowerCase() : colourOf(element, text);
  }
  const value = canonicalValue(key, text);
  if (key in COMPUTE) return COMPUTE[key](element, value);
  if (TIMES.has(key)) return items(value).map((time) => { const ms = timeIn(time); return ms === null ? (key === "animationDuration" && /^auto$/i.test(time) ? "auto" : "0s") : `${numberText(ms / 1000)}s`; }).join(", ");
  if (key === "animationIterationCount") return items(value).map((count) => (MATH.test(count) ? numberText(Math.max(0, numberIn(element, count) ?? 1)) : count.toLowerCase())).join(", ");
  if (NAMES.test(key)) return value;
  if (DEFAULT_CASE.test(value)) return value.toLowerCase();
  const coloured = HOLDS_COLOURS.has(key)
    ? apart(value, (piece) => piece.replace(COLOUR, (word) => (isColour(word) ? colourOf(element, word) ?? word : word)), absolute)
    : key === "cursor" ? apart(value, (piece) => piece, absolute) : value;
  return lengthsIn(element, coloured);
}

/// The value of `key` as it computes on `element`, before the layout has used it.
export function computedValue(element, key) {
  if (FONT.has(key)) return computedFont(element)[key];
  const inherits = INHERITED.has(key);
  let text = declaredValue(element, key, inherits);
  if (text === "" && PART_OF.has(key)) {
    for (const [shorthand, find] of PART_OF.get(key)) {
      const whole = declaredValue(element, shorthand, inherits);
      if (whole === "") continue;
      text = whole === "inherit" || whole === "initial" ? whole : find(whole) ?? "initial";
      break;
    }
  }
  if (key === "color" && /^currentcolor$/i.test(text)) text = "inherit";
  if (text !== "" && text !== "inherit" && text !== "initial") {
    const value = computed(element, key, text);
    if (value !== null && value !== undefined) return value;
    text = ""; // not a value of the property's: as if it were not there
  }
  if (text === "inherit" || (text === "" && inherits)) {
    const parent = flatParent(element);
    if (parent && parent.nodeType === 1) return computedValue(parent, key);
  }
  if ((key === "overflowX" || key === "overflowY") && isCanvas(element)) return "clip"; // the user agent's style sheet
  const initial = INITIAL_VALUES.get(key) ?? "";
  return initial === "currentcolor" ? computedValue(element, "color") : key in COMPUTE ? COMPUTE[key](element, initial) : initial;
}

// ---- as an animation moves it ------------------------------------------------------------------------------------------------

/// The value of `key` a keyframe that says `text` gives `element`, or, of null, the element's own: as it computes, but a
/// transform, which is still its functions.
export function animationText(element, key, text) {
  if (key.startsWith("--")) return text === null ? customPropertyOf(element, key) : valueSaid(element, key, text, true);
  const inherits = INHERITED.has(key);
  if (text === null && key !== "transform") return computedValue(element, key);
  const said = text === null ? declaredValue(element, key, inherits) : valueSaid(element, key, text, inherits);
  const parent = flatParent(element);
  const above = parent && parent.nodeType === 1 ? parent : null;
  if (said === "inherit" && above !== null) return animationText(above, key, null);
  if (said === "" || said === "inherit" || said === "initial") {
    return key === "transform" ? "none" : key === "color" ? "rgb(0, 0, 0)" : INITIAL_VALUES.get(key) ?? "";
  }
  if (key === "transform") return lengthsIn(element, said);
  if (key === "fontSize") {
    const size = above !== null ? parseFloat(computedFont(above).fontSize) : 16;
    const relative = /^([\d.]+)(em|%)$/i.exec(said);
    return relative ? `${numberText(Number(relative[1]) * (relative[2] === "%" ? size / 100 : size))}px` : lengthsIn(element, said);
  }
  if (key === "fontWeight") return { normal: "400", bold: "700" }[said.toLowerCase()] ?? said;
  if (key === "lineHeight" || key === "fontFamily" || key === "fontStyle") return lengthsIn(element, said);
  return computed(element, key, said) ?? "";
}

/// The six numbers of `transform`'s matrix on `element`, or null for one that is not in the plane.
export function transformOf(element, transform) {
  if (/^none$/i.test(transform)) return [1, 0, 0, 1, 0, 0];
  const matrix = /^matrix\((.*)\)$/.exec(COMPUTE.transform(element, transform));
  return matrix === null ? null : matrix[1].split(",").map(Number);
}

// ---- as the layout uses it ------------------------------------------------------------------------------------------------

// `used` px of `key`, as they were written where that is a length: a margin of 10.3px is not in the 64ths it is laid out in.
function usedOrWritten(element, key, used, zoom) {
  const written = computedValue(element, key);
  return /^-?[\d.]+px$/.test(written) && Math.abs(parseFloat(written) - used) < 1 / 32 ? written : px(used, zoom);
}
const EDGES = /^(padding|margin|border)(Top|Right|Bottom|Left)(Width|Style)?$/;

/// What the style answers for `key`: the used value where the layout has one (CSSOM 9, resolved values).
function resolvedValue(element, key) {
  if (key in COMPOSED) return COMPOSED[key]((longhand) => resolvedValue(element, longhand));
  const edge = EDGES.exec(key);
  if (edge !== null) {
    const edges = usedEdges(element);
    const side = edge[2].toLowerCase();
    if (edge[3] === "Style") return edges.borderStyle[side];
    if (edge[1] === "border" ? edge[3] === "Width" : edge[3] === undefined) {
      const used = edges[edge[1]][side];
      // A percentage or `auto` with no box to resolve it is as it was written.
      return used === null ? computedValue(element, key) : usedOrWritten(element, key, used, edges.zoom);
    }
  }
  switch (key) {
    case "display": return usedEdges(element).display;
    case "boxSizing": return usedEdges(element).boxSizing;
    // Width and height are the layout's, not the declaration's: `100%` or `100vw` computes to the px it fills. They are the
    // content box's, or the border box's where `box-sizing` says a width is.
    case "width": case "height": {
      const edges = usedEdges(element);
      const { padding, border } = edges;
      if (edges.display === "none" && element.isConnected) return computedValue(element, key);
      const [client, a, b] = key === "width" ? ["clientWidth", "left", "right"] : ["clientHeight", "top", "bottom"];
      // `clientWidth` is in whole pixels; and the layout knows how large a canvas is, or an element whose style gives its size.
      const size = isCanvas(element) && edges.box && element !== theScreen() ? edges[key] - border[a] - border[b] : givenBox(element)?.[client] ?? (element[client] || 0);
      if (!edges.box) return `${size}px`;
      return px(Math.max(0, edges.boxSizing === "border-box" ? size + border[a] + border[b] : size - padding[a] - padding[b]), edges.zoom);
    }
    // A flex or grid item's automatic minimum size.
    case "minWidth": case "minHeight": {
      const value = computedValue(element, key);
      return value === "auto" ? (usedEdges(element).item ? "auto" : "0px") : value;
    }
    case "top": case "right": case "bottom": case "left": {
      const used = insetsOf(element);
      return used === null ? computedValue(element, key) : usedOrWritten(element, key, used[key], usedEdges(element).zoom);
    }
    default: return computedValue(element, key);
  }
}

// ---- the declaration --------------------------------------------------------------------------------------------------------

// What each name a page can ask by is kept under: `backgroundColor`, `background-color`, `webkitTransform`, ...
const KEYS = new Map();
for (const key of INITIAL_VALUES.keys()) {
  KEYS.set(key, key);
  KEYS.set(nameOf(key).replace(/^webkit-/, "-webkit-"), key);
}
KEYS.set("cssFloat", "float");
for (const key of INITIAL_VALUES.keys()) if (key.startsWith("webkit")) KEYS.set(`W${key.slice(1)}`, key);
const prefixed = (key) => `webkit${key[0].toUpperCase()}${key.slice(1)}`;
for (const key of PREFIXED) for (const name of [prefixed(key), `W${prefixed(key).slice(1)}`, `-webkit-${nameOf(key)}`]) KEYS.set(name, key);
const NAMES_LISTED = LONGHANDS.map((key) => nameOf(key).replace(/^webkit-/, "-webkit-"));
const INDEX = /^(?:0|[1-9]\d*)$/;

const subjects = new WeakMap(); // the style -> what it is of: { element, pseudo }

const answers = ({ element }) => element.isConnected || isCanvas(element);
function listedNames(subject) {
  return answers(subject) ? [...NAMES_LISTED, ...customPropertiesOf(subject.element)] : [];
}

function valueOf(subject, key) {
  if (!answers(subject)) return "";
  updateStyles();
  const { element, pseudo } = subject;
  if (!pseudo) return resolvedValue(element, key);
  // No box is made for a pseudo-element: it has what its element gives it, and nothing of its own.
  if (FONT.has(key) || INHERITED.has(key)) return resolvedValue(element, key);
  if (key === "content") return "none";
  if (key === "display") return "inline";
  const initial = INITIAL_VALUES.get(key);
  return initial === "currentcolor" ? resolvedValue(element, "color") : initial;
}

const readOnly = () => new DOMException("These styles are computed, and therefore the properties are read-only.", "NoModificationAllowedError");

class ComputedStyle extends CSSStyleDeclaration {
  getPropertyValue(name) {
    const subject = subjects.get(this);
    const text = String(name).trim();
    if (text.startsWith("--")) return answers(subject) ? customPropertyOf(subject.element, text) : "";
    const lower = text.toLowerCase();
    // In CSS's own form: `background-color`, not `backgroundColor`.
    const key = text === lower || !KEYS.has(text) ? KEYS.get(lower) : undefined;
    return key === undefined ? "" : valueOf(subject, key);
  }
  getPropertyPriority() { return ""; }
  setProperty() { throw readOnly(); }
  removeProperty() { throw readOnly(); }
  get cssText() { return ""; }
  set cssText(_) { throw readOnly(); }
  get length() { return listedNames(subjects.get(this)).length; }
  item(index) { return listedNames(subjects.get(this))[index >>> 0] ?? ""; }
  *[Symbol.iterator]() { yield* listedNames(subjects.get(this)); }
}

const OWN_KEYS = [...INITIAL_VALUES.keys(), "cssFloat", ...PREFIXED.map(prefixed)];

// The style's own properties are its indices and every property CSS has, in a browser as here: `Object.keys`, a spread and
// `Array.prototype.slice.call` read them. OpenFL's DOM renderer finds the browser's prefix so,
// `[].slice.call(getComputedStyle(root)).join("").match(/-(moz|webkit|ms)-/)[1]`.
const HANDLER = {
  get(target, key, style) {
    if (typeof key === "string") {
      const property = KEYS.get(key);
      if (property !== undefined) return valueOf(subjects.get(style), property);
      if (INDEX.test(key)) return listedNames(subjects.get(style))[key];
    }
    return Reflect.get(target, key, style);
  },
  has: (target, key) => KEYS.has(key) || Reflect.has(target, key) || (typeof key === "string" && INDEX.test(key) && Number(key) < listedNames(subjects.get(target)).length),
  set(target, key, value) {
    if (KEYS.has(key) || (typeof key === "string" && INDEX.test(key))) throw readOnly();
    if (key === "cssText") throw readOnly();
    return Reflect.set(target, key, value);
  },
  ownKeys: (target) => [...listedNames(subjects.get(target)).keys()].map(String)
    .concat(OWN_KEYS, Reflect.ownKeys(target).filter((key) => !KEYS.has(key))),
  getOwnPropertyDescriptor(target, key) {
    const subject = subjects.get(target);
    if (KEYS.has(key)) return { value: valueOf(subject, KEYS.get(key)), writable: true, enumerable: true, configurable: true };
    if (typeof key === "string" && INDEX.test(key)) {
      const name = listedNames(subject)[key];
      return name === undefined ? undefined : { value: name, writable: false, enumerable: true, configurable: true };
    }
    return Reflect.getOwnPropertyDescriptor(target, key);
  },
  defineProperty(target, key, descriptor) {
    if (KEYS.has(key)) throw readOnly();
    return Reflect.defineProperty(target, key, descriptor);
  },
};

export function getComputedStyle(element, pseudo) {
  if (!element || typeof element !== "object" || (element.nodeType !== 1 && !isCanvas(element))) {
    throw new TypeError("Failed to execute 'getComputedStyle' on 'Window': parameter 1 is not of type 'Element'.");
  }
  const subject = { element, pseudo: typeof pseudo === "string" && pseudo.startsWith(":") };
  const target = new ComputedStyle();
  const style = new Proxy(target, HANDLER);
  subjects.set(target, subject);
  subjects.set(style, subject);
  return style;
}
