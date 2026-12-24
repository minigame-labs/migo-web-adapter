// CSS colours: the names CSS has for them, and a colour as a computed style writes it (CSS Color 4, 15.2): `rgb(r, g, b)`,
// or `rgba(r, g, b, a)` where it is not opaque. A colour of a wider space (`oklch()`, `color()`) stays in its own.
import { rgbText } from "./css-value.js";

const NAMES = `
aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000
blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00
chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b
darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b
darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a
darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1
darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222
floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520
gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082
ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6
lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3
lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899
lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6
magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db
mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585
midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6
olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98
paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd
powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513
salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb
slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c
teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5
yellow ffff00 yellowgreen 9acd32`.trim().split(/\s+/);
const NAMED = new Map(NAMES.flatMap((word, i) => (i % 2 === 0 ? [[word, NAMES[i + 1]]] : [])));

const WIDE = /^(?:lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i;

/// Whether `token` is a colour, `transparent` and `currentcolor` among them.
export const isColour = (token) => /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(token)
  || /^(?:rgba?|hsla?|hwb)\(/i.test(token) || WIDE.test(token)
  || NAMED.has(token.toLowerCase()) || /^(?:transparent|currentcolor)$/i.test(token);

const TURN = { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 };

// The red, green and blue, of 0 to 1, of a hue in degrees.
function hueOf(hue) {
  const at = (n) => {
    const k = (n + hue / 30) % 12;
    return 0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [at(0), at(8), at(4)];
}

/// `text`, a colour other than `currentcolor`, as a computed style writes it; null where it is none.
export function computedColour(text) {
  const value = text.trim().toLowerCase();
  if (value === "transparent") return "rgba(0, 0, 0, 0)";
  const hex = NAMED.get(value) ?? (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(value) ? value.slice(1) : null);
  if (hex !== null) {
    const full = hex.length < 6 ? hex.replace(/./g, "$&$&") : hex;
    const [r, g, b, a = 255] = full.match(/../g).map((pair) => parseInt(pair, 16));
    return rgbText(r, g, b, a);
  }
  if (WIDE.test(value)) return text.trim();
  const found = /^(rgb|hsl|hwb)a?\(([^()]*)\)$/.exec(value);
  if (found === null) return null;
  const parts = found[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  const read = (part, whole) => {
    const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]+)?$/.exec(part);
    if (part === "none") return 0;
    if (match === null) return NaN;
    if (match[2] === "%") return (Number(match[1]) / 100) * whole;
    return match[2] === undefined ? Number(match[1]) : Number(match[1]) * (TURN[match[2]] ?? NaN);
  };
  const clamp = (v) => Math.max(0, Math.min(1, v));
  let channels;
  if (found[1] === "rgb") {
    channels = parts.slice(0, 3).map((part) => clamp(read(part, 255) / 255));
  } else {
    const hue = ((read(parts[0], NaN) % 360) + 360) % 360;
    const [second, third] = [parts[1], parts[2]].map((part) => clamp(read(part, 100) / 100));
    if (found[1] === "hsl") {
      const reach = second * Math.min(third, 1 - third);
      channels = hueOf(hue).map((c) => third + reach * (2 * c - 1));
    } else {
      channels = hueOf(hue).map((c) => (second + third >= 1 ? second / (second + third) : c * (1 - second - third) + second));
    }
  }
  const alpha = parts.length === 4 ? clamp(read(parts[3], 1)) : 1;
  if (![...channels, alpha].every(Number.isFinite)) return null;
  return rgbText(...channels.map((c) => Math.round(Math.round(c * 255 * 1e6) / 1e6)), Math.round(alpha * 255), alpha);
}
