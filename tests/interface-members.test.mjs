// The members of the interfaces this adapter defines are enumerable, as WebIDL has them (src/interfaces.js): a
// `for (const name in object)` loop lists an element's methods and a style's, which libraries read to find a method or
// the platform's prefixed property. The engine's own interfaces are done by the engine; the built-ins are not touched.
import assert from "node:assert/strict";
import { exposeInterfaces } from "../src/interfaces.js";
import HTMLElement, { Node, Element } from "../src/element.js";
import document from "../src/document.js";
import { Event } from "../src/events.js";
import { CSSStyleDeclaration } from "../src/css-style.js";
import EventTarget from "../src/event-target.js";

const keys = (object) => { const out = []; for (const key in object) out.push(key); return out; };
const scope = { Node, Element, HTMLElement, Event, CSSStyleDeclaration, EventTarget, Array, Map, lowerCase: class Hidden { visible() {} } };

const before = [Node, Element, Event, EventTarget].map((cls) => Object.keys(cls.prototype).length);
assert.deepEqual(before, [0, 0, 0, 0], "a class defines its members non-enumerable");

exposeInterfaces(scope);

const element = document.createElement("div");
const listed = keys(element);
for (const name of ["appendChild", "setAttribute", "getAttribute", "addEventListener", "removeChild", "querySelector", "className"]) {
  assert.ok(listed.includes(name), `for-in over an element lists ${name}`);
}
for (const name of ["preventDefault", "stopPropagation", "stopImmediatePropagation"]) {
  assert.ok(keys(Event.prototype).includes(name), `for-in over Event.prototype lists ${name}`);
}
assert.ok(keys(CSSStyleDeclaration.prototype).includes("getPropertyValue"), "a style's methods are listed");
// ... unless the interface is excepted, as index.js excepts the style: its properties, kept on the prototype, stay unlisted.
class Excepted { method() {} }
exposeInterfaces({ Excepted, Other: class Other { method() {} } }, ["Excepted"]);
assert.deepEqual(Object.keys(Excepted.prototype), []);

// What stays as it was: constructor, the adapter's own members, the built-ins, and a name that is not an interface's.
assert.ok(!listed.includes("constructor"));
assert.ok(!listed.some((name) => name.startsWith("_") && Object.getOwnPropertyDescriptor(Element.prototype, name)), "no prototype member of the adapter's own is listed");
assert.deepEqual([Array, Map].map((cls) => Object.keys(cls.prototype).length), [0, 0], "the built-ins are untouched");
assert.equal(Object.getOwnPropertyDescriptor(scope.lowerCase.prototype, "visible").enumerable, false, "a lower-case global is not an interface");
assert.equal(Object.getOwnPropertyDescriptor(Node.prototype, Symbol.toStringTag)?.enumerable ?? false, false, "the class string stays hidden");

// A prototype attribute named like a function's own.
class Sized { get length() { return 1; } get name() { return "n"; } }
exposeInterfaces({ Sized });
assert.deepEqual(Object.keys(Sized.prototype).sort(), ["length", "name"]);
assert.equal(Object.getOwnPropertyDescriptor(Sized, "name").enumerable, false, "the interface object's own name stays hidden");
console.log("interface-members: ok");
