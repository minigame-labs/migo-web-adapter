// The runtime makes a page's images and canvases (migo.createImage, migo.createCanvas): objects of two classes of its own,
// which this adapter gives an element's members one object at a time. Two things of a browser's were missing.
//
// - What every element has through HTMLElement was not there unless it had been given: `"onprogress" in image` was false,
//   by which lime (OpenFL, HaxeFlixel) chooses to load an image through XMLHttpRequest and to recognise its format
//   itself, and an image that loads in every browser never came.
// - `HTMLCanvasElement.prototype.getContext` and the rest were undefined, and what a page put there -- a wrapper that asks
//   for `preserveDrawingBuffer`, as recorders and test harnesses do -- was never called.
//
// So the runtime's class is made a class under the interface: the interface's prototype is its prototype's, and the
// interface's own members are moved to it from there. What is left on the runtime's prototype -- its internals, the
// mini-game platform's additions -- is found first, as before.

const joined = new WeakSet(); // the runtime's prototypes that have been put under an interface

/// Whether `object` is of a class of the runtime's that is under its interface.
export const isJoined = (object) => joined.has(Object.getPrototypeOf(object));

/// Put the class of `made` under `Interface`, its `members` moved to the interface's prototype. `fields` are what the
/// runtime's constructor assigns that is an accessor of the interface's: they stay fields of the object. A stand-in
/// without a class of its own (an object literal, in tests) is left as it is.
export function joinInterface(made, Interface, members, fields = []) {
  const host = Object.getPrototypeOf(made);
  if (host === null || Object.getPrototypeOf(host) === null || joined.has(host)) return;
  for (const name of members) {
    const descriptor = Object.getOwnPropertyDescriptor(host, name);
    if (!descriptor || !descriptor.configurable) continue;
    Object.defineProperty(Interface.prototype, name, { ...descriptor, enumerable: true });
    delete host[name];
  }
  for (const name of fields) Object.defineProperty(host, name, { value: undefined, writable: true, configurable: true });
  delete host.constructor; // the interface is
  Object.setPrototypeOf(host, Interface.prototype);
  joined.add(host);
}

/// Whether `object` has `name` itself or from the runtime's class, moved or not -- not from what is above the interface.
export function hostHas(object, name) {
  if (!isJoined(object)) return name in object;
  const host = Object.getPrototypeOf(object);
  return Object.prototype.hasOwnProperty.call(object, name) || Object.prototype.hasOwnProperty.call(host, name)
    || Object.prototype.hasOwnProperty.call(Object.getPrototypeOf(host), name);
}
