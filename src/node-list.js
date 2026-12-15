// NodeList (DOM 4.2.8): the ordered list of nodes `querySelectorAll` answers -- a snapshot, as the standard has it (a
// page that removes a matched element does not see the list shrink) -- and `getElementsByName`'s, which is live. It is not
// an array: it has `length`, `item(index)`, the iterable members `entries`, `keys`, `values`, `forEach` and an iterator,
// and indexed properties (`list[0]`), and not `map`, `filter` or `push`. Code that tests for one (`list instanceof NodeList`,
// `!Array.isArray(list)`) is answered as in a browser; a list that was an array answered `Array.isArray` true.

const CREATE = Symbol("create a NodeList");
// The function that gives each list its nodes, read at every access: a snapshot's returns the same array, a live one's
// walks the tree again.
const sources = new WeakMap();

const nodesOf = (list, method) => {
  const source = sources.get(list);
  if (source === undefined) throw new TypeError(`Failed to execute '${method}' on 'NodeList': Illegal invocation`);
  return source();
};

const isIndex = (name) => typeof name === "string" && /^(0|[1-9][0-9]*)$/.test(name) && Number(name) < 4294967295;

export class NodeList {
  constructor(token, source) {
    if (token !== CREATE) throw new TypeError("Illegal constructor");
    sources.set(this, source);
  }

  get length() {
    return nodesOf(this, "length").length;
  }

  item(index) {
    if (arguments.length < 1) throw new TypeError("Failed to execute 'item' on 'NodeList': 1 argument required, but only 0 present.");
    return nodesOf(this, "item")[index >>> 0] ?? null;
  }

  forEach(callback, thisArg = undefined) {
    if (arguments.length < 1) throw new TypeError("Failed to execute 'forEach' on 'NodeList': 1 argument required, but only 0 present.");
    if (typeof callback !== "function") throw new TypeError("Failed to execute 'forEach' on 'NodeList': parameter 1 is not of type 'Function'.");
    // The list is read again after each call, as WebIDL's iterable `forEach` reads its pair list: a live list that a
    // callback changes is followed.
    for (let index = 0; index < nodesOf(this, "forEach").length; index++) callback.call(thisArg, nodesOf(this, "forEach")[index], index, this);
  }

  entries() {
    return nodesOf(this, "entries").map((node, index) => [index, node])[Symbol.iterator]();
  }

  keys() {
    return nodesOf(this, "keys").map((_, index) => index)[Symbol.iterator]();
  }

  values() {
    return nodesOf(this, "values").slice()[Symbol.iterator]();
  }
}
Object.defineProperty(NodeList.prototype, Symbol.iterator, { value: NodeList.prototype.values, writable: true, configurable: true });
Object.defineProperty(NodeList.prototype, Symbol.toStringTag, { value: "NodeList", configurable: true });

// Indexed properties are the nodes. There are no named ones.
const handler = {
  get(target, name, receiver) {
    if (isIndex(name)) return sources.get(target)()[Number(name)];
    return Reflect.get(target, name, receiver);
  },
  has(target, name) {
    if (isIndex(name)) return Number(name) < sources.get(target)().length;
    return name in target;
  },
  set(target, name, value, receiver) {
    // An indexed property of a list cannot be assigned (quietly, as a sloppy-mode script has it).
    if (isIndex(name)) return false;
    return Reflect.set(target, name, value, receiver);
  },
  deleteProperty(target, name) {
    if (isIndex(name)) return Number(name) >= sources.get(target)().length;
    return Reflect.deleteProperty(target, name);
  },
  ownKeys(target) {
    return [...sources.get(target)().map((_, index) => String(index)), ...Reflect.ownKeys(target)];
  },
  getOwnPropertyDescriptor(target, name) {
    if (isIndex(name)) {
      const node = sources.get(target)()[Number(name)];
      return node === undefined ? undefined : { value: node, writable: false, enumerable: true, configurable: true };
    }
    return Reflect.getOwnPropertyDescriptor(target, name);
  },
  defineProperty() {
    return false;
  },
};

// A list over `source`, which answers the current nodes each time it is called; `Kind` is the interface it is (NodeList, or
// one that extends it, as RadioNodeList does).
export function nodeList(source, Kind = NodeList) {
  const target = new Kind(CREATE, source);
  const list = new Proxy(target, handler);
  sources.set(list, source);
  return list;
}

// A snapshot of `nodes`, which is what `querySelectorAll` answers.
export function staticNodeList(nodes) {
  const snapshot = nodes.slice();
  return nodeList(() => snapshot);
}
