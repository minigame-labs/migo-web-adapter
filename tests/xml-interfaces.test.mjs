// `instanceof` and `Object.prototype.toString` of an XML document's nodes (src/xml-interfaces.js). The answers are
// Chromium 155's, but for EventTarget: these nodes take no listeners.
import test from "node:test";
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 720, windowHeight: 1280, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0" }),
  onWindowResize: () => {}, createImage: () => ({}),
  createCanvas: () => ({ width: 300, height: 150, getContext() { return {}; } }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
const { document } = globalThis;

const doc = new DOMParser().parseFromString('<?xml version="1.0"?><a x="1"><b>t</b><!--c--><![CDATA[q]]><?p i?></a>', "text/xml");
const a = doc.documentElement;
const nodes = {
  doc, el: a, text: a.firstChild.firstChild, comment: a.childNodes[1], cdata: a.childNodes[2], pi: a.childNodes[3], attr: a.attributes[0],
  frag: doc.createDocumentFragment(), made: document.implementation.createDocument(null, "z"), html: document,
};
const CHROMIUM = {
  doc: "Node,Document,XMLDocument [object XMLDocument]",
  el: "Node,Element [object Element]",
  text: "Node,CharacterData,Text [object Text]",
  comment: "Node,CharacterData,Comment [object Comment]",
  cdata: "Node,CharacterData,Text,CDATASection [object CDATASection]",
  pi: "Node,CharacterData,ProcessingInstruction [object ProcessingInstruction]",
  attr: "Node,Attr [object Attr]",
  frag: "Node,DocumentFragment [object DocumentFragment]",
  made: "Node,Document,XMLDocument [object XMLDocument]",
  html: "Node,Document,HTMLDocument",
};
const INTERFACES = ["Node", "Document", "XMLDocument", "HTMLDocument", "Element", "HTMLElement", "SVGElement", "CharacterData", "Text",
  "CDATASection", "Comment", "ProcessingInstruction", "Attr", "DocumentFragment", "DocumentType"];

for (const [name, expected] of Object.entries(CHROMIUM)) {
  test(`${name} is an instance of what Chromium's is`, () => {
    const of = INTERFACES.filter((i) => nodes[name] instanceof globalThis[i]).join(",");
    const [interfaces, tag] = expected.split(" [");
    assert.equal(of, interfaces);
    if (tag) assert.equal(Object.prototype.toString.call(nodes[name]), `[${tag}`);
  });
}

test("the page's own nodes are what they were, and nothing else is a node", () => {
  const div = document.createElement("div");
  assert.ok(div instanceof Element && div instanceof Node && div instanceof HTMLElement);
  assert.ok(!(div instanceof XMLDocument) && !(div instanceof Document));
  assert.ok(document.createTextNode("x") instanceof Text);
  assert.ok(!(document.createTextNode("x") instanceof CDATASection));
  for (const value of [null, undefined, 1, {}, { nodeType: 1 }]) assert.ok(!(value instanceof Node));
});

test("XMLDocument has no constructor", () => {
  assert.throws(() => new XMLDocument(), /Failed to construct 'XMLDocument': Illegal constructor/);
  assert.equal(Object.getPrototypeOf(XMLDocument), Document);
});

test("an element of the page takes no XML attribute", () => {
  assert.throws(() => document.createElement("div").setAttributeNode(a.attributes[0]), TypeError);
});
