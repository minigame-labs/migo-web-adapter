// `navigator.plugins` and `navigator.mimeTypes` (HTML 8.10.1.6): lists of nothing, as a phone's browser has them. SWFObject and
// old sound libraries look for Flash in them by name, and read their `length`, without asking whether they are there.
const MAKE = Symbol("plugins");
const list = (name) => {
  const holder = { [name]: class {
    constructor(token) { if (token !== MAKE) throw new TypeError(`Failed to construct '${name}': Illegal constructor`); }
    get length() { return 0; }
    item() { return null; }
    namedItem() { return null; }
    get [Symbol.toStringTag]() { return name; }
  } };
  Object.defineProperty(holder[name].prototype, Symbol.iterator, { value: Array.prototype.values, writable: true, configurable: true });
  return holder[name];
};
export const PluginArray = list("PluginArray");
export const MimeTypeArray = list("MimeTypeArray");
Object.defineProperty(PluginArray.prototype, "refresh", { value() {}, writable: true, enumerable: true, configurable: true });
export const plugins = new PluginArray(MAKE);
export const mimeTypes = new MimeTypeArray(MAKE);
