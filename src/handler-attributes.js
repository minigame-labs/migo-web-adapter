// The event handler attributes of the interfaces that are not elements -- XMLHttpRequest, WebSocket, FileReader: `on<type>`
// accessors on the interface's prototype, each one listener whose place among the listeners is where it was first set
// (HTML 8.1.8.1, element-event-handlers.js). An attribute WebIDL puts on a prototype has to be there: a page finds out
// what a browser has by `"onload" in XMLHttpRequest.prototype`.
import { getHandler, setHandler } from "./element-event-handlers.js";

export function defineHandlerAttributes(prototype, types) {
  for (const type of types) {
    Object.defineProperty(prototype, "on" + type, {
      configurable: true,
      enumerable: true,
      get() { return getHandler(this, type); },
      set(value) { setHandler(this, type, value); },
    });
  }
}

/// The constants of an interface: on the interface object and on its prototype, so on every instance (`socket.OPEN`).
export function defineConstants(interfaceObject, constants) {
  for (const name of Object.keys(constants)) {
    const descriptor = { value: constants[name], enumerable: true };
    Object.defineProperty(interfaceObject, name, descriptor);
    Object.defineProperty(interfaceObject.prototype, name, descriptor);
  }
}
