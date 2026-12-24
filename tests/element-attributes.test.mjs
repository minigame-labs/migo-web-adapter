// `element.attributes` and attribute nodes (src/attributes.js). Ace, the editor Spector.js bundles -- and Phaser 4's
// dev build bundles Spector.js -- walks each <script>'s attributes for its data-ace-* options while it loads; with no
// `attributes` it threw, the build never defined `Phaser`, and no example ran.

import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => {
    const kept = new Map(); // the runtime's canvas keeps its attributes itself
    return {
      width: 0, height: 0, style: {}, getContext: () => ({}), toDataURL: () => "data:,",
      setAttribute(name, value) { kept.set(name, String(value)); }, getAttribute: (name) => kept.get(name) ?? null, removeAttribute(name) { kept.delete(name); },
    };
  },
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
const { document, Attr, NamedNodeMap } = globalThis;

let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n  " + ((e && e.stack) || e)); }
};

test("Ace's walk: each script's attributes, by index, with their names and values", () => {
  const script = document.createElement("script");
  script.setAttribute("data-ace-base", "lib/ace");
  script.setAttribute("data-ace-mode-path", "modes");
  document.head.appendChild(script);
  const options = {};
  const scripts = document.getElementsByTagName("script");
  for (let d = 0; d < scripts.length; d++) {
    const f = scripts[d].attributes;
    for (let g = 0, v = f.length; g < v; g++) {
      const a = f[g];
      if (a.name.indexOf("data-ace-") === 0) options[a.name.replace(/^data-ace-/, "").replace(/-(.)/g, (_, c) => c.toUpperCase())] = a.value;
    }
  }
  assert.deepEqual(options, { base: "lib/ace", modePath: "modes" });
  document.head.removeChild(script);
});

test("the map is live, one Attr per name, and lists id and class set as properties", () => {
  const el = document.createElement("div");
  const map = el.attributes;
  assert.ok(map instanceof NamedNodeMap);
  assert.equal(map, el.attributes);
  assert.equal(map.length, 0);
  assert.equal(el.hasAttributes(), false);
  el.id = "hero";
  el.className = "big";
  el.setAttribute("title", "T");
  assert.equal(map.length, 3);
  assert.deepEqual([...map].map((a) => [a.name, a.value]), [["id", "hero"], ["class", "big"], ["title", "T"]]);
  assert.deepEqual(el.getAttributeNames(), ["id", "class", "title"]);
  assert.equal(map[2], map.item(2));
  assert.equal(map.getNamedItem("TITLE"), map[2]);
  assert.equal(el.getAttributeNode("title"), map[2]);
  assert.equal(map[3], undefined);
  assert.equal(map.item(3), null);
  assert.equal(3 in map, false);
  assert.equal(2 in map, true);
  const title = map.getNamedItem("title");
  assert.ok(title instanceof Attr);
  assert.equal(title.ownerElement, el);
  assert.equal(title.nodeType, 2);
  title.value = "U";
  assert.equal(el.getAttribute("title"), "U", "an attached Attr writes its element's attribute");
  el.setAttribute("title", "V");
  assert.equal(title.value, "V", "and reads it");
});

test("removing an attribute detaches its Attr, which keeps its value", () => {
  const el = document.createElement("div");
  el.setAttribute("data-x", "1");
  const node = el.attributes.getNamedItem("data-x");
  el.removeAttribute("data-x");
  assert.equal(node.ownerElement, null);
  assert.equal(node.value, "1");
  assert.equal(el.attributes.length, 0);
  el.setAttribute("data-x", "2");
  assert.notEqual(el.getAttributeNode("data-x"), node, "a new attribute is a new Attr");
  const removed = el.attributes.removeNamedItem("data-x");
  assert.equal(removed.value, "2");
  assert.equal(el.hasAttribute("data-x"), false);
  assert.throws(() => el.attributes.removeNamedItem("data-x"), (e) => e.name === "NotFoundError");
});

test("createAttribute, setAttributeNode and removeAttributeNode", () => {
  const el = document.createElement("div");
  const attr = document.createAttribute("Data-Y");
  assert.equal(attr.name, "data-y");
  assert.equal(attr.ownerElement, null);
  attr.value = "a";
  assert.equal(el.setAttributeNode(attr), null);
  assert.equal(el.getAttribute("data-y"), "a");
  assert.equal(el.getAttributeNode("data-y"), attr);
  const other = document.createElement("div");
  assert.throws(() => other.setAttributeNode(attr), (e) => e.name === "InUseAttributeError");
  const replacement = document.createAttribute("data-y");
  replacement.value = "b";
  assert.equal(el.setAttributeNode(replacement), attr, "the Attr it replaced");
  assert.equal(attr.ownerElement, null);
  assert.equal(attr.value, "a");
  assert.equal(el.getAttribute("data-y"), "b");
  assert.equal(el.removeAttributeNode(replacement), replacement);
  assert.equal(el.hasAttribute("data-y"), false);
  assert.throws(() => el.removeAttributeNode(replacement), (e) => e.name === "NotFoundError");
  assert.throws(() => el.setAttributeNode({ name: "x", value: "y" }), TypeError);
});

// The namespaced forms (DOM 4.9). Cesium's toolbar buttons are SVG, built with
// `svg.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", ...)`; the Viewer's constructor threw on it.
const XLINK = "http://www.w3.org/1999/xlink";
const SVG = "http://www.w3.org/2000/svg";

test("setAttributeNS / getAttributeNS / hasAttributeNS / removeAttributeNS: an attribute by namespace and local name", () => {
  const use = document.createElementNS(SVG, "use");
  use.setAttributeNS(XLINK, "xlink:href", "#icon");
  assert.equal(use.getAttributeNS(XLINK, "href"), "#icon");
  assert.equal(use.getAttributeNS(null, "href"), null, "no attribute of that local name in no namespace");
  assert.equal(use.getAttributeNS("http://example.com/other", "href"), null, "nor in another namespace");
  assert.equal(use.hasAttributeNS(XLINK, "href"), true);
  assert.equal(use.hasAttributeNS(null, "href"), false);
  assert.equal(use.getAttribute("xlink:href"), "#icon", "and getAttribute finds it by its qualified name");
  assert.equal(use.hasAttribute("xlink:href"), true);
  assert.deepEqual(use.getAttributeNames(), ["xlink:href"]);
  use.setAttributeNS(XLINK, "xlink:href", "#other");
  assert.equal(use.getAttribute("xlink:href"), "#other", "set again: the same attribute, a new value");
  assert.equal(use.attributes.length, 1);
  use.removeAttributeNS(XLINK, "href");
  assert.equal(use.hasAttributeNS(XLINK, "href"), false);
  assert.equal(use.getAttribute("xlink:href"), null);
  use.removeAttributeNS(XLINK, "href");
});

test("an Attr knows its namespace, prefix and local name", () => {
  const use = document.createElementNS(SVG, "use");
  use.setAttributeNS(XLINK, "xlink:href", "#a");
  use.setAttribute("width", "3");
  const attr = use.getAttributeNode("xlink:href");
  assert.equal(attr.name, "xlink:href");
  assert.equal(attr.namespaceURI, XLINK);
  assert.equal(attr.prefix, "xlink");
  assert.equal(attr.localName, "href");
  const plain = use.getAttributeNode("width");
  assert.equal(plain.namespaceURI, null);
  assert.equal(plain.prefix, null);
  assert.equal(plain.localName, "width");
  assert.equal(use.attributes.getNamedItemNS(XLINK, "href"), attr);
  assert.equal(use.attributes.getNamedItemNS(null, "href"), null);
  assert.equal(use.attributes.getNamedItemNS(null, "width"), plain);
});

test("an attribute set without a prefix in a namespace has the namespace and no prefix; one with no namespace is a plain one", () => {
  const el = document.createElement("div");
  el.setAttributeNS("", "plain", "1");
  assert.equal(el.getAttribute("plain"), "1");
  assert.equal(el.getAttributeNS(null, "plain"), "1");
  assert.equal(el.getAttributeNS("", "plain"), "1", "the empty namespace is none");
  el.setAttributeNS("http://example.com/ns", "bare", "2");
  assert.equal(el.getAttributeNS("http://example.com/ns", "bare"), "2");
  assert.equal(el.getAttributeNode("bare").namespaceURI, "http://example.com/ns");
  assert.equal(el.getAttributeNode("bare").prefix, null);
  el.removeAttribute("bare");
  el.setAttribute("bare", "3");
  assert.equal(el.getAttributeNode("bare").namespaceURI, null, "an attribute set again after removal is not namespaced");
});

test("setAttributeNS throws what the DOM says: NamespaceError for a prefix without a namespace, the xml and xmlns rules; InvalidCharacterError for a bad name", () => {
  const el = document.createElement("div");
  const kind = (name) => (e) => e.name === name;
  assert.throws(() => el.setAttributeNS(null, "xlink:href", "x"), kind("NamespaceError"));
  assert.throws(() => el.setAttributeNS(XLINK, "xml:lang", "x"), kind("NamespaceError"));
  el.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:lang", "en");
  assert.equal(el.getAttributeNS("http://www.w3.org/XML/1998/namespace", "lang"), "en");
  assert.throws(() => el.setAttributeNS(XLINK, "xmlns:x", "x"), kind("NamespaceError"));
  assert.throws(() => el.setAttributeNS(XLINK, "xmlns", "x"), kind("NamespaceError"));
  assert.throws(() => el.setAttributeNS("http://www.w3.org/2000/xmlns/", "a:b", "x"), kind("NamespaceError"));
  el.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns:xlink", XLINK);
  assert.equal(el.getAttribute("xmlns:xlink"), XLINK);
  for (const bad of ["", "a b", ":a", "a:", "a/:b", "a: b", "a=b", "a>b", "a\0"]) {
    assert.throws(() => el.setAttributeNS(XLINK, bad, "x"), kind("InvalidCharacterError"), JSON.stringify(bad));
  }
  // What DOM's name rules take since 2025, as Chromium 159 does: the prefix is what comes before the first ":".
  for (const [name, prefix, local] of [["1:2", "1", "2"], ["a:b:c", "a", "b:c"], ["a<:b", "a<", "b"], ["a:b<c", "a", "b<c"], ["-a", null, "-a"], ["\u00e9:\u00e9", "\u00e9", "\u00e9"]]) {
    el.setAttributeNS("urn:x", name, "v");
    const attr = el.getAttributeNode(name);
    assert.deepEqual([attr.prefix, attr.localName, attr.namespaceURI], [prefix, local, "urn:x"], name);
  }
});

test("a copy of an element carries its namespaced attributes", () => {
  const use = document.createElementNS(SVG, "use");
  use.setAttributeNS(XLINK, "xlink:href", "#a");
  const copy = use.cloneNode(true);
  assert.equal(copy.getAttributeNS(XLINK, "href"), "#a");
  assert.equal(copy.getAttributeNode("xlink:href").prefix, "xlink");
  copy.removeAttributeNS(XLINK, "href");
  assert.equal(use.getAttributeNS(XLINK, "href"), "#a", "the copy's removal leaves the original");
});

test("an element's attributes are properties of its map by index and by name, as Chromium 155 has them", () => {
  const div = document.createElement("div");
  for (const [name, value] of [["id", "a"], ["onfocusin", "t"], ["length", "9"], ["data-x", "1"]]) div.setAttribute(name, value);
  const map = div.attributes;
  // jQuery 1.9 reads one so as it loads.
  assert.equal(map.onfocusin, div.getAttributeNode("onfocusin"));
  assert.deepEqual([map.id.value, map["data-x"].name, map.length, map.nothing, map[1].name], ["a", "data-x", 4, undefined, "onfocusin"]);
  assert.deepEqual(["id" in map, "0" in map, "9" in map, "zz" in map, map.hasOwnProperty("id")], [true, true, false, false, true]);
  assert.deepEqual(Object.keys(map), ["0", "1", "2", "3"]);
  assert.ok(Object.getOwnPropertyNames(map).includes("data-x"));
  assert.equal(map.propertyIsEnumerable("id"), false);
});

test("`id` and `className` are the attributes, whichever of the two a script sets", () => {
  document.body.innerHTML = '<p id="a" class="x">t</p>';
  for (const element of [document.getElementById("a"), document.createElement("img"), document.createElement("canvas")]) {
    element.setAttribute("id", "a");
    element.setAttribute("class", "x");
    element.id = "b";
    element.className = "y z";
    assert.deepEqual([element.getAttribute("id"), element.getAttribute("class"), element.attributes.id.value], ["b", "y z", "b"], element.tagName);
    element.className = "";
    assert.deepEqual([element.getAttribute("class"), element.hasAttribute("class")], ["", true], element.tagName);
    element.removeAttribute("class");
    assert.equal(element.getAttribute("class"), null, element.tagName);
  }
});

if (failed) {
  console.log(`element-attributes tests: ${failed} failed`);
  process.exit(1);
}
console.log("element-attributes tests: all passed");
