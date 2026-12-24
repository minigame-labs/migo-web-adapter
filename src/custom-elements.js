// Custom elements (HTML 4.13): `customElements.define("a-scene", class extends HTMLElement { ... })` gives the elements of a
// name a class of the page's, with its reactions -- `connectedCallback` and `disconnectedCallback` as one enters and leaves the
// document, `attributeChangedCallback` for the attributes it observes. A-Frame builds its whole scene of them since 1.4, and
// WASM-4 its player: without `customElements` both stopped at their first line.
//
// Which elements are custom, and what they are to be told, is kept here, beside them. element.js says what happens to an
// element (`noteConnected`, `noteDisconnected`, `noteAttributeChanged`), and what is a [CEReactions] method there is made one
// with `withReactions`: what the elements are told during one is told as it ends, in order, as a browser does. Nothing of
// this costs a page that defines no element more than a look at a count.
//
// An element made or parsed before its name is defined is upgraded when it is: every one in the document at once, any other as
// it enters it. Customized built-in elements (`is="..."`, `{ extends: "button" }`) are not here, as they are not in Safari.
import { attributeValue } from "./own-attributes.js";
import DOMException from "./dom-exception.js";
import { reportException } from "./report.js";
import { shadowOf } from "./shadow-tree.js";

const definitions = new Map(); // name -> definition
const byConstructor = new Map(); // constructor -> definition
const states = new WeakMap(); // element -> its definition, or FAILED: its constructor threw, and it is not tried again
const FAILED = Symbol("failed");
const ALREADY_CONSTRUCTED = Symbol("already constructed");

const PCEN = "[-.0-9_a-z\\u{B7}\\u{C0}-\\u{D6}\\u{D8}-\\u{F6}\\u{F8}-\\u{37D}\\u{37F}-\\u{1FFF}\\u{200C}-\\u{200D}\\u{203F}-\\u{2040}\\u{2070}-\\u{218F}\\u{2C00}-\\u{2FEF}\\u{3001}-\\u{D7FF}\\u{F900}-\\u{FDCF}\\u{FDF0}-\\u{FFFD}\\u{10000}-\\u{EFFFF}]*";
const VALID_NAME = new RegExp(`^[a-z]${PCEN}-${PCEN}$`, "u");
const RESERVED = new Set([
  "annotation-xml", "color-profile", "font-face", "font-face-src", "font-face-uri", "font-face-format", "font-face-name", "missing-glyph",
]);
const isValidName = (name) => VALID_NAME.test(name) && !RESERVED.has(name);

/// Whether any name is defined: what the hooks below ask first.
export const anyDefined = () => definitions.size > 0;

/// The definition whose constructor is running as `newTarget`, or null.
export const definitionOf = (newTarget) => (byConstructor.size > 0 && byConstructor.get(newTarget)) || null;

/// The element that constructor is upgrading, which HTMLElement's constructor answers in place of a new one; null when it is
/// making one.
export function upgrading(definition, newTarget) {
  const stack = definition.stack;
  if (stack.length === 0) return null;
  const element = stack[stack.length - 1];
  if (element === ALREADY_CONSTRUCTED) throw new TypeError("Failed to construct 'HTMLElement': This instance is already constructed");
  Object.setPrototypeOf(element, newTarget.prototype);
  stack[stack.length - 1] = ALREADY_CONSTRUCTED;
  return element;
}

export const markCustom = (element, definition) => { states.set(element, definition); };
export const isCustom = (element) => typeof states.get(element) === "object";

/// Whether `element` is `:defined`: any element but one of a custom name that has no class (yet).
export const isDefined = (element) => !String(element.localName || "").includes("-") || isCustom(element)
  || element.namespaceURI !== "http://www.w3.org/1999/xhtml";

// Whether elements are being made for a fragment of markup or a copy: those are upgraded once they are whole.
let inert = 0;
/// What `make` makes, custom elements left to be upgraded.
export function leftToUpgrade(make) {
  if (definitions.size === 0) return make();
  inert++;
  try { return make(); } finally { inert--; }
}

/// `document.createElement(name)` of a defined name: its constructor's, or null for any other name. A constructor that throws,
/// or makes something else, is reported, and the element is what `makeUnknown` makes.
export function createDefined(name, makeUnknown) {
  const definition = inert === 0 ? definitions.get(name) : undefined;
  if (definition === undefined) return null;
  try {
    const element = new definition.constructor();
    if (!element || element.nodeType !== 1 || states.get(element) !== definition) throw new TypeError("The result must implement HTMLElement interface");
    if (element.getAttributeNames().length > 0) throw new DOMException("Failed to execute 'createElement' on 'Document': The result must not have attributes", "NotSupportedError");
    if (element.childNodes.length > 0) throw new DOMException("Failed to execute 'createElement' on 'Document': The result must not have children", "NotSupportedError");
    if (element.parentNode) throw new DOMException("Failed to execute 'createElement' on 'Document': The result must not have a parent", "NotSupportedError");
    return element;
  } catch (error) {
    reportException(error);
    const element = makeUnknown();
    states.set(element, FAILED);
    return element;
  }
}

// What the elements are to be told, for each [CEReactions] method running: element -> its list, the elements in the order the
// first of each was put in. An element is told all of its own before the next is told anything. Outside a method, at once.
const queues = [];
function run(queue) {
  for (const reactions of queue.values()) for (let i = 0; i < reactions.length; i++) reactions[i]();
}
function react(element, reaction) {
  if (queues.length === 0) {
    reaction();
    return;
  }
  const queue = queues[queues.length - 1];
  const reactions = queue.get(element);
  if (reactions === undefined) queue.set(element, [reaction]);
  else reactions.push(reaction);
}

/// `method` as a [CEReactions] one: what it brings about is told to the elements when it ends, however it does.
export function withReactions(method) {
  const wrapped = function (...args) {
    if (definitions.size === 0) return method.apply(this, args);
    queues.push(new Map());
    try {
      return method.apply(this, args);
    } finally {
      run(queues.pop());
    }
  };
  Object.defineProperty(wrapped, "name", { value: method.name, configurable: true });
  Object.defineProperty(wrapped, "length", { value: method.length, configurable: true });
  return wrapped;
}

/// The members `names` of `target` made [CEReactions]: a method, or an accessor's setter.
export function giveReactions(target, names) {
  for (const name of names) {
    const member = Object.getOwnPropertyDescriptor(target, name);
    if (typeof member.value === "function") member.value = withReactions(member.value);
    else member.set = withReactions(member.set);
    Object.defineProperty(target, name, member);
  }
}

function call(element, callback, args) {
  if (typeof callback !== "function") return;
  try { callback.apply(element, args); } catch (error) { reportException(error); }
}

function attributeChanged(element, definition, name, oldValue, value) {
  if (definition.observed.has(name)) call(element, definition.attributeChanged, [name, oldValue, value, null]);
}

// HTML's "upgrade an element", and what it is told then: each attribute it observes and has, and that it is in the document.
function upgrade(element, definition) {
  if (states.has(element)) return;
  states.set(element, FAILED);
  const attributes = element.getAttributeNames().map((name) => [name, attributeValue(element, name)]);
  definition.stack.push(element);
  try {
    if (new definition.constructor() !== element) throw new TypeError("The custom element constructor did not produce the element being upgraded.");
  } catch (error) {
    reportException(error);
    return;
  } finally {
    definition.stack.pop();
  }
  states.set(element, definition);
  for (const [name, value] of attributes) attributeChanged(element, definition, name, null, value);
  if (element.isConnected) call(element, definition.connected, []);
}

// `root` and the elements under it, in tree order, an element's shadow tree before its children.
function elementsOf(root, into = []) {
  if (root.nodeType === 1) into.push(root);
  const shadow = shadowOf(root);
  if (shadow !== null) elementsOf(shadow, into);
  for (const child of root.childNodes || []) if (child.nodeType === 1) elementsOf(child, into);
  return into;
}

const definitionFor = (element) => (element.namespaceURI === "http://www.w3.org/1999/xhtml" ? definitions.get(element.localName) : undefined);

// The contents of templates, whose elements belong to a document of their own with no definitions: none is upgraded there.
const inertRoots = new WeakSet();
export const markInert = (fragment) => { inertRoots.add(fragment); };
export const isInert = (node) => definitions.size > 0 && inertRoots.has(node.getRootNode());

/// The elements of `root`'s tree whose names are defined, made what they are to be.
export function upgradeTree(root) {
  if (definitions.size === 0 || isInert(root)) return;
  for (const element of elementsOf(root)) {
    const definition = states.has(element) ? undefined : definitionFor(element);
    if (definition !== undefined) react(element, () => upgrade(element, definition));
  }
}

/// `node` was put in the document, with what it holds.
export function noteConnected(node) {
  if (definitions.size === 0 || !node.isConnected) return;
  for (const element of elementsOf(node)) {
    const state = states.get(element);
    if (state === undefined) {
      const definition = definitionFor(element);
      if (definition !== undefined) react(element, () => upgrade(element, definition));
    } else if (state !== FAILED) {
      react(element, () => call(element, state.connected, []));
    }
  }
}

/// `node` was taken out of the document, with what it holds.
export function noteDisconnected(node) {
  for (const element of elementsOf(node)) {
    const state = states.get(element);
    if (typeof state === "object") react(element, () => call(element, state.disconnected, []));
  }
}

/// `element`'s attribute `name` is `value` (null: gone), and was `oldValue`.
export function noteAttributeChanged(element, name, oldValue, value) {
  if (definitions.size === 0) return;
  const state = states.get(element);
  if (typeof state === "object" && state.observed.has(name)) react(element, () => attributeChanged(element, state, name, oldValue, value));
}

const isConstructor = (value) => {
  try { Reflect.construct(Object, [], value); return true; } catch { return false; }
};

const fail = (method, message) => `Failed to execute '${method}' on 'CustomElementRegistry': ${message}`;
const CREATE = Symbol("create");

export class CustomElementRegistry {
  #waiting = new Map(); // name -> { promise, resolve }
  #defining = false;

  constructor(key) {
    if (key !== CREATE) throw new TypeError("Failed to construct 'CustomElementRegistry': Illegal constructor");
  }

  define(name, constructor, options) {
    if (arguments.length < 2) throw new TypeError(fail("define", `2 arguments required, but only ${arguments.length} present.`));
    name = String(name);
    if (typeof constructor !== "function") throw new TypeError(fail("define", "parameter 2 is not of type 'Function'."));
    if (!isConstructor(constructor)) throw new TypeError(fail("define", "The provided value is not a constructor."));
    if (!isValidName(name)) throw new DOMException(fail("define", `"${name}" is not a valid custom element name`), "SyntaxError");
    if (definitions.has(name)) throw new DOMException(fail("define", `the name "${name}" has already been used with this registry`), "NotSupportedError");
    if (byConstructor.has(constructor)) throw new DOMException(fail("define", "this constructor has already been used with this registry"), "NotSupportedError");
    if (options && options.extends !== undefined) throw new DOMException(fail("define", "customized built-in elements are not supported"), "NotSupportedError");
    if (this.#defining) throw new DOMException(fail("define", "another define() is running"), "NotSupportedError");
    this.#defining = true;
    const definition = { name, constructor, stack: [], observed: new Set() };
    try {
      const prototype = constructor.prototype;
      if (prototype === null || typeof prototype !== "object") throw new TypeError(fail("define", "constructor prototype is not an object"));
      for (const [key, member] of [["connected", "connectedCallback"], ["disconnected", "disconnectedCallback"], ["adopted", "adoptedCallback"], ["attributeChanged", "attributeChangedCallback"]]) {
        const callback = prototype[member];
        if (callback !== undefined && typeof callback !== "function") throw new TypeError(fail("define", `"${member}" is not a callable object`));
        definition[key] = callback;
      }
      if (definition.attributeChanged !== undefined) {
        const observed = constructor.observedAttributes;
        if (observed !== undefined) definition.observed = new Set(Array.from(observed, String));
      }
    } finally {
      this.#defining = false;
    }
    definitions.set(name, definition);
    byConstructor.set(constructor, definition);
    const root = globalThis.document && globalThis.document.documentElement;
    if (root) for (const element of elementsOf(root)) if (definitionFor(element) === definition) upgrade(element, definition);
    const waiting = this.#waiting.get(name);
    if (waiting !== undefined) {
      this.#waiting.delete(name);
      waiting.resolve(constructor);
    }
  }

  get(name) { return definitions.get(String(name))?.constructor; }
  getName(constructor) { return byConstructor.get(constructor)?.name ?? null; }

  whenDefined(name) {
    name = String(name);
    if (!isValidName(name)) return Promise.reject(new DOMException(fail("whenDefined", `"${name}" is not a valid custom element name`), "SyntaxError"));
    const definition = definitions.get(name);
    if (definition !== undefined) return Promise.resolve(definition.constructor);
    let waiting = this.#waiting.get(name);
    if (waiting === undefined) {
      waiting = {};
      waiting.promise = new Promise((resolve) => { waiting.resolve = resolve; });
      this.#waiting.set(name, waiting);
    }
    return waiting.promise;
  }

  upgrade(root) {
    if (!root || typeof root.nodeType !== "number") throw new TypeError(fail("upgrade", "parameter 1 is not of type 'Node'."));
    if (isInert(root)) return;
    for (const element of elementsOf(root)) {
      const definition = definitionFor(element);
      if (definition !== undefined) upgrade(element, definition);
    }
  }
}

export const customElements = new CustomElementRegistry(CREATE);
