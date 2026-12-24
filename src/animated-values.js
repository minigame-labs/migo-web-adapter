// Where the styles meet what animates them, neither importing the other: the values the running animations and transitions
// give an element (web-animations.js), which the cascade weighs with the rest (style-sheets.js); and the changes of an
// element's class and style, which are what starts a transition (css-animations.js).

let valuesOf = null;
let stop = 0;

/// `read(element)` is a Map of the values animations give it, property -> { text, transition }, or null; it answers the same
/// Map until they change.
export function provideAnimatedValues(read) { valuesOf = read; }
export const animatedValues = (element) => (valuesOf === null || stop > 0 ? null : valuesOf(element));

/// Runs `read` with the styles as they are without any animation.
export function withoutAnimations(read) {
  stop++;
  try { return read(); } finally { stop--; }
}

let onStyle = null;
let onClass = null;
let update = null;

/// `style(declaration, key, old)` is told before a declaration's property changes, `klass(element, old)` before an element's
/// class does; `flush()` starts what the changes so far start, and is called before the styles are read.
export function watchStyles({ style, klass, flush }) { onStyle = style; onClass = klass; update = flush; }
export const styleChanges = (declaration, key, old) => { if (onStyle !== null) onStyle(declaration, key, old); };
export const updateStyles = () => { if (update !== null) update(); };

// Where an element keeps its class.
const CLASS = Symbol("class");

/// Sets an element's class with no record of its attribute.
export function setClass(element, text) {
  const old = element[CLASS] ?? "";
  if (old === text) return;
  if (onClass !== null) onClass(element, old);
  if (CLASS in element) element[CLASS] = text;
  else Object.defineProperty(element, CLASS, { value: text, writable: true, configurable: true });
}

/// Runs `read` with an element's class as it was, `old`.
export function withClass(element, old, read) {
  const now = element[CLASS] ?? "";
  element[CLASS] = old;
  try { return read(); } finally { element[CLASS] = now; }
}

/// The `className` of an element: its class, whose every change is one of the `class` attribute, which `noted(element, old,
/// text)` records.
export const classNameOf = (noted) => ({
  get() { return this[CLASS] ?? ""; },
  set(value) {
    const text = String(value);
    const old = this[CLASS] ?? "";
    setClass(this, text);
    noted(this, old, text);
  },
  configurable: true,
});
