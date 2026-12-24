// The members of the page's one `document`, `navigator`, `screen` and `history` on their interfaces, where WebIDL has them: an
// attribute is an accessor of the interface's prototype, an operation a method of it, and the object has none of its own
// (Document's `location` alone is an own one). A page that changes one for good does it there -- a mirror of an OpenFL game
// says where it is with `Object.defineProperty(Document.prototype, "domain", ...)`, the scripts that hide a page's
// visibility from a game redefine `hidden` -- and an own member of the object stood before it: the game went on reading
// the adapter's.
//
// The object is written as a literal, its members side by side; `membersOnInterface` moves them when the adapter has
// finished putting them there. A document made from text (`createInertDocument`) has members of its own by the same names,
// and is told to the same prototype.

const moved = new WeakMap();     // prototype -> the names that are here for it
const members = new WeakMap();   // object -> its own members' descriptors by name, once they are the interface's

const HANDLER = /^on[a-z]/;     // not `onLine`
// Attributes kept as values here that a page can set.
const SETTABLE = new Set(["body"]);

const refuse = () => new TypeError("Illegal invocation");
const has = (object, name) => Object.prototype.hasOwnProperty.call(object, name);

function accessor(name, settable, enumerable) {
  // A handler attribute holds a function or an object, and null for anything else.
  const isHandler = HANDLER.test(name);
  const holder = {
    get [name]() {
      const own = members.get(this);
      if (own === undefined) throw refuse();
      const member = own[name];
      if (member === undefined) return undefined;
      return member.get ? member.get.call(this) : member.value;
    },
    set [name](value) {
      const own = members.get(this);
      if (own === undefined) throw refuse();
      const member = own[name];
      if (member === undefined) return;
      if (member.set) member.set.call(this, value);
      else if (!member.get) member.value = isHandler && typeof value !== "function" && typeof value !== "object" ? null : value;
    },
  };
  const { get, set } = Object.getOwnPropertyDescriptor(holder, name);
  return { get, set: settable || isHandler ? set : undefined, enumerable, configurable: true };
}

function method(name, enumerable) {
  const holder = {
    [name](...given) {
      const member = members.get(this)?.[name];
      if (member === undefined) throw refuse();
      return member.value.apply(this, given);
    },
  };
  return { value: holder[name], writable: true, enumerable, configurable: true };
}

/// Moves `object`'s own members to `prototype`, but `keep` and the adapter's own (`_x`), which a loop over it does not see.
export function membersOnInterface(object, prototype, keep = []) {
  const own = Object.create(null);
  members.set(object, own);
  if (!moved.has(prototype)) moved.set(prototype, new Set());
  const names = moved.get(prototype);
  for (const name of Object.getOwnPropertyNames(object)) {
    const descriptor = Object.getOwnPropertyDescriptor(object, name);
    if (keep.includes(name) || !descriptor.configurable) continue;
    if (name.startsWith("_")) {
      Object.defineProperty(object, name, { enumerable: false });
      continue;
    }
    // One the interface answers for itself is the object's own exception to it.
    if (has(prototype, name) && !names.has(name)) continue;
    own[name] = descriptor;
    delete object[name];
    if (names.has(name)) continue;
    names.add(name);
    const isMethod = typeof descriptor.value === "function" && !HANDLER.test(name);
    Object.defineProperty(prototype, name, isMethod ? method(name, descriptor.enumerable) : accessor(name, descriptor.set !== undefined || SETTABLE.has(name), descriptor.enumerable));
  }
}

/// Sets what a read-only attribute of `object` answers: the adapter's to change, not the page's.
export function setMember(object, name, value) {
  const member = members.get(object)?.[name];
  if (member) member.value = value;
  else object[name] = value;
}
