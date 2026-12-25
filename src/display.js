import { updateStyles } from "./animated-values.js";
import { setStyleWake } from "./css-animations.js";
import { advance, animationsWaiting, nextWake, sendEvents, setAnimationWake } from "./web-animations.js";
import { attributeValue } from "./own-attributes.js";
import { deliverResizeObservations, setRenderingUpdate } from "./resize-observer.js";
import { updateIntersectionObservations, setIntersectionRenderingUpdate } from "./intersection-observer.js";
import { reportException } from "./report.js";
import { borderBoxesOf, boxOf, isCanvas, placementOf, screenPlacement } from "./layout.js";
import { theScreen } from "./screen.js";
import Canvas from "./canvas.js";
import { backgroundImages, backgroundPictures, onBackgroundImage, paintImages } from "./css-background.js";
import { cascadedValue, cascadeVersion, withCascadePass } from "./style-sheets.js";
import { setHidden } from "./hidden-fields.js";
import { runClassicScript } from "./element.js";
import { flatChildren, flatParent } from "./shadow-tree.js";

// What the window shows: the canvases in the document.
//
// A page shows every canvas it put in its document, laid out by CSS. Migo shows one canvas, the screen -- the first
// `migo.createCanvas()`, published as `globalThis.canvas` (and held by screen.js, since the page may replace the global). document.js hands the screen to the first canvas an engine
// makes once the document is ready, and that canvas then draws straight into what the window shows (Phaser makes its
// canvas at DOMContentLoaded). An engine that makes its canvas earlier cannot be handed the screen: PixiJS v8 makes
// and initialises its renderer's canvas while its script loads -- WebGL context and all, before DOMContentLoaded --
// and then appends it to <body>. That canvas is offscreen, and the game drew into a buffer nothing showed.
//
// So at the end of every animation frame, when the document holds canvases and the screen is not one of them, the
// screen shows what the document's canvases show: each one, in document order, drawn into its CSS box (`boxOf`),
// through the screen's 2D context. A WebGL canvas is copied on the GPU for that (the runtime's drawImage copies an
// offscreen WebGL canvas's drawing buffer with a blit and keeps the copy until the context draws again), so the cost
// is a blit and a textured draw per frame, not a readback. A page whose canvas is the screen -- the canvas Phaser
// was handed, or an engine using `globalThis.canvas` -- composites nothing: the screen is already what it shows.
// Where the runtime presents layers (`_presentAsLayer`), the document's canvases are presented as layers over the
// screen instead of being drawn into it, and the screen holds the page's background: see `composite`.
//
// "The end of every animation frame" is the end of the frame's `requestAnimationFrame` callbacks, which is where a
// browser composites. This module therefore runs a page's frame callbacks itself: one host frame request per frame,
// every callback registered for that frame called with its timestamp, in order, a callback registered during the
// frame running in the next one (as the HTML specification's "run the animation frame callbacks" takes the list at
// the start), then the composite.
//
// A page whose canvas is the screen and that stacks more canvases above it -- a game's scene on the canvas it made
// first, its title or interface on a second, positioned over the first by CSS -- has the screen among the canvases it
// shows, and the screen's pixels are the page's own: compositing into them would paint over what the page drew there
// and keep what it did not redraw. The canvases above the screen are presented by the runtime instead, as layers over
// the screen's frame (the canvas's `_presentAsLayer`, composited when the frame is presented, as a browser's compositor
// does): each stretched over its CSS box, at its CSS opacity, smoothly or -- `image-rendering: pixelated` -- by the
// nearest pixel, in stacking order. Nothing is drawn into the screen. A canvas stacked below the screen is presented
// under the screen's frame (`_presentUnderFrame`), seen where the screen's pixels are not opaque, as a browser shows
// what is beneath a canvas; and beneath all of it the runtime shows what the page paints beneath its canvas (the
// screen's `_setBackdrop`): what the browser shows behind the page, then the backgrounds of the root, of the body and of
// every element the screen is in, outermost first, and the screen's own -- where Migo showed black. A runtime without
// layers shows the screen alone, as before; one without layers under the frame leaves out what is beneath.
//
// The screen itself is shown where the page's CSS puts it, when the page sized it by CSS: the runtime shows its frame in
// that box of the window (the screen's `_presentInBox`), sampled as its `image-rendering` asks, and around it the colour
// the page paints there. A game that keeps its shape by leaving bars at its sides (Phaser's Scale.FIT, a Construct 3
// export) sizes and places its canvas so. A runtime without boxes shows it over the whole window, as before: out of
// shape, and its picture not under the touches the page takes against its box.
//
// A frame is also asked for after a timer's callback, when the document has canvases the screen shows by compositing:
// a timer's callback is a task, and the HTML event loop gives the page a rendering update after its tasks. Games that
// run their loop on setInterval and never ask for a frame -- jakesgordon's Breakout and Pong, and their era -- drew
// into a document canvas that was never composited, and the screen stayed black. A page whose screen is its own canvas,
// or that has none in its document, asks for nothing more.

export { boxOf };


// Whether `canvas` is shown: it and everything it is in is displayed and not wholly transparent, and the nearest of them to
// say so has it visible. Each from the cascade of the element's style attribute and the page's style sheets (style-sheets.js).
function isShown(canvas) {
  let visibility = "";
  for (let node = canvas; node && node.nodeType !== 9; node = flatParent(node)) {
    if (cascadedValue(node, "display") === "none") return false;
    if (visibility === "") visibility = String(cascadedValue(node, "visibility") ?? "").trim().toLowerCase();
    const opacity = cascadedValue(node, "opacity");
    if (opacity !== "" && Number(opacity) <= 0) return false;
  }
  return visibility !== "hidden" && visibility !== "collapse";
}

// Where CSS stacks a canvas among the others: `z-index` orders the positioned ones, an integer above or below the
// auto/0 of a canvas that sets none; the document order the visit gives stands among equals (the sort is stable). A
// canvas that is not positioned has no z-index. LittleJS puts its 2D overlay canvas above its WebGL one with
// `z-index: 1` and appends it first -- in document order the WebGL canvas covered the title text drawn on the overlay.
function stackLevel(canvas) {
  const position = String(cascadedValue(canvas, "position") || "static").trim().toLowerCase();
  if (position === "static") return 0;
  const level = Number.parseInt(String(cascadedValue(canvas, "zIndex") || cascadedValue(canvas, "z-index") || ""), 10);
  return Number.isFinite(level) ? level : 0;
}

// The canvases under `root` in document order, found again when the tree has changed: a page of a few hundred elements was
// gone through, and each asked whether it was shown, for every frame.
let found = { root: null, version: -1, canvases: [] };
function canvasesIn(root) {
  if (found.root === root && found.version === cascadeVersion()) return found.canvases;
  const canvases = [];
  const visit = (node, depth) => {
    if (isCanvas(node)) { canvases.push(node); return; }
    if (depth < 512) for (const child of flatChildren(node)) if (child.nodeType !== 3) visit(child, depth + 1);
  };
  visit(root, 0);
  found = { root, version: cascadeVersion(), canvases };
  return canvases;
}

/// The canvases `root` shows, bottom to top: every canvas under it in document order, leaving out a subtree that is not
/// displayed (`display: none` on it or an ancestor) and a canvas that is not visible, stacked by `z-index`.
export function shownCanvases(root) {
  const shown = withCascadePass(() => canvasesIn(root).filter(isShown));
  if (shown.length < 2) return shown;
  const levels = new Map(shown.map((canvas) => [canvas, stackLevel(canvas)]));
  return shown.sort((a, b) => levels.get(a) - levels.get(b));
}

// A colour as the screen's context reads it, or null for one it does not parse or one with no alpha: the colour is
// assigned over two different colours, and an unparsed one leaves each as it was.
function paintable(ctx, value) {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  ctx.fillStyle = "#000000";
  ctx.fillStyle = value;
  const first = ctx.fillStyle;
  ctx.fillStyle = "#ffffff";
  ctx.fillStyle = value;
  if (ctx.fillStyle !== first) return null;
  return /^rgba\(.*,\s*0(?:\.0*)?\)$/.test(first) ? null : first;
}

// What a browser shows behind a page whose background does not cover the viewport: Chromium paints it white, or --
// when the root's used color scheme is dark -- rgb(18, 18, 18), its dark `Canvas` colour.
const LIGHT_VIEWPORT = "#ffffff";
const DARK_VIEWPORT = "#121212";

/// The root's used color scheme (CSS Color Adjustment 1): its `color-scheme`, or -- when that is `normal` -- the
/// first `<meta name="color-scheme">` with a content, chosen against the scheme the page is told the user prefers,
/// light (match-media.js). So `dark` and `only dark` are dark, and any list that names `light` is light. Only the
/// root's counts: a `color-scheme` on the body does not change the viewport.
function usedColorScheme(document) {
  const root = document.documentElement;
  let value = String(root ? cascadedValue(root, "colorScheme") : "").trim().toLowerCase();
  if (value === "" || value === "normal") {
    value = "";
    const metas = typeof document.getElementsByTagName === "function" ? document.getElementsByTagName("meta") : [];
    for (const meta of metas) {
      if (String(attributeValue(meta, "name") || "").trim().toLowerCase() !== "color-scheme") continue;
      const content = String(attributeValue(meta, "content") || "").trim().toLowerCase();
      if (content !== "") { value = content; break; }
    }
  }
  const words = value.split(/\s+/);
  return words.includes("dark") && !words.includes("light") ? "dark" : "light";
}

/// What a browser shows beneath a canvas in the document, where its pixels are not opaque, as the CSS colours that
/// paint it, lowest first: what the browser shows behind the page, then the background of each element the canvas is
/// in, the root first, and the canvas's own. The runtime composites them into the one colour it shows beneath the
/// screen's frame, and leaves out what is not a colour, so a value is passed as the cascade gives it. The root's and the
/// body's come out right whichever paints the viewport (Backgrounds 3: the body's propagates when the root has none,
/// and then its own box has none).
function colorsBeneath(canvas, document) {
  const colors = [usedColorScheme(document) === "dark" ? DARK_VIEWPORT : LIGHT_VIEWPORT];
  const chain = [];
  for (let node = canvas; node && node.nodeType === 1 && chain.length < 64; node = flatParent(node)) chain.push(node);
  for (let i = chain.length - 1; i >= 0; i--) {
    const value = cascadedValue(chain[i], "backgroundColor");
    if (value !== undefined && value !== null && String(value).trim() !== "") colors.push(String(value).trim());
  }
  return colors;
}

/// Where the window shows the screen, in CSS pixels, when that is not all of it (`screenPlacement`), or null: also for one a
/// transform turns, skews or mirrors (the runtime's box is an upright one), and in a runtime without boxes.
export function screenBox(screen, innerWidth, innerHeight) {
  if (typeof screen._presentInBox !== "function") return null;
  const place = screenPlacement(screen, innerWidth, innerHeight);
  if (!place || !place.upright || !(place.width > 0 && place.height > 0)) return null;
  const { view } = place;
  const shown = view
    ? { ...place, left: (place.left - view.left) * view.zoom, top: (place.top - view.top) * view.zoom, width: place.width * view.zoom, height: place.height * view.zoom }
    : place;
  return coversWindow(shown, innerWidth, innerHeight) ? null : shown;
}

// Whether a box is the window's, to the nearest half pixel, or holds it.
const coversWindow = (box, innerWidth, innerHeight) => box.left < 0.5 && box.top < 0.5
  && box.left + box.width > innerWidth - 0.5 && box.top + box.height > innerHeight - 0.5;

/// What the page paints around the screen in its box, as the CSS colours that paint it, lowest first: what the browser
/// shows behind the page, and the background of each element the screen is in that fills the window -- or, of the root and
/// the body, paints it (the body's propagates to the viewport when the root has none). A background that covers a part of
/// the window alone is left out: the runtime shows one colour there.
function colorsAround(canvas, document, innerWidth, innerHeight) {
  const colors = [usedColorScheme(document) === "dark" ? DARK_VIEWPORT : LIGHT_VIEWPORT];
  let rootHasOne = false;
  for (const box of borderBoxesOf(canvas, innerWidth, innerHeight)) {
    if (box.element === canvas) continue;
    const value = cascadedValue(box.element, "backgroundColor");
    const text = value === undefined || value === null ? "" : String(value).trim();
    if (text === "" || text.toLowerCase() === "transparent") continue;
    const paintsTheViewport = box.element === document.documentElement || (box.element === document.body && !rootHasOne);
    if (box.element === document.documentElement) rootHasOne = true;
    if (paintsTheViewport || coversWindow(box, innerWidth, innerHeight)) colors.push(text);
  }
  return colors;
}

/// What CSS paints behind everything (Backgrounds 3, "the canvas background"): the root element's background, or --
/// when it has none -- the body's, propagated to the viewport, over what the browser shows where that is not opaque
/// (none at all, or a colour with alpha): `fills`, the colours to fill the screen with, in order, the `images` to paint over
/// them, or null, and `from`, the element whose background that took, which has none of its own left to paint.
function viewportFills(ctx, document) {
  let from = null;
  let background = null;
  let images = null;
  for (const element of [document.documentElement, document.body]) {
    background = element ? backgroundOf(ctx, element) : null;
    images = element ? backgroundImages(element) : null;
    if (background || images) { from = element; break; }
  }
  if (background && background.startsWith("#")) return { fills: [background], images, from };
  const behind = usedColorScheme(document) === "dark" ? DARK_VIEWPORT : LIGHT_VIEWPORT;
  return { fills: background ? [behind, background] : [behind], images, from };
}

function backgroundOf(ctx, element) {
  return paintable(ctx, cascadedValue(element, "backgroundColor"));
}

/// The backgrounds a page paints beneath each of `canvases` (lowest first) and above those before it: for each, the
/// `colour` and `images`, border `box` and `opacity` of every element it is in that no canvas before it is in too, outermost
/// first, and its own. `from` is the element whose background the viewport took.
function backgroundsUnder(ctx, canvases, from, innerWidth, innerHeight) {
  const painted = new Set([from]);
  return canvases.map((canvas) => {
    const backgrounds = [];
    for (const box of borderBoxesOf(canvas, innerWidth, innerHeight)) {
      if (painted.has(box.element)) continue;
      painted.add(box.element);
      const colour = backgroundOf(ctx, box.element);
      const images = backgroundImages(box.element);
      if ((colour || images) && box.width > 0 && box.height > 0) {
        backgrounds.push({ colour, images, box, opacity: opacityOf(box.element) });
      }
    }
    return backgrounds;
  });
}

// What tells one painting of the page's backgrounds from another.
const paintedAs = (viewport, backgrounds, root, ...sizes) => JSON.stringify([viewport.fills, imagesKey(viewport.images), viewport.images && root?.corners, sizes,
  backgrounds.map(({ colour, images, box, opacity }) => [colour, imagesKey(images), opacity, box.corners])]);
// Whether a colour as the cascade gives it paints anything.
const isPainted = (value) => typeof value === "string" && value.trim() !== "" && !/^(?:transparent|initial|none)$/i.test(value.trim());

const overlap = (a, b) => a.left < b.left + b.width && b.left < a.left + a.width
  && a.top < b.top + b.height && b.top < a.top + a.height;

// Set the context to draw a box's own coordinates, 0, 0 its top left corner, where its transforms put it.
function throughCorners(ctx, box, sx, sy) {
  const { x0, y0, x1, y1, x2, y2 } = box.corners;
  const w = box.contentWidth;
  const h = box.contentHeight;
  ctx.setTransform(sx * (x1 - x0) / w, sy * (y1 - y0) / w, sx * (x2 - x0) / h, sy * (y2 - y0) / h, sx * x0, sy * y0);
}

// Paint `backgrounds`, an upright one's edges on whole pixels, as a browser snaps them.
function paintBackgrounds(ctx, backgrounds, sx, sy) {
  for (const { colour, images, box, opacity } of backgrounds) {
    ctx.globalAlpha = opacity;
    // The colour goes as far as the lowest image does.
    paintColour(ctx, colour, images ? clippedBox(box, images.colourClip) : box, sx, sy);
    if (images) paintBoxImages(ctx, images, box, sx, sy);
  }
  ctx.globalAlpha = 1;
}

// `box`, a border box, without its border or its padding too, where `clip` says a background stops there.
function clippedBox(box, clip) {
  if (clip !== "padding-box" && clip !== "content-box") return box;
  const cut = (side) => box.border[side] + (clip === "content-box" ? box.padding[side] : 0);
  const [w, h] = [box.contentWidth, box.contentHeight];
  const [left, top, right, bottom] = [cut("left"), cut("top"), w - cut("right"), h - cut("bottom")];
  const { x0, y0, x1, y1, x2, y2 } = box.corners;
  const at = (x, y) => [x0 + ((x1 - x0) * x) / w + ((x2 - x0) * y) / h, y0 + ((y1 - y0) * x) / w + ((y2 - y0) * y) / h];
  const [a, b, c] = [at(left, top), at(right, top), at(left, bottom)];
  return { ...box, left: a[0], top: a[1], width: b[0] - a[0], height: c[1] - a[1], contentWidth: right - left, contentHeight: bottom - top,
    corners: { x0: a[0], y0: a[1], x1: b[0], y1: b[1], x2: c[0], y2: c[1] } };
}

function paintColour(ctx, colour, box, sx, sy) {
  if (!colour) return;
  ctx.fillStyle = colour;
  if (box.upright) {
    const left = Math.round(box.left * sx);
    const top = Math.round(box.top * sy);
    ctx.fillRect(left, top, Math.round((box.left + box.width) * sx) - left, Math.round((box.top + box.height) * sy) - top);
  } else if (box.contentWidth > 0 && box.contentHeight > 0) {
    throughCorners(ctx, box, sx, sy);
    ctx.fillRect(0, 0, box.contentWidth, box.contentHeight);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}

const makeTile = (width, height) => {
  const tile = new Canvas();
  tile.width = width;
  tile.height = height;
  return tile;
};
const edgesBy = (edges, zoom) => (zoom === 1 ? edges : { left: edges.left / zoom, top: edges.top / zoom, right: edges.right / zoom, bottom: edges.bottom / zoom });
// The images of an element whose border box is `box`: an upright one's in the screen's own pixels, any other's through its
// transforms, in its own px, where `fixed` is as `scroll` is, as in a browser. `canvas` is as `paintImages` has it.
function paintBoxImages(ctx, images, box, sx, sy, canvas = null) {
  const { zoom } = box;
  const [w, h] = [box.contentWidth, box.contentHeight];
  if (!canvas && !(w > 0 && h > 0)) return;
  const view = { left: 0, top: 0, width: ctx.canvas.width, height: ctx.canvas.height };
  const inside = { border: edgesBy(box.border, zoom), padding: edgesBy(box.padding, zoom), canvas, makeCanvas: makeTile };
  if (box.upright) {
    const [left, top] = [Math.round(box.left * sx), Math.round(box.top * sy)];
    const drawn = { left, top, width: Math.round((box.left + box.width) * sx) - left, height: Math.round((box.top + box.height) * sy) - top };
    paintImages(ctx, images, drawn, w > 0 ? (box.width * sx * zoom) / w : sx * zoom, h > 0 ? (box.height * sy * zoom) / h : sy * zoom, { ...inside, view });
    return;
  }
  throughCorners(ctx, box, sx, sy);
  paintImages(ctx, images, { left: 0, top: 0, width: w, height: h }, zoom, zoom, inside);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
/// Paint what is behind everything: the colours, and the images by the root's box -- `root`, its border box as one of the
/// canvases has it -- over all of the window (Backgrounds 3, 2.11.2).
function paintViewport(ctx, { fills, images }, root, width, height, sx, sy) {
  for (const fill of fills) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, width, height);
  }
  if (images && root) paintBoxImages(ctx, images, { ...root, upright: true }, sx, sy, { left: 0, top: 0, width, height });
}
const imagesKey = (images) => (images ? images.key : null);

// CSS `image-rendering`: whether a canvas drawn larger than its pixels is smoothed, or scaled by the nearest pixel
// (`pixelated`, `crisp-edges` and their older names) -- how a pixel-art game keeps its pixels square.
const NEAREST = new Set(["pixelated", "crisp-edges", "-moz-crisp-edges", "-webkit-optimize-contrast", "optimizespeed",
  "optimize-contrast"]);
function smoothOf(canvas) {
  const value = cascadedValue(canvas, "imageRendering") || cascadedValue(canvas, "image-rendering") || "";
  return !NEAREST.has(String(value).trim().toLowerCase());
}

// How opaque an element is drawn: as it is, in what it is in.
function opacityOf(element) {
  let opacity = 1;
  for (let node = element; node && node.nodeType !== 9; node = flatParent(node)) {
    const value = cascadedValue(node, "opacity");
    const n = value === undefined || value === null || value === "" ? 1 : String(value).trim().endsWith("%") ? parseFloat(value) / 100 : Number(value);
    if (Number.isFinite(n)) opacity *= Math.min(1, Math.max(0, n));
  }
  return opacity;
}


/// Install the frame-callback runner and the composite. `win` is the global the page sees; `document` the adapter's.
export function installDisplay(win, document) {
  const hostRequest = win.requestAnimationFrame;
  const hostCancel = win.cancelAnimationFrame;
  const hostTimeout = win.setTimeout;
  if (typeof hostRequest !== "function") return null;

  let callbacks = new Map();
  // The frame's own list while its callbacks run: one cancelled by an earlier callback of the same frame is not called.
  let running = null;
  let nextId = 1;
  let pending = null;
  let screenContext = null;
  // Whether the document's canvases are what the screen shows, and whether the screen is one of them with others
  // stacked above it -- learnt by each composite, and rechecked at most every quarter second while neither (a canvas
  // appended later is found), so a timer does not walk the tree each time.
  let compositing = null;
  let layering = false;
  let checkedAt = 0;
  // The canvases presented as layers over or under the screen's frame, to be withdrawn when they no longer are.
  let layered = new Set();
  // What was last given as the colours beneath the screen (`giveBackdrop`), so an unchanged list is not given again:
  // at first none, as the runtime starts.
  let backdropGiven = "";
  // And as the screen's box (`giveBox`): at first none.
  let boxGiven = "";
  // This adapter's own canvas under the screen's frame, over the whole window, where what the page paints there is more than
  // one colour beneath the screen and one around it (`clothOf`), and what it was last painted with.
  let cloth = null;
  let clothPainted = null;
  let clothFrom = null; // what `clothOf` last read, and its answer
  // What the screen was last painted with while the document's canvases are its layers: its background and size.
  let screenPainted = null;
  // This adapter's own canvas over the whole window, painted in place of the screen while the page holds the screen.
  let stage = null;

  // What the document's canvases are shown on while the screen is not one of them: the screen, or `stage` where the page has
  // the screen for a buffer of its own. The first canvas a page makes once it is ready is handed the screen (document.js),
  // and in a page that then shows another it was a picture's (p5.js makes one for each `loadImage`, before the sketch's
  // canvas) or one the page draws in WebGL and copies from: painted with the page's background, the picture was a blank.
  // null where the page holds the screen and the runtime has no layers to show a stage as.
  const shownOn = (screen) => {
    const ours = screenContext !== null && stage === null; // the screen's context is the one taken here
    if (document._screenHanded && screen._context && !ours) {
      if (!stage) {
        const made = new Canvas();
        if (typeof made._presentAsLayer === "function") {
          stage = made;
          screenContext = stage.getContext("2d");
          screenPainted = null;
        }
      }
      if (stage) {
        const ratio = win.devicePixelRatio || 1;
        const width = Math.max(1, Math.round((win.innerWidth || screen.width) * ratio));
        const height = Math.max(1, Math.round((win.innerHeight || screen.height) * ratio));
        if (stage.width !== width) stage.width = width;
        if (stage.height !== height) stage.height = height;
        return stage;
      }
    } else if (stage) { // the page let the screen go
      stage = null;
      screenContext = null;
      screenPainted = null;
    }
    if (!screenContext) {
      // The screen is the page's only if nothing claimed it; one an engine draws into with WebGL is its own.
      if ((screen._context && screen._contextKind !== "2d") || !(screenContext = screen.getContext("2d"))) return null;
      setHidden(document, "_mainCanvasRouted", true);
    }
    return screen;
  };

  // Present `above` -- the canvases stacked over the screen, lowest first -- as layers over the screen's frame, and
  // `below` -- those stacked under it, lowest first -- as layers under it, each over its CSS box in the screen's pixels;
  // withdraw those that were and no longer are. A placement that has not changed is not sent again (the runtime keeps
  // the last).
  //
  // A layer's rectangle is in the screen's pixels, and the runtime puts it where those go -- the screen's box in the
  // window (`giveBox`), or the whole window in a runtime without boxes -- so a layer is placed as it stands to the
  // screen: relative to the screen's CSS box when the page sized the screen by CSS (The Cursed Mirror gives both
  // its canvases the same 16:9 box, centred, and its interface lines up with its scene only so), relative to the window
  // when it did not (`screenPlacement`).
  const presentLayers = (above, screen, screenShown, below = []) => {
    const now = new Set();
    if (above.length > 0 || below.length > 0) {
      const innerWidth = win.innerWidth || screen.width;
      const innerHeight = win.innerHeight || screen.height;
      let frame = { left: 0, top: 0, width: innerWidth, height: innerHeight };
      const box = screenShown ? screenPlacement(screen, innerWidth, innerHeight) : null;
      if (box && box.width > 0 && box.height > 0) frame = box;
      const sx = screen.width / frame.width;
      const sy = screen.height / frame.height;
      for (let order = 0; order < below.length; order++) {
        const canvas = below[order];
        if (typeof canvas._presentUnderFrame !== "function") continue;
        const box = canvas === cloth ? { left: 0, top: 0, width: innerWidth, height: innerHeight } : boxOf(canvas, innerWidth, innerHeight);
        canvas._presentUnderFrame(order, (box.left - frame.left) * sx, (box.top - frame.top) * sy, box.width * sx,
          box.height * sy, opacityOf(canvas), smoothOf(canvas));
        now.add(canvas);
      }
      for (let order = 0; order < above.length; order++) {
        const canvas = above[order];
        if (typeof canvas._presentAsLayer !== "function") continue;
        const box = canvas === stage ? { left: 0, top: 0, width: innerWidth, height: innerHeight } : boxOf(canvas, innerWidth, innerHeight);
        canvas._presentAsLayer(order, (box.left - frame.left) * sx, (box.top - frame.top) * sy, box.width * sx,
          box.height * sy, opacityOf(canvas), smoothOf(canvas));
        now.add(canvas);
      }
    }
    for (const canvas of layered) {
      if (!now.has(canvas) && typeof canvas._withdrawLayer === "function") canvas._withdrawLayer();
    }
    layered = now;
  };

  // Give the runtime the colours beneath the screen while it is a canvas in the document (`colorsBeneath`), or none
  // while it is not -- the screen then holds the page's background itself, or shows no page -- when they change.
  const giveBackdrop = (screen, inDocument) => {
    if (typeof screen._setBackdrop !== "function") return;
    const colors = inDocument ? colorsBeneath(screen, document) : [];
    const key = colors.join("\n");
    if (key === backdropGiven) return;
    backdropGiven = key;
    screen._setBackdrop(...colors);
  };

  // Give the runtime the screen's box while it is a canvas in the document (`screenBox`), as fractions of the window,
  // whether it is smoothed there, and the colours around it, or none, when they change. A screen of other pixels than
  // the window's that fills it is in a box too when the page asks for the nearest pixel: without one it is smoothed.
  const giveBox = (screen, inDocument) => {
    if (typeof screen._presentInBox !== "function") return;
    const innerWidth = win.innerWidth || screen.width;
    const innerHeight = win.innerHeight || screen.height;
    let given = [];
    if (inDocument) {
      const smooth = smoothOf(screen);
      const box = screenBox(screen, innerWidth, innerHeight);
      const ratio = win.devicePixelRatio || 1;
      if (box) {
        given = [box.left / innerWidth, box.top / innerHeight, box.width / innerWidth, box.height / innerHeight, smooth,
          ...colorsAround(screen, document, innerWidth, innerHeight)];
      } else if (!smooth && (screen.width !== Math.round(innerWidth * ratio) || screen.height !== Math.round(innerHeight * ratio))) {
        given = [0, 0, 1, 1, false];
      }
    }
    const key = given.join("\n");
    if (key === boxGiven) return;
    boxGiven = key;
    screen._presentInBox(...given);
  };

  // The canvas with what the page paints behind the screen while it is a canvas in the document, or null where the colours
  // beneath it and around it say it all: a background with an image, or a colour that covers a part of the window and more
  // than the screen. Painted when it changes.
  const clothOf = (screen) => {
    const innerWidth = win.innerWidth || screen.width;
    const innerHeight = win.innerHeight || screen.height;
    const boxed = screenBox(screen, innerWidth, innerHeight) !== null;
    const chain = borderBoxesOf(screen, innerWidth, innerHeight);
    const hidden = !boxed && screen._context && screen._contextKind !== "2d" && screen._context.getContextAttributes?.()?.alpha === false;
    // The layout answers the same list while no style, sheet or size it was made from has changed (layout.js `keptOr`), and
    // every background here is one of its elements'. A page of gradients asked the cascade for all of them every frame.
    const from = [chain, boxed, hidden, backgroundPictures()];
    if (clothFrom !== null && chain.some((box) => box.element === document.body) && from.every((value, i) => value === clothFrom[i])) return cloth;
    clothFrom = from;
    const needed = withCascadePass(() => chain.some((box) => backgroundImages(box.element) !== null
      || (boxed && box.element !== screen && box.element !== document.documentElement && box.element !== document.body
        && !coversWindow(box, innerWidth, innerHeight) && isPainted(cascadedValue(box.element, "backgroundColor")))));
    if (!needed || hidden) { cloth = null; clothPainted = null; return null; }
    if (cloth === null) {
      cloth = new Canvas();
      if (typeof cloth._presentUnderFrame !== "function" || !cloth.getContext("2d")) { cloth = null; return null; }
    }
    const ratio = win.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(innerWidth * ratio));
    const height = Math.max(1, Math.round(innerHeight * ratio));
    const ctx = cloth.getContext("2d");
    const viewport = withCascadePass(() => viewportFills(ctx, document));
    const [backgrounds] = withCascadePass(() => backgroundsUnder(ctx, [screen], viewport.from, innerWidth, innerHeight));
    const painted = paintedAs(viewport, backgrounds, chain[0], width, height, innerWidth, innerHeight);
    if (painted === clothPainted) return cloth;
    clothPainted = painted;
    if (cloth.width !== width) cloth.width = width;
    if (cloth.height !== height) cloth.height = height;
    paintViewport(ctx, viewport, chain[0], width, height, width / innerWidth, height / innerHeight);
    paintBackgrounds(ctx, backgrounds, width / innerWidth, height / innerHeight);
    return cloth;
  };

  const composite = () => {
    const screen = theScreen();
    if (!screen || !document.documentElement) return;
    const shown = shownCanvases(document.documentElement);
    const at = shown.indexOf(screen);
    compositing = shown.length > 0 && at < 0;
    const above = at < 0 ? [] : shown.slice(at + 1);
    const below = at < 0 ? [] : shown.slice(0, at).filter((canvas) => typeof canvas._presentUnderFrame === "function");
    const behind = at < 0 ? null : clothOf(screen);
    if (behind) below.unshift(behind);
    layering = above.length > 0 || below.length > 0;
    checkedAt = Date.now();
    giveBackdrop(screen, at >= 0);
    giveBox(screen, at >= 0);
    if (!compositing) {
      presentLayers(above, screen, true, below);
      return;
    }
    const target = shownOn(screen);
    if (!target) {
      presentLayers([], screen, false);
      return;
    }
    const ctx = screenContext;
    const beneath = target === stage ? [stage] : [];
    const innerWidth = win.innerWidth || target.width;
    const innerHeight = win.innerHeight || target.height;
    // With the runtime's layers, the screen holds the page's background alone -- painted when it changes -- and the
    // document's canvases are presented over it as layers, each over its box in the window, as for the canvases a
    // page stacks over its screen. They are then presented as a browser presents them: a frame that draws into none
    // of them is not presented again, and a WebGL one whose context did not ask for preserveDrawingBuffer is cleared
    // once it has been (the Khronos suite's buffer-offscreen-test, buffer-preserve-test and the pages that read a
    // canvas back after a composite). Without layers, they are drawn into the screen, below -- and so is a page whose
    // canvas a transform turns, skews or mirrors, which a layer, a box, cannot show: LayaAir turns its stage a quarter
    // turn by its canvas's `transform: matrix(0, 1, -1, 0, ...)` for a landscape game on a portrait screen, and it was
    // presented as the box that matrix's zeros made, nothing. So is one where the background of a canvas, or of what it
    // is in, covers a canvas below it, which the screen, beneath them all, cannot show.
    const canvases = shown.filter((canvas) => canvas.width > 0 && canvas.height > 0);
    const places = canvases.map((canvas) => placementOf(canvas, innerWidth, innerHeight));
    const viewport = withCascadePass(() => viewportFills(ctx, document));
    const backgrounds = withCascadePass(() => backgroundsUnder(ctx, canvases, viewport.from, innerWidth, innerHeight));
    const root = viewport.images && borderBoxesOf(canvases[0] ?? shown[0], innerWidth, innerHeight)[0];
    const sx = target.width / innerWidth;
    const sy = target.height / innerHeight;
    if (canvases.every((canvas) => typeof canvas._presentAsLayer === "function")
      && places.every((place) => place.upright)
      && !backgrounds.some((own, i) => own.some(({ box }) => places.slice(0, i).some((place) => overlap(box, place))))) {
      const under = backgrounds.flat();
      const painted = paintedAs(viewport, under, root, target.width, target.height, innerWidth, innerHeight);
      if (painted !== screenPainted) {
        screenPainted = painted;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.clearRect(0, 0, target.width, target.height);
        paintViewport(ctx, viewport, root, target.width, target.height, sx, sy);
        paintBackgrounds(ctx, under, sx, sy);
      }
      presentLayers([...beneath, ...canvases], screen, false);
      return;
    }
    presentLayers(beneath, screen, false);
    screenPainted = null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, target.width, target.height);
    paintViewport(ctx, viewport, root, target.width, target.height, sx, sy);
    for (let i = 0; i < canvases.length; i++) {
      const canvas = canvases[i];
      const place = places[i];
      paintBackgrounds(ctx, backgrounds[i], sx, sy);
      if (!(place.width > 0 && place.height > 0)) continue;
      ctx.globalAlpha = opacityOf(canvas);
      ctx.imageSmoothingEnabled = smoothOf(canvas);
      if (place.upright) {
        ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, place.left * sx, place.top * sy, place.width * sx, place.height * sy);
        continue;
      }
      // Its content box, through the matrix that puts its corners where the transforms put them.
      const w = place.contentWidth;
      const h = place.contentHeight;
      if (!(w > 0 && h > 0)) continue;
      throughCorners(ctx, place, sx, sy);
      ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, w, h);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.globalAlpha = 1;
  };

  // What the page's animations do in a frame comes before its callbacks, in callbacks of the host's own: they are moved on,
  // then the promises they keep are heard, then the events they have are sent.
  let animating = false;
  const requestFrame = () => {
    if (animationsWaiting()) {
      animating = true;
      hostRequest.call(win, advance);
      hostRequest.call(win, sendEvents);
    }
    pending = hostRequest.call(win, runFrame);
  };
  let waking = null;
  const wakeForAnimations = () => {
    const wait = nextWake();
    if (wait === null || pending !== null) return;
    // Rather a frame late than one early, which has nothing to tell yet.
    if (wait <= 16) { requestFrame(); return; }
    const at = win.performance.now() + wait;
    if (waking !== null && waking.at <= at + 1) return;
    if (waking !== null) win.clearTimeout(waking.id);
    waking = { at, id: hostTimeout.call(win, () => { waking = null; if (pending === null) requestFrame(); }, Math.min(wait, 0x7fffffff)) };
  };

  const runFrame = (time) => {
    pending = null;
    if (!animating && animationsWaiting()) { advance(time); sendEvents(); }
    animating = false;
    const due = callbacks;
    callbacks = new Map();
    running = due;
    for (const callback of due.values()) {
      try {
        callback(time);
      } catch (error) {
        reportException(error);
      }
    }
    running = null;
    // The styles are what the callbacks left: what that starts, starts here.
    updateStyles();
    // The resize step comes after the frame's callbacks and before it is painted (resize-observer.js).
    deliverResizeObservations();
    // Then whether observed elements are in the viewport (intersection-observer.js).
    updateIntersectionObservations(time);
    try {
      composite();
    } catch (error) {
      reportException(error);
    }
    wakeForAnimations();
  };

  // A frame with no callbacks of its own, for a resize observation to be checked in.
  const requestRenderingUpdate = () => {
    if (pending === null) requestFrame();
  };
  setAnimationWake(requestRenderingUpdate);
  setStyleWake(requestRenderingUpdate);
  setRenderingUpdate(requestRenderingUpdate);
  setIntersectionRenderingUpdate(requestRenderingUpdate);
  onBackgroundImage(requestRenderingUpdate);

  // The look is also where a page whose screen is its only canvas and that never asks for a frame has the colours
  // beneath the screen given: the record goes with what the task drew.
  const composited = () => {
    if (compositing === null || (!compositing && !layering && Date.now() - checkedAt >= 250)) {
      const screen = theScreen();
      const shown = screen && document.documentElement ? shownCanvases(document.documentElement) : [];
      const at = shown.indexOf(screen);
      compositing = shown.length > 0 && at < 0;
      layering = at >= 0 && (at < shown.length - 1 || cloth !== null || clothOf(screen) !== null
        || shown.slice(0, at).some((canvas) => typeof canvas._presentUnderFrame === "function"));
      checkedAt = Date.now();
      if (screen) {
        giveBackdrop(screen, at >= 0);
        giveBox(screen, at >= 0);
      }
    }
    return compositing || layering;
  };
  // A timer's callback, then the rendering update the task gives the page when it has canvases to composite or to
  // present as layers.
  const afterTask = (callback) => function timerTask(...args) {
    try {
      return callback.apply(this, args);
    } finally {
      if (composited()) requestRenderingUpdate();
    }
  };
  // A handler that is not a function is text, run as a script of the page when its time comes (HTML 8.7, TimerHandler).
  // `setTimeout("next()", 100)` is one; so is `setTimeout(spawn(), 100)`, a slip many games have: what spawn returned,
  // undefined, is the script `undefined`, which does nothing. The runtime has the platform's timers, of functions only.
  const scriptOf = (handler) => {
    const code = String(handler);
    return () => { runClassicScript(code, "https://game/timer-handler.js"); };
  };
  for (const name of ["setTimeout", "setInterval"]) {
    const host = win[name];
    if (typeof host !== "function") continue;
    win[name] = {
      [name](handler, ...rest) {
        return host.call(win, afterTask(typeof handler === "function" ? handler : scriptOf(handler)), ...rest);
      },
    }[name];
  }

  win.requestAnimationFrame = function requestAnimationFrame(callback) {
    if (typeof callback !== "function") {
      throw new TypeError("Failed to execute 'requestAnimationFrame' on 'Window': parameter 1 is not of type 'Function'.");
    }
    const id = nextId++;
    callbacks.set(id, callback);
    if (pending === null) requestFrame();
    return id;
  };
  win.cancelAnimationFrame = function cancelAnimationFrame(id) {
    callbacks.delete(id);
    if (running !== null) running.delete(id);
    if (callbacks.size === 0 && pending !== null && !animationsWaiting() && typeof hostCancel === "function") {
      hostCancel.call(win, pending);
      pending = null;
    }
  };
  return { composite };
}
