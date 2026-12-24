// What this adapter knows of an interface by its prototype object, not by `prototype.constructor`: a page may replace that.
// document-register-element, which A-Frame carries, puts a function of its own there for every HTML interface; asked of the
// constructor, `script.src = url` set the attribute, which set the property, until the stack ran out.

const reflecting = new WeakMap(); // prototype -> the attributes its interface reflects itself
const constructors = new WeakMap(); // prototype -> the class that makes its objects

/// The attributes (`names`, lower case) that `Interface` has accessors of its own for.
export const reflects = (Interface, names) => { reflecting.set(Interface.prototype, new Set(names)); };

/// Whether an interface of `element`'s reflects the attribute `name` itself.
export function reflectsAttribute(element, name) {
  for (let proto = Object.getPrototypeOf(element); proto; proto = Object.getPrototypeOf(proto)) {
    if (reflecting.get(proto)?.has(name)) return true;
  }
  return false;
}

/// `Class` makes the objects of its prototype.
export function noteClass(Class) {
  if (!constructors.has(Class.prototype)) constructors.set(Class.prototype, Class);
}

/// The class that made `node`, or one like it.
export const classOf = (node) => constructors.get(Object.getPrototypeOf(node)) ?? node.constructor;
