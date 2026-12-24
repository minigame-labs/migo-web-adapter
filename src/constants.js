/// The constants of an interface: on the interface object and on its prototype, so on every instance (`socket.OPEN`).
export function defineConstants(interfaceObject, constants) {
  for (const name of Object.keys(constants)) {
    const descriptor = { value: constants[name], enumerable: true };
    Object.defineProperty(interfaceObject, name, descriptor);
    Object.defineProperty(interfaceObject.prototype, name, descriptor);
  }
}
