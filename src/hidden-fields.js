// What this adapter keeps on an object a page holds -- the members it gives the runtime's canvas and image to make them
// elements, its own bookkeeping -- is kept out of what the page enumerates. A browser's canvas or image has no property
// of its own: `Object.keys` is empty and `JSON.stringify` writes `{}`, so a game that deep-copies a record holding one
// (`JSON.parse(JSON.stringify(sprite))`, a save game) gets `{}` for it. An enumerable `parentNode` led back through the
// document to the canvas, and the copy threw "Converting circular structure to JSON". The runtime hides its own fields
// (migo-engine #1158); these are this adapter's.
//
// A member made here is non-enumerable; a field that is made later by assignment (`parentNode` when it is appended, `id`
// when the page names it, the lazily made `dataset`) is declared first, so the assignment keeps it hidden.

// `object[key] = value`, non-enumerable.
export function setHidden(object, key, value) {
  Object.defineProperty(object, key, { value, writable: true, configurable: true, enumerable: false });
}

// Each of `fields` (name -> initial value) declared on `object`, non-enumerable: one it has already as an enumerable
// property of its own keeps its value and is hidden; one it has through its prototype, or hidden already, is left alone.
export function declareHidden(object, fields) {
  for (const [key, value] of Object.entries(fields)) {
    const own = Object.getOwnPropertyDescriptor(object, key);
    if (own) {
      if (own.enumerable && own.configurable) Object.defineProperty(object, key, { ...own, enumerable: false });
    } else if (!(key in object)) {
      setHidden(object, key, value);
    }
  }
}
