// History and the page's location (HTML 7.4, 7.2): `history.pushState` and `replaceState` give the page another address
// without loading anything, `back`, `forward` and `go` walk the entries and tell the page with `popstate` (and `hashchange`
// when only the fragment differs), and `location.hash` and `location.search` read and write the address. Routers, and the
// libraries that tidy their address with `history.replaceState(null, "", url)`, call them; `history` was not a name at all,
// and a page that touched it stopped with a ReferenceError. The page is one a game has no way to navigate away from, so an
// address that would load another document -- a different path, query or origin set through `location` -- is not followed:
// the one that is the same document but for its fragment is, as a fragment navigation is.

import { Event, eventAttributes } from "./events.js";
import DOMException from "./dom-exception.js";

export class PopStateEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.state = init.state === undefined ? null : init.state;
  }
}
eventAttributes(PopStateEvent, "state");

export class HashChangeEvent extends Event {
  constructor(type, init = {}) {
    super(type, init);
    this.oldURL = init.oldURL === undefined ? "" : String(init.oldURL);
    this.newURL = init.newURL === undefined ? "" : String(init.newURL);
  }
}
eventAttributes(HashChangeEvent, "oldURL newURL");

// A copy of a state as structured clone makes it, which throws a DataCloneError for what cannot be copied (a function).
const clone = (state) => {
  if (state === null || state === undefined) return null;
  if (typeof globalThis.structuredClone === "function") return globalThis.structuredClone(state);
  return JSON.parse(JSON.stringify(state));
};

/// The location and the history of the page, over the address `href` it starts at. `fire(event)` dispatches an event at the
/// window; the page's `location` object has the address parts the entry in force gives it.
/// The interface of `history`, which has its members (interface-members.js).
export class History {
  constructor() { throw new TypeError("Illegal constructor"); }
}

export function createNavigation({ href, fire }) {
  const entries = [{ url: new URL(href), state: null }];
  let index = 0;
  const current = () => entries[index].url;

  const location = {
    get href() { return current().href; },
    set href(value) { navigate(value, true); },
    get protocol() { return current().protocol; },
    set protocol(value) { void value; },
    get host() { return current().host; },
    set host(value) { void value; },
    get hostname() { return current().hostname; },
    set hostname(value) { void value; },
    get port() { return current().port; },
    set port(value) { void value; },
    get pathname() { return current().pathname; },
    set pathname(value) { const next = new URL(current().href); next.pathname = value; navigate(next.href, true); },
    get search() { return current().search; },
    set search(value) { const next = new URL(current().href); next.search = value; navigate(next.href, true); },
    get hash() { return current().hash; },
    set hash(value) { const next = new URL(current().href); next.hash = value; navigate(next.href, true); },
    get origin() { return current().origin; },
    get ancestorOrigins() { return []; },
    reload() {},
    replace(value) { navigate(value, false); },
    assign(value) { navigate(value, true); },
    toString() { return current().href; },
  };
  Object.defineProperty(location, Symbol.toStringTag, { value: "Location", configurable: true });

  // The fragment navigation `value` is, when it is one: the address is the same but for the fragment. Anything else would
  // load another document, which a game cannot do: it is left as it is.
  function navigate(value, push) {
    let next;
    try { next = new URL(String(value), current().href); } catch { return; }
    const here = current();
    if (next.href === here.href) return;
    const sameDocument = next.origin === here.origin && next.pathname === here.pathname && next.search === here.search;
    if (!sameDocument) return;
    const old = here.href;
    if (push) {
      entries.length = index + 1;
      entries.push({ url: next, state: null });
      index++;
    } else {
      entries[index] = { url: next, state: entries[index].state };
    }
    queueMicrotask(() => fire(new HashChangeEvent("hashchange", { oldURL: old, newURL: next.href })));
  }

  // The address `url` gives the entry: resolved against the current one, and of the page's own origin (HTML 7.4.3).
  function resolve(url, method) {
    if (url === undefined || url === null) return current();
    let next;
    try { next = new URL(String(url), current().href); } catch {
      throw new DOMException(`Failed to execute '${method}' on 'History': A history state object with URL '${url}' cannot be created in a document with origin '${current().origin}'.`, "SecurityError");
    }
    if (next.origin !== current().origin) {
      throw new DOMException(`Failed to execute '${method}' on 'History': A history state object with URL '${next.href}' cannot be created in a document with origin '${current().origin}' and URL '${current().href}'.`, "SecurityError");
    }
    return next;
  }

  let scrollRestoration = "auto";
  const history = {
    get length() { return entries.length; },
    get state() { return entries[index].state === null ? null : clone(entries[index].state); },
    get scrollRestoration() { return scrollRestoration; },
    set scrollRestoration(value) { if (value === "auto" || value === "manual") scrollRestoration = value; },
    pushState(state, _unused, url) {
      const next = resolve(url, "pushState");
      const copy = clone(state);
      entries.length = index + 1;
      entries.push({ url: next, state: copy });
      index++;
    },
    replaceState(state, _unused, url) {
      const next = resolve(url, "replaceState");
      entries[index] = { url: next, state: clone(state) };
    },
    go(delta = 0) {
      const target = index + (Number(delta) | 0);
      if (target === index || target < 0 || target >= entries.length) return;
      const old = current().href;
      index = target;
      const entry = entries[index];
      queueMicrotask(() => {
        fire(new PopStateEvent("popstate", { state: entry.state === null ? null : clone(entry.state) }));
        if (entry.url.href !== old && entry.url.href.split("#")[0] === old.split("#")[0]) {
          fire(new HashChangeEvent("hashchange", { oldURL: old, newURL: entry.url.href }));
        }
      });
    },
    back() { this.go(-1); },
    forward() { this.go(1); },
  };
  Object.setPrototypeOf(history, History.prototype);

  return { location, history };
}
