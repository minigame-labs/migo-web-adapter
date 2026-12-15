// What WebIDL makes of an interface's members: each operation and attribute is an enumerable property of its prototype,
// each static one and each constant an enumerable property of the interface object. A JavaScript class defines its
// members non-enumerable, so `for (const name in element)` listed none of an element's methods, and `for (const name in
// document.body.style)` -- the loop a library reads a style's properties by, to find the one the platform prefixes --
// none of a style's. The members this adapter keeps to itself are named with a leading underscore and stay hidden, and
// so does `constructor`; symbol-keyed members (`@@iterator`, the class string) are WebIDL's non-enumerable ones, and the class string
// is given here to the interfaces that did not define it.
//
// The engine does the same for the interfaces it defines (exposeInterfaces, 98_global_scope_shared.js), before this
// adapter runs; this is the pass for the ones the adapter defines. Applied once, to the interfaces the global scope
// holds, after the adapter has installed them all. Only a class written in JavaScript is touched: a built-in's source
// is "[native code]". `except` names interfaces to leave as they are.
//
// A style is left as it is (index.js): a browser lists every property of a style in a for-in loop, set or not, and this
// adapter's style keeps the properties it has not been given as accessors on the prototype so that a loop over a style
// -- the cascade's, Object.keys's, cssText's -- sees only what was set (css-properties.test.mjs).

function exposeMembers(object, isInterfaceObject) {
  for (const name of Object.getOwnPropertyNames(object)) {
    if (name === "constructor" || name.charCodeAt(0) === 95) continue;
    // `length`, `name` and `prototype` are a function's own, which an interface object is; on a prototype they are an
    // attribute's name like any other.
    if (isInterfaceObject && (name === "prototype" || name === "length" || name === "name")) continue;
    const descriptor = Object.getOwnPropertyDescriptor(object, name);
    if (descriptor === undefined || descriptor.enumerable || !descriptor.configurable) continue;
    descriptor.enumerable = true;
    Object.defineProperty(object, name, descriptor);
  }
}

export function exposeInterfaces(scope, except = []) {
  for (const name of Object.getOwnPropertyNames(scope)) {
    if (except.includes(name)) continue;
    const code = name.charCodeAt(0);
    // Interfaces are named with a capital; a lower-case global is a function, an instance or a namespace.
    if (code < 65 || code > 90) continue;
    const descriptor = Object.getOwnPropertyDescriptor(scope, name);
    // A global that is an accessor is a lazy one: reading it here would install it.
    if (descriptor === undefined || !("value" in descriptor)) continue;
    const interfaceObject = descriptor.value;
    if (typeof interfaceObject !== "function" || Function.prototype.toString.call(interfaceObject).includes("[native code]")) continue;
    exposeMembers(interfaceObject, true);
    const prototype = interfaceObject.prototype;
    if (typeof prototype === "object" && prototype !== null) {
      exposeMembers(prototype, false);
      // The class string (WebIDL 3.7.3): `Object.prototype.toString.call(element)` is "[object HTMLDivElement]", the name
      // libraries tell a DOM object by -- an element from a plain object, an event from an error -- where this was
      // "[object Object]" for every one that did not set its own. An interface under another name (`webkitURL`) is the
      // one it is an alias of, and keeps that name.
      if (interfaceObject.name === name && !Object.prototype.hasOwnProperty.call(prototype, Symbol.toStringTag)) {
        Object.defineProperty(prototype, Symbol.toStringTag, { value: name, configurable: true });
      }
    }
  }
}
