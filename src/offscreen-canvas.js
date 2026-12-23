// OffscreenCanvas (HTML): a canvas in no document -- what three.js resizes a texture's image on (and only when the
// constructor exists), Babylon and Konva measure text on, LittleJS draws its tile atlases on, Lottie renders frames on.
// It is a host canvas the runtime makes (migo.createCanvas, which after the screen's makes an offscreen one), so it is a
// drawImage and texImage2D source and its contexts' `canvas` is itself, as an OffscreenCanvas's are in a browser; it has
// convertToBlob, which a canvas element's surface does not. transferToImageBitmap is the engine's own: an offscreen host
// canvas has it, answering at once with an ImageBitmap the renderer made from a copy of the canvas, in the stream's
// order (pdf.js decodes its images through it); the screen, an element, has none.
import DOMException from "./dom-exception.js";
import { canvasBlob } from "./canvas-blob.js";
import { installPageWebGLDefaults } from "./webgl-defaults.js";

const OFFSCREEN = Symbol("OffscreenCanvas");

function dimension(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 2 ** 32 - 1) {
    throw new TypeError(`Failed to construct 'OffscreenCanvas': Value is outside the 'unsigned long long' value range (${name}).`);
  }
  return Math.trunc(number);
}

// `width` and `height` are `[EnforceRange] unsigned long long` attributes (HTML): a value that is not a finite
// number, or that is outside 0 to 2^53 - 1 once its fraction is dropped, is a TypeError. A canvas element's are
// `unsigned long`, which wraps such a value instead. They were the host canvas's, which converts as an element's does,
// so `canvas.width = -100` set the default size where a browser throws (web-platform-tests'
// 2d.canvas.host.size.attributes.parse.minus and size.invalid.attributes.idl, offscreen). What passes is handed to
// the host canvas's own member. They are not enumerable, as a member of the interface is not.
function enforceRange(value, name) {
  const number = +value;
  const message = Number.isFinite(number)
    ? "Value is outside the 'unsigned long long' value range."
    : "Value is not a finite number.";
  const integer = Math.trunc(number);
  if (!Number.isFinite(number) || integer < 0 || integer > Number.MAX_SAFE_INTEGER) {
    throw new TypeError(`Failed to set the '${name}' property on 'OffscreenCanvas': ${message}`);
  }
  return integer === 0 ? 0 : integer;
}

function enforceSizeRange(canvas) {
  for (const name of ["width", "height"]) {
    let holder = canvas;
    let descriptor;
    while (holder !== null && (descriptor = Object.getOwnPropertyDescriptor(holder, name)) === undefined) {
      holder = Object.getPrototypeOf(holder);
    }
    if (descriptor === undefined) continue;
    // A host canvas's size is an accessor; a plain value (a stand-in's) is kept here.
    let kept = descriptor.value;
    const get = descriptor.get || (() => kept);
    const set = descriptor.set || ((value) => { kept = value; });
    Object.defineProperty(canvas, name, {
      configurable: true,
      enumerable: false,
      get() { return get.call(this); },
      set(value) { set.call(this, enforceRange(value, name)); },
    });
  }
}

// A canvas with no pixels is an IndexSizeError (HTML), not an empty image.
function convertToBlob(options = {}) {
  const type = options && options.type !== undefined ? String(options.type) : "image/png";
  const quality = options && options.quality;
  try {
    const blob = canvasBlob(this, type, quality);
    if (blob === null) {
      return Promise.reject(new (globalThis.DOMException || DOMException)("The canvas has no pixels.", "IndexSizeError"));
    }
    return Promise.resolve(blob);
  } catch (error) {
    return Promise.reject(error);
  }
}

// OffscreenCanvas's getContext takes an `OffscreenRenderingContextId` (HTML), an enumeration: a name outside it -- "2D",
// "", "experimental-webgl" -- is a TypeError, where an element's getContext answers null; a missing one is a TypeError
// too (web-platform-tests' 2d.canvas.context.casesensitive, emptystring and arguments.missing, offscreen).
const CONTEXT_IDS = ["2d", "bitmaprenderer", "webgl", "webgl2", "webgpu"];

function enforceContextId(canvas) {
  const hostGetContext = canvas.getContext;
  if (typeof hostGetContext !== "function") return;
  Object.defineProperty(canvas, "getContext", {
    value: function getContext(contextId, ...options) {
      if (arguments.length < 1) {
        throw new TypeError("Failed to execute 'getContext' on 'OffscreenCanvas': 1 argument required, but only 0 present.");
      }
      const id = String(contextId);
      if (!CONTEXT_IDS.includes(id)) {
        throw new TypeError(
          `Failed to execute 'getContext' on 'OffscreenCanvas': The provided value '${id}' is not a valid enum value of type OffscreenRenderingContextId.`,
        );
      }
      return hostGetContext.call(this, id, ...options);
    },
    configurable: true,
    writable: true,
  });
}

export class OffscreenCanvas {
  constructor(width, height) {
    if (arguments.length < 2) {
      throw new TypeError(`Failed to construct 'OffscreenCanvas': 2 arguments required, but only ${arguments.length} present.`);
    }
    const w = dimension(width, "width");
    const h = dimension(height, "height");
    const canvas = migo.createCanvas();
    canvas.width = w;
    canvas.height = h;
    enforceSizeRange(canvas);
    Object.defineProperty(canvas, OFFSCREEN, { value: true });
    // Its WebGL contexts are a page's, as an element's are (webgl-defaults.js).
    installPageWebGLDefaults(canvas);
    enforceContextId(canvas);
    Object.defineProperty(canvas, Symbol.toStringTag, { value: "OffscreenCanvas", configurable: true });
    if (typeof canvas.convertToBlob !== "function") {
      Object.defineProperty(canvas, "convertToBlob", { value: convertToBlob, configurable: true, writable: true });
    }
    // A constructor that returns an object makes `new` evaluate to it: the host canvas itself.
    return canvas;
  }

  static [Symbol.hasInstance](value) {
    return value !== null && typeof value === "object" && value[OFFSCREEN] === true;
  }
}
