// The window's named properties (HTML, "named access on the Window object"): an element with an id is a property of the
// window, so `<canvas id=c1>` is the bare identifier `c1` -- `let mainCanvas = c1;` is how Bounce Back (js13k 2019) finds its
// canvas, and the habit of js13k games that saved bytes by never calling getElementById ("ReferenceError: c1 is not
// defined" stopped it before its first frame).
//
// WebIDL puts the named properties object between the window and Window.prototype, and this does the same: a Proxy that
// answers a name the window does not have by looking it up. What the window has -- an own property, a `var` or function
// of a classic script, anything on Window.prototype or Object.prototype -- shadows an element of the same name, and a
// `let` or `const` of a script shadows both, as it does in a browser. The lookup is the document's own (`lookup`),
// made when a name is read, so an element added or removed is seen at once and there is no registry to keep in step.
//
// One difference remains, V8's: an assignment to a name that is nowhere -- `typo = 1` in strict mode -- reaches this
// object's set path first and creates the property, where a browser throws a ReferenceError. A read of such a name
// still throws, and `typeof` is still "undefined".

export function installNamedProperties(global, lookup) {
  const inherited = Object.create(Object.getPrototypeOf(global));
  // The lookup reads the document, which reads globals of its own; a name asked for while one is under way is not found.
  let looking = false;
  const find = (name) => {
    if (looking) return null;
    looking = true;
    try { return lookup(name); } finally { looking = false; }
  };
  const named = new Proxy(inherited, {
    get(target, name, receiver) {
      if (typeof name === "string" && !(name in target)) {
        const found = find(name);
        if (found !== null && found !== undefined) return found;
      }
      return Reflect.get(target, name, receiver);
    },
    has(target, name) {
      if (name in target) return true;
      if (typeof name !== "string") return false;
      const found = find(name);
      return found !== null && found !== undefined;
    },
  });
  try {
    Object.setPrototypeOf(global, named);
    return Object.getPrototypeOf(global) === named;
  } catch {
    return false;
  }
}
