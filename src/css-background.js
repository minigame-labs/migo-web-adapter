// The images a page paints as backgrounds (CSS Backgrounds 3, CSS Images 3 and 4): `url()` and the gradients, each layer
// sized, placed and repeated in its box, as Chromium paints them. display.js paints them behind the canvases.
//
// A game often leaves its canvas transparent over a sky its page paints: of 525 published web games 25 have an image or a
// gradient behind their canvas, and showed white or black there.
//
// Not done: `background-blend-mode`, `image-set()`, a gradient's interpolation in another space than sRGB, and the rounded
// corners a box is clipped to.
import { computedValue } from "./computed-style.js";
import { computedColour, isColour } from "./css-colour.js";
import { splitTopLevel } from "./cssom.js";
import Image from "./image.js";
import { lengthIn } from "./layout.js";
import { cascadedValue } from "./style-sheets.js";

const words = (text) => splitTopLevel(text, " ").filter((word) => word !== "");
const items = (text) => splitTopLevel(text, ",").map((item) => item.trim()).filter((item) => item !== "");

const IMAGE = /(?:^|[\s,])(?:url|(?:-webkit-)?(?:repeating-)?(?:linear|radial|conic)-gradient|-webkit-gradient)\(/i;

// ---- the images ---------------------------------------------------------------------------------------------------------

let loaded = () => {};
/// Called when a background's image has come: what shows it is painted again.
export function onBackgroundImage(callback) { loaded = callback; }

// By address; a page has a few. `image` is null while it is on its way, and for one that could not be had.
const pictures = new Map();
let settled = 0;
/// How many pictures have come, or failed to: a page's backgrounds may look other than they did when it moves.
export const backgroundPictures = () => settled;
function pictureAt(address) {
  let picture = pictures.get(address);
  if (picture === undefined) {
    picture = { image: null, state: 0 };
    pictures.set(address, picture);
    const image = Image();
    image.onload = () => { picture.image = image; picture.state = 1; settled++; loaded(); };
    image.onerror = () => { picture.state = 2; settled++; };
    image.src = address;
  }
  return picture;
}

// ---- gradients ------------------------------------------------------------------------------------------------------------

const ANGLES = { deg: Math.PI / 180, grad: Math.PI / 200, rad: 1, turn: 2 * Math.PI };
const angleOf = (text) => {
  const found = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|grad|rad|turn)$/i.exec(text);
  return found ? Number(found[1]) * ANGLES[found[2].toLowerCase()] : /^[+-]?0+$/.test(text) ? 0 : null;
};
const channels = (colour) => {
  const found = /^rgba?\(([^()]*)\)$/.exec(isColour(colour) ? computedColour(colour) ?? "" : "");
  if (!found) return null;
  const [r, g, b, a = 1] = found[1].split(",").map(Number);
  return [r, g, b, a];
};

// The stops of a gradient's arguments: { colour, at }, `at` as written or null, and { hint } between two. null where they
// are none (fewer than one colour).
function stopsOf(parts) {
  const stops = [];
  for (const part of parts) {
    const [colour, ...places] = words(part);
    if (!isColour(colour)) { stops.push({ hint: part }); continue; }
    if (places.length === 0) places.push(null);
    for (const at of places) stops.push({ colour, rgba: channels(colour), at });
  }
  return stops.some(({ colour }) => colour) ? stops : null;
}

const SIDE = /^(?:left|right|top|bottom|center)$/i;
const withoutSpace = (text) => text.replace(/\s*\bin\s+[a-z][\w-]*(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?/i, "").trim();

function gradientOf(name, text) {
  const legacy = name.startsWith("-webkit-");
  const parts = items(text);
  if (name === "-webkit-gradient") return oldestGradient(parts);
  const repeating = name.includes("repeating-");
  const kind = /linear|radial|conic/.exec(name)[0];
  const first = parts.length > 0 && !isColour(words(parts[0])[0]) ? withoutSpace(parts.shift()) : "";
  const gradient = { kind, repeating, angle: null, corner: null, circle: null, size: "farthest-corner", centre: "50% 50%" };
  if (kind === "linear") {
    const angle = angleOf(first);
    const sides = first.toLowerCase().replace(/^to\s+/, "").split(/\s+/);
    if (angle !== null) gradient.angle = legacy ? Math.PI / 2 - angle : angle;
    else if (first === "") gradient.angle = Math.PI;
    else {
      if (!sides.every((side) => SIDE.test(side)) || (!legacy && !/^to\s/i.test(first))) return null;
      const towards = [sides.includes("right") ? 1 : sides.includes("left") ? -1 : 0, sides.includes("bottom") ? 1 : sides.includes("top") ? -1 : 0];
      gradient.corner = legacy ? towards.map((one) => -one) : towards;
      gradient.straight = legacy; // from the one corner to the other, whatever the box's shape
    }
  } else if (kind === "conic") {
    const found = /^(?:from\s+(\S+))?\s*(?:at\s+(.+))?$/i.exec(first);
    if (!found) return null;
    gradient.angle = found[1] ? angleOf(found[1]) ?? 0 : 0;
    if (found[2]) gradient.centre = found[2];
  } else {
    let shape = first;
    if (legacy) {
      // `center, ellipse cover`: the place first, each its own argument.
      if (first !== "" && words(first).every((word) => SIDE.test(word) || /^[+-]?[\d.]/.test(word))) {
        gradient.centre = first;
        shape = parts.length > 0 && !isColour(words(parts[0])[0]) ? parts.shift() : "";
      }
    } else {
      const [before, at] = first.split(/(?:^|\s+)at\s+/i);
      shape = before;
      if (at !== undefined) gradient.centre = at;
    }
    const said = words(shape.toLowerCase());
    if (said.includes("circle")) gradient.circle = true;
    if (said.includes("ellipse")) gradient.circle = false;
    const size = said.filter((word) => word !== "circle" && word !== "ellipse").map((word) => ({ cover: "farthest-corner", contain: "closest-side" })[word] ?? word);
    if (size.length > 0) gradient.size = size.join(" ");
    gradient.circle ??= size.length === 1 && !/^(?:closest|farthest)-/.test(size[0]);
  }
  gradient.stops = stopsOf(parts);
  return gradient.stops && gradient;
}

// `-webkit-gradient(linear, left top, left bottom, from(red), color-stop(0.5, blue), to(green))`, Safari 4's.
function oldestGradient(parts) {
  const kind = (parts.shift() ?? "").toLowerCase();
  const ends = [];
  while (parts.length > 0 && !/^(?:from|to|color-stop)\(/i.test(parts[0])) ends.push(parts.shift());
  const stops = parts.map((part) => {
    const [, name, inside] = /^([\w-]+)\((.*)\)$/s.exec(part) ?? [];
    const [at, colour = at] = name === undefined ? [] : items(inside);
    if (colour === undefined || !isColour(colour)) return null;
    const lower = name.toLowerCase();
    const place = lower === "from" ? 0 : lower === "to" ? 1 : at.endsWith("%") ? parseFloat(at) / 100 : Number(at);
    return { colour, rgba: channels(colour), at: `${place * 100}%` };
  });
  if (stops.length === 0 || stops.includes(null)) return null;
  stops.sort((a, b) => parseFloat(a.at) - parseFloat(b.at));
  if (kind === "linear" && ends.length === 2) return { kind: "ends", repeating: false, ends, stops };
  if (kind === "radial" && ends.length === 4) return { kind: "circles", repeating: false, ends: [ends[0], ends[2]], radii: [parseFloat(ends[1]), parseFloat(ends[3])], stops };
  return null;
}

const mix = (a, b, t) => {
  const alpha = a[3] + (b[3] - a[3]) * t;
  const part = (i) => (alpha === 0 ? a[i] : (a[i] * a[3] + (b[i] * b[3] - a[i] * a[3]) * t) / alpha);
  return [part(0), part(1), part(2), alpha];
};
const written = ([r, g, b, a]) => `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Math.round(a * 1e4) / 1e4})`;
const colourAt = (a, b, t) => (a.rgba && b.rgba ? mix(a.rgba, b.rgba, t) : null);

// The stops' places as numbers (CSS Images 3, 3.4.3): the first is at 0 and the last at `whole` where they do not say, none
// before one listed earlier, and those between two that say are spread evenly. A hint is taken as the curve it makes, and
// colours of two opacities as their premultiplied mix, which a canvas's gradient does not make.
function placed(stops, whole, lengthOf) {
  const list = stops.map((stop) => ({ ...stop, p: stop.hint !== undefined ? lengthOf(stop.hint) : stop.at === null ? null : lengthOf(stop.at) }));
  if (list[0].p === null) list[0].p = 0;
  if (list.at(-1).p === null) list.at(-1).p = whole;
  let most = -Infinity;
  for (const stop of list) if (stop.p !== null) { stop.p = Math.max(stop.p, most); most = stop.p; }
  for (let i = 1; i < list.length; i++) {
    if (list[i].p !== null) continue;
    let end = i;
    while (list[end].p === null) end++;
    const from = list[i - 1].p;
    for (let k = i; k < end; k++) list[k].p = from + ((list[end].p - from) * (k - i + 1)) / (end - i + 1);
  }
  const out = [];
  const between = (a, b, curve) => {
    const differ = a.rgba && b.rgba && a.rgba[3] !== b.rgba[3];
    const steps = b.p <= a.p || (!differ && !curve) ? 1 : 16;
    for (let i = 1; i < steps; i++) out.push({ p: a.p + ((b.p - a.p) * i) / steps, rgba: mix(a.rgba, b.rgba, curve ? curve(i / steps) : i / steps) });
  };
  let last = null;
  let hint = null;
  for (const stop of list) {
    if (stop.hint !== undefined) { hint = stop.p; continue; }
    if (last !== null) {
      const at = hint === null || !last.rgba || !stop.rgba || stop.p <= last.p ? 0.5 : (hint - last.p) / (stop.p - last.p);
      if (at <= 0) out.push({ ...stop, p: last.p });
      else if (at >= 1) out.push({ ...last, p: stop.p });
      else between(last, stop, at === 0.5 ? null : (t) => t ** (Math.log(0.5) / Math.log(at)));
    }
    out.push(stop);
    last = stop;
    hint = null;
  }
  return out;
}

const textOf = (stop) => (stop.rgba ? written(stop.rgba) : stop.colour);
const MOST_STOPS = 4096;

// The stops of a gradient over `from` to `to`, and what they span: a repeating one's again and again, and what is outside
// cut, as a radius or a turn has none below 0.
function spread(stops, repeating, from, to, cut) {
  let list = stops;
  const length = stops.at(-1).p - stops[0].p;
  if (repeating && length > 0 && ((to - from) / length + 2) * stops.length <= MOST_STOPS) {
    list = [];
    for (let n = Math.floor((from - stops[0].p) / length); stops[0].p + n * length < to; n++) for (const stop of stops) list.push({ ...stop, p: stop.p + n * length });
  } else if (repeating) return null;
  if (!cut) return list;
  const inside = list.filter(({ p }) => p >= from && p <= to);
  const before = list.filter(({ p }) => p < from).at(-1);
  const after = list.find(({ p }) => p > to);
  const crossing = (a, b, p) => ({ ...a, rgba: colourAt(a, b, (p - a.p) / (b.p - a.p)) ?? a.rgba, p });
  if (before) inside.unshift(inside[0] || after ? crossing(before, inside[0] ?? after, from) : { ...before, p: from });
  if (after) inside.push(inside.length > 0 ? crossing(inside.at(-1), after, to) : { ...after, p: to });
  return inside;
}

// What a repeating gradient too fine to draw is seen as: the mean of its colours.
function meanOf(stops) {
  if (!stops.every(({ rgba }) => rgba)) return textOf(stops.at(-1));
  const length = stops.at(-1).p - stops[0].p;
  if (!(length > 0)) return textOf(stops.at(-1));
  let sum = [0, 0, 0, 0];
  for (let i = 1; i < stops.length; i++) {
    const [r, g, b, a] = mix(stops[i - 1].rgba, stops[i].rgba, 0.5);
    const share = (stops[i].p - stops[i - 1].p) / length;
    sum = [sum[0] + r * a * share, sum[1] + g * a * share, sum[2] + b * a * share, sum[3] + a * share];
  }
  return written(sum[3] === 0 ? [0, 0, 0, 0] : [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3], sum[3]]);
}

// A place in a box of `w` x `h` (`left`, `20px 30%`, `right 10px bottom 20%`), by `measure(text, basis)`.
function pointIn(text, w, h, measure) {
  const said = words(text.toLowerCase());
  const FROM = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 };
  const one = (word, basis) => (word in FROM ? FROM[word] * basis : measure(word, basis) ?? 0);
  if (said.length > 2) {
    const at = [w / 2, h / 2];
    for (let i = 0; i < said.length; i++) {
      const axis = /^(?:left|right)$/.test(said[i]) ? 0 : /^(?:top|bottom)$/.test(said[i]) ? 1 : null;
      if (axis === null) continue;
      const basis = axis === 0 ? w : h;
      const by = said[i + 1] !== undefined && !(said[i + 1] in FROM) ? measure(said[i + 1], basis) ?? 0 : 0;
      at[axis] = FROM[said[i]] === 1 ? basis - by : by;
    }
    return at;
  }
  let [x = "center", y = "center"] = said;
  if (/^(?:top|bottom)$/.test(x) || /^(?:left|right)$/.test(y)) [x, y] = [y, x];
  return [one(x, w), one(y, h)];
}

// Fill `w` x `h` at the context's origin with a gradient; `measure(text, basis)` gives a length in the context's units.
function fillGradient(ctx, gradient, w, h, measure) {
  const fill = (paint, stops, from, length, grow = 1) => {
    if (stops === null) return;
    for (const stop of stops) paint.addColorStop(length > 0 ? Math.min(1, Math.max(0, (stop.p - from) / length)) : 0.5, textOf(stop));
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, w, h * grow);
  };
  const solid = (colour) => { ctx.fillStyle = colour; ctx.fillRect(0, 0, w, h); };
  if (gradient.kind === "ends" || gradient.kind === "circles") {
    const place = (word, basis) => (/^[+-]?[\d.]+$/.test(word) ? measure(`${word}px`, basis) : measure(word, basis));
    const [[x0, y0], [x1, y1]] = gradient.ends.map((end) => pointIn(end, w, h, place));
    const radii = gradient.radii?.map((radius) => measure(`${radius}px`, 0));
    const paint = radii ? ctx.createRadialGradient(x0, y0, radii[0], x1, y1, radii[1]) : ctx.createLinearGradient(x0, y0, x1, y1);
    fill(paint, placed(gradient.stops, 1, (text) => parseFloat(text) / 100), 0, 1);
    return;
  }
  if (gradient.kind === "linear") {
    let dx, dy, length;
    if (gradient.straight && gradient.corner.every((one) => one !== 0)) {
      length = Math.hypot(w, h);
      [dx, dy] = [(gradient.corner[0] * w) / length, (gradient.corner[1] * h) / length];
    } else {
      // Towards a corner, the line of the middle colour goes through the other two.
      let angle = gradient.angle;
      if (gradient.corner !== null) {
        const [x, y] = gradient.corner;
        angle = y === 0 ? (x > 0 ? Math.PI / 2 : -Math.PI / 2) : x === 0 ? (y > 0 ? Math.PI : 0) : Math.atan2(x * h, -y * w);
      }
      [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
      length = Math.abs(w * dx) + Math.abs(h * dy);
    }
    const stops = placed(gradient.stops, length, (text) => measure(text, length) ?? 0);
    const list = spread(stops, gradient.repeating, 0, length, false);
    if (list === null) { solid(meanOf(stops)); return; }
    let [from, to] = [list[0].p, list.at(-1).p];
    if (!(to > from)) { from -= 1; to += 1; }
    const at = (p) => [w / 2 + dx * (p - length / 2), h / 2 + dy * (p - length / 2)];
    fill(ctx.createLinearGradient(...at(from), ...at(to)), list, from, to - from);
    return;
  }
  const [cx, cy] = pointIn(gradient.centre, w, h, measure);
  if (gradient.kind === "conic") {
    const turn = (text) => { const angle = angleOf(text); return angle !== null ? angle / (2 * Math.PI) : parseFloat(text) / 100; };
    const stops = placed(gradient.stops, 1, turn);
    const list = spread(stops, gradient.repeating, 0, 1, true);
    if (list === null) { solid(meanOf(stops)); return; }
    fill(ctx.createConicGradient(gradient.angle - Math.PI / 2, cx, cy), list, 0, 1);
    return;
  }
  const [rx, ry] = radiiOf(gradient, w, h, cx, cy, measure);
  const stops = placed(gradient.stops, rx, (text) => measure(text, rx) ?? 0);
  // Nothing has a size to be coloured over: the last colour is all there is.
  if (!(rx > 0 && ry > 0)) { solid(textOf(stops.at(-1))); return; }
  const squash = ry / rx;
  const farthest = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy) / squash);
  const list = spread(stops, gradient.repeating, 0, Math.max(farthest, gradient.repeating ? 0 : stops.at(-1).p), true);
  if (list === null) { solid(meanOf(stops)); return; }
  const to = Math.max(list.at(-1).p, 1e-3);
  ctx.save();
  ctx.scale(1, squash);
  fill(ctx.createRadialGradient(cx, cy / squash, 0, cx, cy / squash, to), list, 0, to, 1 / squash);
  ctx.restore();
}

function radiiOf({ circle, size }, w, h, cx, cy, measure) {
  const across = [Math.abs(cx), Math.abs(w - cx)];
  const down = [Math.abs(cy), Math.abs(h - cy)];
  const said = words(size);
  if (!/^(?:closest|farthest)-/.test(said[0])) {
    const rx = Math.max(0, measure(said[0], w) ?? 0);
    return [rx, said[1] === undefined ? rx : Math.max(0, measure(said[1], h) ?? 0)];
  }
  const pick = said[0].startsWith("closest") ? Math.min : Math.max;
  const [x, y] = [pick(...across), pick(...down)];
  if (said[0].endsWith("side")) return circle ? [pick(x, y), pick(x, y)] : [x, y];
  if (circle) { const r = pick(...across.flatMap((a) => down.map((d) => Math.hypot(a, d)))); return [r, r]; }
  // An ellipse through the corner, of the proportions the one to the sides has.
  return y === 0 || x === 0 ? [x, y] : [x * Math.SQRT2, y * Math.SQRT2];
}

// ---- the layers -------------------------------------------------------------------------------------------------------------

const parsed = new Map();   // an image's text -> what it is, or null
function imageOf(text) {
  let image = parsed.get(text);
  if (image === undefined) {
    const [, name, inside] = /^([\w-]+)\((.*)\)$/s.exec(text) ?? [];
    if (name === undefined) image = null;
    else if (/^url$/i.test(name)) image = { address: inside.trim().replace(/^(["'])(.*)\1$/s, "$2").replace(/\\(.)/g, "$1") };
    else image = gradientOf(name.toLowerCase(), inside);
    if (image !== null && image.address === "") image = null;
    if (parsed.size > 255) parsed.clear();
    parsed.set(text, image);
  }
  return image;
}

/// The images `element` paints as its background, the last of them the lowest, or null for none: what `paintImages` takes,
/// with the `key` it is the same picture by. Their files are asked for.
export function backgroundImages(element) {
  // Two looks at the cascade tell almost every element has none.
  const said = cascadedValue(element, "backgroundImage") || cascadedValue(element, "background");
  if (typeof said !== "string" || !IMAGE.test(said)) return null;
  const list = (key) => items(computedValue(element, key));
  const texts = list("backgroundImage");
  const lists = ["backgroundPosition", "backgroundSize", "backgroundRepeat", "backgroundOrigin", "backgroundClip", "backgroundAttachment"].map(list);
  const smooth = !/^(?:pixelated|crisp-edges|-webkit-optimize-contrast)$/i.test(computedValue(element, "imageRendering"));
  const layers = texts.map((text, i) => {
    const image = imageOf(text);
    if (image === null) return null;
    const [position, size, repeat, origin, clip, attachment] = lists.map((values) => values[i % values.length] ?? "");
    if (/^text$/i.test(clip)) return null;
    return { image, picture: image.address === undefined ? null : pictureAt(image.address), position, size, repeat, origin, clip, attachment, smooth };
  }).filter((layer) => layer !== null);
  if (layers.length === 0) return null;
  const clips = lists[4];
  return { element, layers, colourClip: (clips[(texts.length - 1) % clips.length] ?? "").toLowerCase(), key: [texts, lists, smooth, layers.map(({ picture }) => picture?.state)].join("|") };
}

const REPEATS = { "repeat-x": ["repeat", "no-repeat"], "repeat-y": ["no-repeat", "repeat"] };

// A tile's size over an area of `w` x `h`; `natural` is the image's own, null for a gradient, which is as large as it may be.
function tileSize(size, w, h, natural, measure) {
  const [across, down = "auto"] = words(size.toLowerCase());
  if (across === "cover" || across === "contain") {
    if (natural === null) return [w, h];
    const scale = (across === "cover" ? Math.max : Math.min)(w / natural[0], h / natural[1]);
    return [natural[0] * scale, natural[1] * scale];
  }
  const tw = across === "auto" ? null : measure(across, w);
  const th = down === "auto" ? null : measure(down, h);
  if (tw !== null && th !== null) return [tw, th];
  if (natural === null) return [tw ?? w, th ?? h];
  if (tw !== null) return [tw, (tw * natural[1]) / natural[0]];
  return th !== null ? [(th * natural[0]) / natural[1], th] : [...natural];
}

// Where the tiles go along one axis: the first one's start, a tile's size, and from one to the next (0 for one alone).
function along(repeat, size, start, length, position, measure) {
  if (repeat === "round" && size > 0) {
    const tile = length / Math.max(1, Math.round(length / size));
    return { start: start + measure(position, length - tile), size: tile, step: tile };
  }
  if (repeat === "space") {
    const count = Math.floor(length / size + 1e-3);
    if (count >= 2) return { start, size, step: size + (length - count * size) / (count - 1) };
    return { start: start + measure(position, length - size), size, step: 0 };
  }
  return { start: start + measure(position, length - size), size, step: repeat === "no-repeat" ? 0 : size };
}

const inset = (box, edges, kx, ky) => {
  const left = Math.round(box.left + edges.left * kx);
  const top = Math.round(box.top + edges.top * ky);
  return { left, top, width: Math.max(0, Math.round(box.left + box.width - edges.right * kx) - left), height: Math.max(0, Math.round(box.top + box.height - edges.bottom * ky) - top) };
};
const both = (a, b) => ({ left: a.left + b.left, top: a.top + b.top, right: a.right + b.right, bottom: a.bottom + b.bottom });
const NO_EDGES = { left: 0, top: 0, right: 0, bottom: 0 };

/// Paint `images` over `box`, a border box in the context's own units, `kx` and `ky` of them to one of the element's px: its
/// `border` and `padding` are in the element's px. `canvas`, where given, is what is painted in place of the box, the images
/// placed by it still: the whole window, for the background it takes. `view` is the window, which `fixed` ones are placed by.
export function paintImages(ctx, images, box, kx, ky, { border = NO_EDGES, padding = NO_EDGES, canvas = null, view = null, makeCanvas }) {
  const { element } = images;
  for (const layer of [...images.layers].reverse()) {
    const { image, picture } = layer;
    if (picture !== null && picture.image === null) continue;
    const boxes = { "border-box": NO_EDGES, "padding-box": border, "content-box": both(border, padding) };
    const area = layer.attachment.toLowerCase() === "fixed" && view ? view : inset(box, boxes[layer.origin.toLowerCase()] ?? border, kx, ky);
    const paint = canvas ?? inset(box, boxes[layer.clip.toLowerCase()] ?? NO_EDGES, kx, ky);
    // An area of no height still places an image that has a size of its own: a root whose content is all positioned.
    if (!(paint.width > 0 && paint.height > 0)) continue;
    const measureBy = (k) => (text, basis) => { const v = lengthIn(element, text, basis / k); return v === null ? 0 : v * k; };
    const natural = picture === null ? null : [(picture.image.naturalWidth || picture.image.width) * kx, (picture.image.naturalHeight || picture.image.height) * ky];
    if (natural !== null && !(natural[0] > 0 && natural[1] > 0)) continue;
    const axes = [measureBy(kx), measureBy(ky)];
    let [w, h] = tileSize(layer.size, area.width, area.height, natural, (text, basis) => (basis === area.width ? axes[0] : axes[1])(text, basis));
    if (!(w > 0 && h > 0)) continue;
    [w, h] = [Math.max(1, w), Math.max(1, h)];
    const [across, down = across] = REPEATS[layer.repeat.toLowerCase()] ?? words(layer.repeat.toLowerCase());
    const [px = "0%", py = "50%"] = words(layer.position);
    // One alone has its edges on whole pixels, and tiles of whole pixels are placed at them.
    const whole = (axis) => {
      const start = Math.round(axis.start);
      if (axis.step === 0) return { start, size: Math.max(1, Math.round(axis.size)), step: 0 };
      return Number.isInteger(axis.size) ? { ...axis, start } : axis;
    };
    const x = whole(along(across, w, area.left, area.width, px, axes[0]));
    const y = whole(along(down, h, area.top, area.height, py, axes[1]));
    ctx.save();
    ctx.beginPath();
    ctx.rect(paint.left, paint.top, paint.width, paint.height);
    ctx.clip();
    ctx.imageSmoothingEnabled = layer.smooth;
    const drawOne = (target, dw, dh) => {
      if (picture !== null) target.drawImage(picture.image, 0, 0, dw, dh);
      else fillGradient(target, image, dw, dh, measureBy(kx));
    };
    const [firstX, countX] = tilesIn(x, paint.left, paint.width);
    const [firstY, countY] = tilesIn(y, paint.top, paint.height);
    if (countX * countY <= 4 || !makeCanvas) {
      for (let j = 0; j < countY; j++) for (let i = 0; i < countX; i++) {
        ctx.save();
        ctx.translate(firstX + i * x.step, firstY + j * y.step);
        drawOne(ctx, x.size, y.size);
        ctx.restore();
      }
    } else if (countX > 0 && countY > 0 && picture !== null && x.step === x.size && y.step === y.size && !/\.svg\b|^data:image\/svg/i.test(image.address)) {
      // An image repeated without gaps is a pattern of its own pixels, each copy smoothed into the next.
      const [iw, ih] = [picture.image.naturalWidth || picture.image.width, picture.image.naturalHeight || picture.image.height];
      ctx.translate(firstX, firstY);
      ctx.scale(x.size / iw, y.size / ih);
      ctx.fillStyle = ctx.createPattern(picture.image, "repeat");
      ctx.fillRect(0, 0, countX * iw, countY * ih);
    } else if (countX > 0 && countY > 0) {
      // Many: one is drawn, with the room to the next, and repeated as a pattern.
      const [stepX, stepY] = [x.step || x.size, y.step || y.size];
      const tile = makeCanvas(Math.max(1, Math.round(stepX)), Math.max(1, Math.round(stepY)));
      const inTile = tile.getContext("2d");
      inTile.imageSmoothingEnabled = layer.smooth;
      inTile.scale(tile.width / stepX, tile.height / stepY);
      drawOne(inTile, x.size, y.size);
      ctx.translate(firstX, firstY);
      ctx.scale(stepX / tile.width, stepY / tile.height);
      ctx.fillStyle = ctx.createPattern(tile, "repeat");
      ctx.fillRect(0, 0, countX * tile.width, countY * tile.height);
    }
    ctx.restore();
  }
}

// The first tile that reaches into `from` to `from + length`, and how many do.
function tilesIn({ start, size, step }, from, length) {
  if (step === 0) return [start, start < from + length && start + size > from ? 1 : 0];
  const first = start + Math.floor((from - start) / step) * step;
  return [first, Math.max(0, Math.ceil((from + length - first) / step - 1e-6))];
}
