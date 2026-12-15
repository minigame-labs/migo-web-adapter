// The rectangles a page is handed: an element's box as a DOMRect (CSSOM View's `getBoundingClientRect`), the list of an
// element's boxes as a DOMRectList (`getClientRects`), and an observer entry's rectangles as DOMRectReadOnly
// (IntersectionObserverEntry's three, ResizeObserverEntry's `contentRect`). DOMRect and DOMRectReadOnly are the
// runtime's (Geometry Interfaces, installed before any script; the bundle holds them as it holds Map). A runtime without
// them answers a plain object with the same eight members and `toJSON`, which is what every rectangle was before:
// `rect instanceof DOMRect` was false, and a library that tells an element's box from a dictionary by it took the box for
// one.

// A box's size is never negative here, so its origin is its top left.
const plain = (x, y, width, height, frozen) => {
  const top = y, right = x + width, bottom = y + height, left = x;
  const rect = { x, y, width, height, top, right, bottom, left };
  Object.defineProperty(rect, "toJSON", { value() { return { x, y, width, height, top, right, bottom, left }; } });
  return frozen ? Object.freeze(rect) : rect;
};

// A DOMRect: the box of an element, the page's to change.
export function domRect(x, y, width, height) {
  return typeof DOMRect === "function" ? new DOMRect(x, y, width, height) : plain(x, y, width, height, false);
}

// A DOMRectReadOnly: an observer's report of a box.
export function domRectReadOnly(x, y, width, height) {
  return typeof DOMRectReadOnly === "function" ? new DOMRectReadOnly(x, y, width, height) : plain(x, y, width, height, true);
}

const CREATE = Symbol("create a DOMRectList");
let rectsOf;

// DOMRectList (Geometry Interfaces 5): a list of rectangles fixed when it is made, with `length`, `item(index)` and
// indexed properties; WebIDL makes it iterable as an array is, since it has both.
export class DOMRectList {
  #rects;

  constructor(token, rects) {
    if (token !== CREATE) throw new TypeError("Illegal constructor");
    this.#rects = rects;
    for (let index = 0; index < rects.length; index++) {
      Object.defineProperty(this, index, { value: rects[index], enumerable: true });
    }
  }

  get length() {
    return rectsOf(this, "length").length;
  }

  item(index) {
    const rects = rectsOf(this, "item");
    if (arguments.length < 1) throw new TypeError("Failed to execute 'item' on 'DOMRectList': 1 argument required, but only 0 present.");
    return rects[index >>> 0] ?? null;
  }

  static {
    rectsOf = (list, member) => {
      if (list === null || typeof list !== "object" || !(#rects in list)) {
        throw new TypeError(`Failed to execute '${member}' on 'DOMRectList': Illegal invocation`);
      }
      return list.#rects;
    };
  }
}
Object.defineProperty(DOMRectList.prototype, Symbol.iterator, { value: Array.prototype.values, writable: true, configurable: true });
Object.defineProperty(DOMRectList.prototype, Symbol.toStringTag, { value: "DOMRectList", configurable: true });

export function domRectList(rects) {
  return new DOMRectList(CREATE, rects);
}
