// DOMParser / XMLSerializer: the XML the engines read (bitmap fonts, tile maps, plists, SVG) comes back as the tree a script
// reads it with, and XML that is not well-formed comes back the way a browser answers it -- a document whose root is a
// <parsererror> -- and not as an exception or a half-built tree.
import assert from "node:assert/strict";
import { DOMParser, XMLSerializer } from "../src/dom-parser.js";

const parser = new DOMParser();
const parse = (text, type = "text/xml") => parser.parseFromString(text, type);
const failed = (doc) => doc.getElementsByTagName("parsererror").length > 0;

// A BMFont .fnt in XML, the way Egret and Laya read it: attributes as strings, children in order, text nodes between them.
{
  const doc = parse(`<?xml version="1.0"?>
<font>
  <info face="Arial" size="32" bold="0"/>
  <common lineHeight="36" base="29" scaleW="256" scaleH="256" pages="1"/>
  <chars count="2">
    <char id="65" x="0" y="0" width="20" height="30"/>
    <char id="66" x="21" y="0" width="19" height="30"/>
  </chars>
</font>`);
  assert.equal(failed(doc), false);
  assert.equal(doc.nodeType, 9);
  assert.equal(doc.nodeName, "#document");
  const root = doc.documentElement;
  assert.equal(root.nodeName, "font");
  assert.equal(root.nodeType, 1);
  assert.equal(doc.childNodes.length, 1, "the XML declaration is not a node");
  assert.deepEqual(root.children.map((c) => c.nodeName), ["info", "common", "chars"]);
  assert.equal(root.getElementsByTagName("char").length, 2);
  const info = root.getElementsByTagName("info")[0];
  assert.equal(info.getAttribute("face"), "Arial");
  assert.equal(info.getAttribute("size"), "32", "attributes are strings");
  assert.equal(info.getAttribute("nope"), null);
  assert.equal(info.attributes.length, 3);
  assert.deepEqual([...info.attributes].map((a) => [a.name, a.value]), [["face", "Arial"], ["size", "32"], ["bold", "0"]]);
  assert.equal(info.attributes[0].nodeName, "face");
  assert.equal(info.attributes[0].nodeValue, "Arial");
  // whitespace between elements is text, as in a browser
  assert.deepEqual(root.childNodes.map((n) => n.nodeType), [3, 1, 3, 1, 3, 1, 3]);
  assert.equal(root.firstChild.nodeType, 3);
  assert.equal(info.parentNode, root);
  assert.equal(info.nextSibling.nodeType, 3);
  assert.equal(info.previousSibling.nodeType, 3);
  assert.equal(root.getElementsByTagName("char")[1].getAttribute("id"), "66");
  assert.equal(doc.getElementsByTagName("*").length, 6);
}

// Entities, character references, CDATA, comments, processing instructions.
{
  const doc = parse(`<r a="1 &lt; 2 &amp; &quot;3&quot;">x &amp; y &#65;&#x42; <![CDATA[<raw> & stuff]]><!-- note --><?app go?></r>`);
  assert.equal(failed(doc), false);
  const r = doc.documentElement;
  assert.equal(r.getAttribute("a"), '1 < 2 & "3"');
  assert.equal(r.textContent, "x & y AB <raw> & stuff");
  assert.deepEqual(r.childNodes.map((n) => n.nodeType), [3, 4, 8, 7]);
  assert.equal(r.childNodes[1].nodeName, "#cdata-section");
  assert.equal(r.childNodes[2].data, " note ");
  assert.equal(r.childNodes[3].target, "app");
  assert.equal(r.childNodes[3].data, "go");
  assert.equal(parse("<r>&amp;lt;</r>").documentElement.textContent, "&lt;", "a decoded reference is not decoded again")
  // attribute whitespace is normalised to spaces, as the specification has it
  assert.equal(parse("<r a=\"x\ty\nz\"/>").documentElement.getAttribute("a"), "x y z");
}

// Namespaces and prefixes.
{
  const doc = parse(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#a"/></svg>`, "image/svg+xml");
  const svg = doc.documentElement;
  assert.equal(svg.namespaceURI, "http://www.w3.org/2000/svg");
  const use = svg.firstChild;
  assert.equal(use.namespaceURI, "http://www.w3.org/2000/svg", "the default namespace applies to children");
  assert.equal(use.getAttribute("xlink:href"), "#a");
  assert.equal(use.getAttributeNS("http://www.w3.org/1999/xlink", "href"), "#a");
  const prefixed = parse(`<a:r xmlns:a="urn:x"><a:c/></a:r>`).documentElement;
  assert.equal(prefixed.nodeName, "a:r");
  assert.equal(prefixed.localName, "r");
  assert.equal(prefixed.prefix, "a");
  assert.equal(prefixed.namespaceURI, "urn:x");
  assert.equal(parse(`<r/>`).documentElement.namespaceURI, null);
}

// A plist: a DOCTYPE with a public id, and a document that is all elements.
{
  const doc = parse(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>frame</key><string>{{0,0},{20,30}}</string></dict></plist>`);
  assert.equal(failed(doc), false);
  assert.equal(doc.documentElement.nodeName, "plist");
  assert.equal(doc.getElementsByTagName("key")[0].textContent, "frame");
  assert.equal(doc.getElementsByTagName("string")[0].textContent, "{{0,0},{20,30}}");
}

// Not well-formed: a parsererror document, with a message that says where, never an exception.
for (const [name, text] of [
  ["an unclosed element", "<a><b></a>"],
  ["a mismatched end tag", "<a></b>"],
  ["two roots", "<a/><b/>"],
  ["text outside the root", "hello <a/>"],
  ["an unquoted attribute", "<a x=1/>"],
  ["a repeated attribute", '<a x="1" x="2"/>'],
  ["an undefined entity", "<a>&nbsp;</a>"],
  ["a bare ampersand", "<a>fish & chips</a>"],
  ["an undeclared prefix", "<a:b/>"],
  ["no root", "   "],
  ["an unterminated comment", "<a><!-- x </a>"],
  ["< in an attribute value", '<a x="<"/>'],
  ["]]> in text", "<a>]]></a>"],
]) {
  const doc = parse(text);
  assert.equal(failed(doc), true, `${name}: a parsererror`);
  assert.equal(doc.documentElement.nodeName, "parsererror", `${name}: it is the root`);
  assert.match(doc.documentElement.textContent, /line \d+/, `${name}: the message says where`);
}

// Types.
assert.equal(parse("<a/>", "text/html").contentType, "text/html", "HTML is a document of the page's kind (tests/parsed-documents.test.mjs)");
assert.throws(() => parse("<a/>", "text/plain"), TypeError);
for (const type of ["text/xml", "application/xml", "application/xhtml+xml", "image/svg+xml", "TEXT/XML"]) {
  assert.equal(parse("<a/>", type).documentElement.nodeName, "a", type);
}
assert.equal(parse("<a/>", "application/xml").contentType, "application/xml");

// Serialization round-trips what it parsed.
{
  const serializer = new XMLSerializer();
  const source = `<r a="1 &amp; 2"><c>t &lt; u</c><e/><![CDATA[x]]><!--n--></r>`;
  assert.equal(serializer.serializeToString(parse(source)), source);
  assert.equal(serializer.serializeToString(parse(source).documentElement.firstChild), `<c>t &lt; u</c>`);
  assert.throws(() => serializer.serializeToString({}), TypeError);
}

// getElementById and a very deep tree (no recursion limit on what a real asset nests).
{
  assert.equal(parse(`<r><c id="x"/></r>`).getElementById("x").nodeName, "c");
  const depth = 2000;
  const doc = parse("<a>".repeat(depth) + "</a>".repeat(depth));
  assert.equal(failed(doc), false);
  assert.equal(doc.getElementsByTagName("a").length, depth);
}

// A NodeList, an HTMLCollection and a NamedNodeMap have `item()`: Cesium reads a TMS tile map's TileSet elements with it.
{
  const doc = parse('<TileMap version="1.0.0"><TileSets profile="mercator"><TileSet href="0" order="0"/><TileSet id="two" href="1" order="1"/></TileSets></TileMap>');
  const sets = doc.getElementsByTagName("TileSet");
  assert.equal(sets.length, 2);
  assert.equal(sets.item(0).getAttribute("href"), "0");
  assert.equal(sets.item(1).getAttribute("order"), "1");
  assert.equal(sets.item(2), null, "past the end is null");
  assert.equal(sets.item(-1), null);
  assert.equal(doc.getElementsByTagName("TileMap").item(0), doc.documentElement, "the document's own root is in the list");
  assert.equal(doc.getElementsByTagName("Nope").item(0), null);
  assert.equal(doc.documentElement.getElementsByTagName("TileSets").item(0).children.item(1), sets.item(1), "children is a collection");
  assert.equal(sets.namedItem("two"), sets.item(1), "namedItem finds an id");
  assert.equal(sets.namedItem("three"), null);
  const tileSets = doc.getElementsByTagName("TileSets").item(0);
  assert.equal(tileSets.childNodes.item(0), sets.item(0), "childNodes is a node list");
  assert.equal(tileSets.attributes.item(0).name, "profile");
  assert.equal(tileSets.attributes.getNamedItem("profile").value, "mercator");
  assert.equal(tileSets.attributes.getNamedItem("nope"), null);
  assert.deepEqual(Object.keys(sets), ["0", "1"], "item is not a member");
  assert.deepEqual([...sets].map((el) => el.getAttribute("href")), ["0", "1"], "and the list still iterates as an array");
}

// An element's attributes set and removed, as Chromium 159 does on an SVG document it parsed (They Took My Cat sets each part's
// transform and serializes the document into an image): names kept as given, a new attribute last, the map live, an Attr's
// value its attribute's, an existing namespaced attribute keeping its prefix.
{
  const XLINK = "http://www.w3.org/1999/xlink";
  const doc = parse('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><g id="_a" Fill="red"/><use xlink:href="#x"/></svg>', "image/svg+xml");
  const g = doc.getElementById("_a");
  const s = () => new XMLSerializer().serializeToString(doc);
  g.setAttribute("transform", "rotate(3 1 2)");
  assert.equal(s(), '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><g id="_a" Fill="red" transform="rotate(3 1 2)"/><use xlink:href="#x"/></svg>');
  g.setAttribute("fill", "blue");
  assert.deepEqual([g.getAttribute("Fill"), g.getAttribute("fill"), g.getAttribute("FILL")], ["red", "blue", null], "names are not lower-cased");
  g.setAttribute("transform", 5);
  assert.deepEqual([g.getAttribute("transform"), g.attributes.length], ["5", 4], "set again, in place");
  const attrs = g.attributes;
  g.setAttribute("x", "1");
  assert.equal(attrs.length, 5, "the map is live");
  const x = g.getAttributeNode("x");
  x.value = 7;
  assert.equal(g.getAttribute("x"), "7", "a value is a string");
  x.value = "9";
  assert.deepEqual([g.getAttribute("x"), x.nodeValue, x.textContent], ["9", "9", "9"]);
  g.setAttribute("p:q", "1");
  const pq = g.getAttributeNode("p:q");
  assert.deepEqual([pq.localName, pq.prefix, pq.namespaceURI], ["p:q", null, null], "setAttribute makes no prefix");
  g.setAttributeNS(XLINK, "xlink:title", "t");
  const title = g.getAttributeNodeNS(XLINK, "title");
  assert.deepEqual([title.name, title.prefix, g.getAttributeNS(XLINK, "title"), g.hasAttributeNS(XLINK, "title")], ["xlink:title", "xlink", "t", true]);
  g.setAttributeNS(XLINK, "other:title", "u");
  assert.deepEqual([g.getAttributeNode("xlink:title").value, g.getAttributeNode("xlink:title").prefix, g.getAttributeNode("other:title")], ["u", "xlink", null], "the prefix it had");
  for (const bad of ["", "a b", "a/b", "a=b", "a>b", "a\0"]) {
    assert.throws(() => g.setAttribute(bad, "v"), (e) => e.name === "InvalidCharacterError", JSON.stringify(bad));
  }
  for (const fine of ["a<b", "1a", "-a", "\u00e9"]) { g.setAttribute(fine, "v"); g.removeAttribute(fine); }
  const nsError = [[null, "a:b"], ["urn:x", "xmlns"], ["urn:x", "xml:a"], ["http://www.w3.org/2000/xmlns/", "a"]];
  for (const [ns, name] of nsError) assert.throws(() => g.setAttributeNS(ns, name, "v"), (e) => e.name === "NamespaceError", name);
  for (const name of [":a", "a:"]) assert.throws(() => g.setAttributeNS("urn:x", name, "v"), (e) => e.name === "InvalidCharacterError", name);
  assert.deepEqual([g.toggleAttribute("hidden"), g.toggleAttribute("hidden"), g.toggleAttribute("hidden", 0), g.toggleAttribute("hidden", 1), g.toggleAttribute("hidden", "yes")], [true, false, false, true, true], "force is a boolean");
  g.removeAttribute("transform");
  g.removeAttribute("missing");
  g.removeAttributeNS(XLINK, "title");
  assert.equal(s(), '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><g id="_a" Fill="red" fill="blue" x="9" p:q="1" hidden=""/><use xlink:href="#x"/></svg>');
  assert.equal(g.removeAttributeNode(x), x);
  assert.deepEqual([g.hasAttribute("x"), x.ownerElement], [false, null]);
  assert.throws(() => g.removeAttributeNode(x), (e) => e.name === "NotFoundError", "an Attr it no longer has");
  assert.deepEqual(g.getAttributeNames(), ["id", "Fill", "fill", "p:q", "hidden"]);
  // A changed id is what getElementById finds.
  g.setAttribute("id", "moved");
  assert.deepEqual([doc.getElementById("_a"), doc.getElementById("moved")], [null, g]);
}

// Selectors and the other lookups in an XML document, whose names are compared as they are written. The answers are
// Chromium's (155) for the same code. Quintus reads the image files of a Tiled map with `doc.querySelectorAll("[source]")`.
{
  function xmlq(DOMParser) {
    const doc = new DOMParser().parseFromString('<?xml version="1.0"?><map xmlns:t="urn:t" version="1"><tileset firstgid="1" Name="a"><image source="img/a.png" transId="x"/></tileset><layer id="L" class="big wide"><data><Tile gid="3"/><tile gid="4"/><t:tile gid="5"/></data></layer><objectgroup><object type="A" id="o1"/><object type="a" id="o2" disabled="1"/></objectgroup><a href="x">t</a><input checked="checked" type="checkbox"/></map>', "application/xml");
    const n = (el) => el === null ? null : el === undefined ? "undefined" : el.nodeName + (el.getAttribute("gid") || el.getAttribute("id") || "");
    const all = (root, s) => { try { return Array.from(root.querySelectorAll(s), n).join(); } catch (e) { return e.name; } };
    const layer = doc.querySelector("layer"), data = doc.querySelector("data"), root = doc.documentElement, out = {};
    for (const s of ["[source]", "[transId]", "[transid]", "[Name]", "[name]", "Tile", "tile", "TILE", "map > layer", "#L", ".wide", "object[type=a]", "object[type=a i]", ":root", ":scope > layer", ":scope", "tile:first-of-type", "Tile:first-of-type", "tile:nth-of-type(1)", "data > :nth-child(2)", ":disabled", ":enabled", ":checked", ":link", "layer ~ a", "input:not([type=x])", "object:last-child"]) out[s] = all(doc, s);
    out.scoped = all(root, ":scope > layer"); out.rootin = all(layer, ":root"); out.scopeData = all(data, ":scope > tile");
    out.members = [layer.id, layer.className, doc.children.length, n(doc.firstElementChild), doc.childElementCount, n(layer.nextElementSibling), n(layer.previousElementSibling), n(root.nextElementSibling), n(data.lastElementChild),
      layer.matches("map > .big"), layer.matches("LAYER"), n(data.querySelector("tile").closest("layer")), n(data.closest("none")),
      Array.from(doc.getElementsByClassName("big"), n).join(), Array.from(doc.getElementsByTagNameNS("urn:t", "tile"), n).join(), Array.from(doc.getElementsByTagNameNS("*", "tile"), n).join(), Array.from(root.getElementsByTagNameNS(null, "tile"), n).join(), Array.from(doc.getElementsByTagName("tile"), n).join(),
      Array.from(doc.getElementsByTagNameNS("urn:t", "*"), n).join(), doc.querySelectorAll("tile").item(1).getAttribute("gid"), doc.querySelector("nothing")];
    const f = doc.createDocumentFragment(); f.appendChild(layer); out.fragment = [n(f.querySelector("Tile")), f.children.length, n(doc.querySelector("layer")), all(f, ":scope > layer"), all(f, ":scope")];
    layer.id = "M"; layer.className = "small"; out.set = [layer.getAttribute("id"), layer.getAttribute("class")];
    return out;
  }
  const chromium = {
    "[source]": "image",
    "[transId]": "image",
    "[transid]": "",
    "[Name]": "tileset",
    "[name]": "",
    "Tile": "Tile3",
    "tile": "tile4,t:tile5",
    "TILE": "",
    "map > layer": "layerL",
    "#L": "layerL",
    ".wide": "layerL",
    "object[type=a]": "objecto2",
    "object[type=a i]": "objecto1,objecto2",
    ":root": "map",
    ":scope > layer": "layerL",
    ":scope": "map",
    "tile:first-of-type": "tile4,t:tile5",
    "Tile:first-of-type": "Tile3",
    "tile:nth-of-type(1)": "tile4,t:tile5",
    "data > :nth-child(2)": "tile4",
    ":disabled": "",
    ":enabled": "",
    ":checked": "",
    ":link": "",
    "layer ~ a": "a",
    "input:not([type=x])": "input",
    "object:last-child": "objecto2",
    "scoped": "layerL",
    "rootin": "",
    "scopeData": "tile4,t:tile5",
    "members": ["L", "big wide", 1, "map", 1, "objectgroup", "tileset", null, "t:tile5", true, false, "layerL", null, "layerL", "t:tile5", "tile4,t:tile5", "tile4", "tile4", "t:tile5", "5", null],
    "fragment": ["Tile3", 1, null, "", ""],
    "set": ["M", "small"],
  };
  const mine = xmlq(DOMParser);
  for (const key of Object.keys(chromium)) assert.deepEqual(JSON.parse(JSON.stringify(mine[key])), chromium[key], key);
}

console.log("dom-parser tests: all passed");
