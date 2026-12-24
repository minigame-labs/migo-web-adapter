// An element's attributes as the element keeps them, whatever the page made of its methods.
//
// A browser reads and writes an attribute where the element has it: hasAttribute, a selector, a reflected property and the
// style sheets do not call the element's getAttribute. A page may define one of its own. A-Frame's entities answer
// `getAttribute("camera")` with the component's data, and put the attribute itself there when `hasAttribute` says it is
// missing; the adapter's asked the page's getAttribute, said it was there, and `[camera]` found none: a scene without a
// camera of its own never got the default one, and drew nothing.
//
// Each kind of element -- the adapter's, the runtime's canvas and its image -- keeps its three methods here under names no
// page has.
const READ = Symbol("getAttribute");
const WRITE = Symbol("setAttribute");
const REMOVE = Symbol("removeAttribute");

/// Keeps `owner`'s attribute methods, as they are now, for the functions below: a prototype's, or a runtime object's own.
export function keepAttributeMethods(owner) {
  for (const [key, name] of [[READ, "getAttribute"], [WRITE, "setAttribute"], [REMOVE, "removeAttribute"]]) {
    if (typeof owner[name] === "function") Object.defineProperty(owner, key, { value: owner[name], configurable: true, writable: true });
  }
}

/// The value of `element`'s attribute `name`, null when it has none.
export function attributeValue(element, name) {
  const read = element[READ] ?? element.getAttribute;
  return typeof read === "function" ? read.call(element, name) ?? null : null;
}

export function setAttributeValue(element, name, value) {
  const write = element[WRITE] ?? element.setAttribute;
  if (typeof write === "function") write.call(element, name, value);
}

export function removeAttributeValue(element, name) {
  const remove = element[REMOVE] ?? element.removeAttribute;
  if (typeof remove === "function") remove.call(element, name);
}
