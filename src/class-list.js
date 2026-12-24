// DOMTokenList (DOM 3.5): the set of space-separated tokens an attribute holds -- `classList` over `class`, `relList` over
// `rel`, an iframe's `sandbox`, an output's `htmlFor`. p5.js adds "p5Canvas" to its canvas the moment it makes it, and an
// array here (which has no `add`) stopped its `createCanvas`.
//
// The tokens are the attribute's value split on ASCII whitespace, without repeats; every change writes the whole list back
// as the attribute -- but a list with no tokens does not make an attribute that was not there. A token is not empty and
// holds no whitespace (a SyntaxError and an InvalidCharacterError otherwise).

import { attributeValue, setAttributeValue } from "./own-attributes.js";
import DOMException from "./dom-exception.js";

const SPLIT = /[\t\n\f\r ]+/;
const WHITESPACE = /[\t\n\f\r ]/;

const tokensOf = (text) => {
  const tokens = [];
  for (const token of String(text).split(SPLIT)) if (token !== "" && !tokens.includes(token)) tokens.push(token);
  return tokens;
};

function checked(token, method) {
  const text = String(token);
  if (text === "") throw new DOMException(`Failed to execute '${method}' on 'DOMTokenList': The token provided must not be empty.`, "SyntaxError");
  if (WHITESPACE.test(text)) {
    throw new DOMException(`Failed to execute '${method}' on 'DOMTokenList': The token provided ('${text}') contains HTML space characters, which are not valid in tokens.`, "InvalidCharacterError");
  }
  return text;
}

export class DOMTokenList {
  // `owner`'s `attribute`; `supported` is the list of tokens `supports()` answers for, or null where the attribute has none.
  constructor(owner, attribute = "class", supported = null) {
    Object.defineProperty(this, "_owner", { value: owner, writable: true, configurable: true });
    Object.defineProperty(this, "_attribute", { value: attribute, writable: true, configurable: true });
    Object.defineProperty(this, "_supported", { value: supported, writable: true, configurable: true });
  }

  // What the attribute holds, and the write that follows a change.
  _raw() {
    const value = attributeValue(this._owner, this._attribute);
    return value === null ? "" : value;
  }
  _tokens() { return tokensOf(this._raw()); }
  _write(tokens) {
    if (tokens.length === 0 && attributeValue(this._owner, this._attribute) === null) return;
    setAttributeValue(this._owner, this._attribute, tokens.join(" "));
  }

  get length() { return this._tokens().length; }
  get value() { return this._raw(); }
  set value(text) { setAttributeValue(this._owner, this._attribute, String(text)); }
  item(index) {
    const tokens = this._tokens();
    const at = index >>> 0;
    return at < tokens.length ? tokens[at] : null;
  }
  contains(token) { return this._tokens().includes(String(token)); }

  add(...tokens) {
    const checkedTokens = tokens.map((token) => checked(token, "add"));
    const current = this._tokens();
    for (const token of checkedTokens) if (!current.includes(token)) current.push(token);
    this._write(current);
  }

  remove(...tokens) {
    const checkedTokens = tokens.map((token) => checked(token, "remove"));
    this._write(this._tokens().filter((token) => !checkedTokens.includes(token)));
  }

  toggle(token, force) {
    const name = checked(token, "toggle");
    const current = this._tokens();
    if (current.includes(name)) {
      if (force === undefined || !force) {
        this._write(current.filter((candidate) => candidate !== name));
        return false;
      }
      return true;
    }
    if (force !== undefined && !force) return false;
    current.push(name);
    this._write(current);
    return true;
  }

  replace(oldToken, newToken) {
    const from = checked(oldToken, "replace");
    const to = checked(newToken, "replace");
    const current = this._tokens();
    const at = current.indexOf(from);
    if (at === -1) return false;
    // The first instance of `from` becomes `to`, and every later instance of either goes.
    const next = [];
    current.forEach((token, index) => {
      if (index === at) next.push(to);
      else if (index > at && (token === from || token === to)) return;
      else if (index < at && token === to) return;
      else next.push(token);
    });
    this._write(next);
    return true;
  }

  supports(token) {
    if (this._supported === null) throw new TypeError(`Failed to execute 'supports' on 'DOMTokenList': DOMTokenList has no supported tokens.`);
    return this._supported.includes(String(token).toLowerCase());
  }

  forEach(callback, thisArg) { this._tokens().forEach((token, index) => callback.call(thisArg, token, index, this)); }
  keys() { return this._tokens().keys(); }
  values() { return this._tokens().values(); }
  entries() { return this._tokens().entries(); }
  toString() { return this._raw(); }
  [Symbol.iterator]() { return this._tokens()[Symbol.iterator](); }
}

// `classList`: the tokens of `className`, which is the `class` attribute (element.js) -- one that is empty is no attribute
// there, so writing no tokens makes none.
export class ClassList extends DOMTokenList {
  constructor(owner) {
    super(owner, "class");
  }
  _raw() { return String(this._owner.className || ""); }
  _write(tokens) { this._owner.className = tokens.join(" "); }
  set value(text) { this._owner.className = String(text); }
  get value() { return this._raw(); }
}
