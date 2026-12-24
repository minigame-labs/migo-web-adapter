// What is inside an <iframe> with nothing to load (HTML 4.8.5): no `src`, `about:blank` or a `javascript:` URL. Such a frame has
// a window and a document of the page's origin from the moment it is inserted, and a page writes in it: GWT -- every libGDX
// game exported to the web -- makes one, writes an empty document in it and puts its whole program there as scripts, and read
// `contentWindow.document` of a null.
//
// Its document is a live one: `open`, `write` and `close` replace what it holds, and a script put in it runs. The runtime has
// one global scope, so that script runs in the page's: its globals are the page's, and its `window.parent` -- the page's own
// parent, which is the page's window -- is the window a frame's script expects there. In a browser each frame has globals of
// its own, and two frames' `var x` are two.
//
// Its script can send it to a page of the package (`location.replace`, `assign`, `href`), which is read into its document:
// GWT to 2.6 keeps its program in a `<hash>.cache.html` it opens so. That page's scripts too run in the page's scope, where
// `document` is the page's: one that is a page of its own, not a part of this one, does not find itself.
//
// A frame with a `src` to load, or a `srcdoc`, has nothing in it here: `contentWindow` and `contentDocument` are null.
import { attributeValue, removeAttributeValue } from "./own-attributes.js";
import { createInertDocument } from "./document.js";
import { frameHooks, packageFile, prepareScript } from "./element.js";
import EventTarget from "./event-target.js";
import { Event } from "./events.js";
import { parseHtmlDocument } from "./html-fragment.js";
import { documentBaseURI, withinPackage } from "./origin.js";

const contexts = new WeakMap();

function isBlank(frame) {
  if (attributeValue(frame, "srcdoc") !== null) return false;
  const src = String(attributeValue(frame, "src") ?? "").trim();
  return src === "" || /^about:blank(?:[?#]|$)/i.test(src) || /^javascript:/i.test(src);
}

// The end of the markup written so far that can be parsed: a tag, a comment or a script still being written waits for the rest.
function complete(markup) {
  const whole = markup.replace(/<!--[\s\S]*?-->|<(script|style|title|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, (text) => " ".repeat(text.length));
  const unfinished = /<!--|<(?:script|style|title|textarea)\b|<[a-z!\/][^>]*$|<$/i.exec(whole);
  return unfinished ? unfinished.index : markup.length;
}

function frameDocument(frame, window) {
  const doc = createInertDocument();
  let written = "";
  let opened = false;
  const parse = (end) => {
    const markup = written.slice(0, end);
    written = written.slice(end);
    if (markup === "") return;
    const before = new Set(doc.querySelectorAll("script"));
    parseHtmlDocument(markup, doc);
    for (const script of doc.querySelectorAll("script")) {
      if (before.has(script)) continue;
      // The fragment parser leaves a script as innerHTML's are left, not run; the parser's own are.
      script._migoLoaded = false;
      prepareScript(script);
    }
  };
  const open = () => {
    for (const element of [doc.documentElement, doc.head, doc.body]) {
      for (const name of element.getAttributeNames()) removeAttributeValue(element, name);
      for (const child of [...element.childNodes]) if (child !== doc.head && child !== doc.body) element.removeChild(child);
    }
    written = "";
    opened = true;
    members.compatMode = "BackCompat";
    members.readyState = "loading";
  };
  const write = (text) => {
    if (!opened) open();
    if (/^\s*<!doctype\s+html/i.test(text) && doc.head.childNodes.length + doc.body.childNodes.length === 0) members.compatMode = "CSS1Compat";
    written += text;
    parse(complete(written));
  };
  const members = {
    compatMode: "BackCompat",
    readyState: "complete",
    defaultView: window,
    location: window.location,
    hidden: false,
    visibilityState: "visible",
    open() { open(); return doc; },
    write(...text) { write(text.map(String).join("")); },
    writeln(...text) { write(text.map(String).join("") + "\n"); },
    close() {
      if (!opened) return;
      parse(written.length);
      opened = false;
      members.readyState = "complete";
      frame.dispatchEvent(new Event("load"));
    },
  };
  for (const name of Object.keys(members)) {
    Object.defineProperty(doc, name, { get: () => members[name], enumerable: true, configurable: true });
  }
  for (const name of ["URL", "documentURI"]) {
    Object.defineProperty(doc, name, { get: () => window.location.href, enumerable: true, configurable: true });
  }
  Object.defineProperty(doc, "baseURI", { get: () => globalThis.document.baseURI, enumerable: true, configurable: true });
  frameHooks.roots.add(doc.documentElement);
  return doc;
}

// The location of a frame's window. A navigation happens in a task; the last one asked for is the one that does.
function frameLocation(frame, navigated) {
  let url = new URL("about:blank");
  let asked = 0;
  const go = (to) => {
    const next = new URL(String(to), documentBaseURI());
    const turn = ++asked;
    setTimeout(() => {
      if (turn !== asked || !frame.isConnected) return;
      let markup = "";
      try {
        const file = withinPackage(next.href);
        if (/^[a-z][a-z\d+.-]*:/i.test(file)) throw new Error("a frame loads only a page of the package");
        markup = String(globalThis.migo.getFileSystemManager().readFileSync(packageFile(file), "utf8"));
      } catch (error) {
        console.warn("[migo-web-adapter] the page " + next.href + " could not be loaded in a frame:", error);
      }
      url = next;
      navigated(markup);
    }, 0);
  };
  const location = { assign: go, replace: go, reload() { go(url.href); }, toString: () => url.href };
  for (const part of ["protocol", "host", "hostname", "port", "pathname", "search", "hash", "origin"]) {
    Object.defineProperty(location, part, { get: () => url[part], enumerable: true });
  }
  Object.defineProperty(location, "href", { get: () => url.href, set: go, enumerable: true });
  return location;
}

// A frame's window: what is its own, and for the rest -- its scripts' globals, the constructors, the timers -- the page's.
function frameWindow(frame) {
  const events = new EventTarget();
  const own = Object.assign(Object.create(null), {
    parent: globalThis, top: globalThis, frameElement: frame, name: attributeValue(frame, "name") ?? "", closed: false, length: 0,
    addEventListener: (...args) => events.addEventListener(...args),
    removeEventListener: (...args) => events.removeEventListener(...args),
    dispatchEvent: (event) => events.dispatchEvent(event),
  });
  const window = new Proxy(own, {
    get: (_, key) => (key in own ? own[key] : globalThis[key]),
    has: (_, key) => key in own || key in globalThis,
    set(_, key, value) {
      (key in own ? own : globalThis)[key] = value;
      return true;
    },
  });
  const location = frameLocation(frame, (markup) => {
    own.document.open();
    own.document.write(markup);
    own.document.close();
  });
  Object.defineProperty(own, "location", { get: () => location, set: (url) => location.assign(url), enumerable: true });
  own.window = own.self = own.frames = own.globalThis = window;
  own.document = frameDocument(frame, window);
  return window;
}

frameHooks.contentWindow = (frame) => {
  if (!frame.isConnected || !isBlank(frame)) return null;
  let window = contexts.get(frame);
  if (!window) contexts.set(frame, window = frameWindow(frame));
  return window;
};

// A frame put in the page has a new window. Its document is there and loaded at once, and says so before the insertion returns; a
// `javascript:` URL is navigated to, in a task.
frameHooks.inserted = (frame) => {
  contexts.delete(frame);
  if (!isBlank(frame)) return;
  const loaded = () => frame.dispatchEvent(new Event("load"));
  if (/^\s*javascript:/i.test(attributeValue(frame, "src") ?? "")) setTimeout(loaded, 0);
  else loaded();
};
