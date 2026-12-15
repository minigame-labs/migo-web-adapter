// What every node has beside the tree (DOM 4.4): the Node constants, isSameNode, isEqualNode, compareDocumentPosition, normalize
// and baseURI; an element's namespaceURI, prefix, localName and outerHTML; click(); the content attributes HTMLElement reflects
// (`title`, `lang`, `dir`, `hidden`, `draggable`, `spellcheck`, `translate`, `inert`, `contentEditable`, ...); scrollIntoView and
// the offset members; and the ChildNode members of a text node. A page that asked `node.nodeType === Node.ELEMENT_NODE` compared
// with undefined, and a library that sorted nodes in document order threw.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  getFileSystemManager: () => ({ readFileSync() { throw new Error("none"); } }),
};
await import("../src/index.js");

let failed = 0;
const test = (name, fn) => {
  try { fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n  " + ((e && e.stack) || e)); }
};
const el = (tag, html = "") => { const e = document.createElement(tag); if (html) e.innerHTML = html; return e; };

test("the Node constants are DOM's, on the interface and its instances", () => {
  assert.deepEqual([Node.ELEMENT_NODE, Node.ATTRIBUTE_NODE, Node.TEXT_NODE, Node.CDATA_SECTION_NODE, Node.PROCESSING_INSTRUCTION_NODE, Node.COMMENT_NODE, Node.DOCUMENT_NODE, Node.DOCUMENT_TYPE_NODE, Node.DOCUMENT_FRAGMENT_NODE], [1, 2, 3, 4, 7, 8, 9, 10, 11]);
  assert.deepEqual([Node.DOCUMENT_POSITION_DISCONNECTED, Node.DOCUMENT_POSITION_PRECEDING, Node.DOCUMENT_POSITION_FOLLOWING, Node.DOCUMENT_POSITION_CONTAINS, Node.DOCUMENT_POSITION_CONTAINED_BY, Node.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC], [1, 2, 4, 8, 16, 32]);
  const div = el("div");
  assert.equal(div.nodeType === div.ELEMENT_NODE, true);
  assert.equal(div.nodeType === Node.ELEMENT_NODE, true);
  assert.equal(document.nodeType, Node.DOCUMENT_NODE);
  assert.equal(document.createTextNode("x").nodeType, Node.TEXT_NODE);
});

test("isSameNode and isEqualNode", () => {
  const a = el("div", '<p class="x">a<b>b</b></p>');
  const b = el("div", '<p class="x">a<b>b</b></p>');
  const c = el("div", '<p class="y">a<b>b</b></p>');
  assert.equal(a.isSameNode(a), true);
  assert.equal(a.isSameNode(b), false);
  assert.equal(a.isSameNode(null), false);
  assert.equal(a.isEqualNode(b), true, "the same markup");
  assert.equal(a.isEqualNode(c), false, "an attribute differs");
  assert.equal(a.isEqualNode(null), false);
  assert.equal(a.isEqualNode(el("div")), false, "children differ");
  assert.equal(document.createTextNode("x").isEqualNode(document.createTextNode("x")), true);
  assert.equal(document.createTextNode("x").isEqualNode(document.createTextNode("y")), false);
  assert.equal(document.createComment("x").isEqualNode(document.createTextNode("x")), false, "the kind differs");
  const withOrder = el("div"); withOrder.setAttribute("a", "1"); withOrder.setAttribute("b", "2");
  const otherOrder = el("div"); otherOrder.setAttribute("b", "2"); otherOrder.setAttribute("a", "1");
  assert.equal(withOrder.isEqualNode(otherOrder), true, "attributes in any order");
});

test("compareDocumentPosition: the same tree in tree order, containment, and two trees", () => {
  const root = el("div", "<section><p>a</p><p>b</p></section><footer></footer>");
  const section = root.firstChild;
  const [p1, p2] = section.childNodes;
  const footer = root.lastChild;
  const { DOCUMENT_POSITION_PRECEDING: PRE, DOCUMENT_POSITION_FOLLOWING: FOL, DOCUMENT_POSITION_CONTAINS: CON, DOCUMENT_POSITION_CONTAINED_BY: BY, DOCUMENT_POSITION_DISCONNECTED: DIS, DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC: IMPL } = Node;
  assert.equal(p1.compareDocumentPosition(p1), 0);
  assert.equal(p1.compareDocumentPosition(p2), FOL);
  assert.equal(p2.compareDocumentPosition(p1), PRE);
  assert.equal(p1.compareDocumentPosition(footer), FOL);
  assert.equal(footer.compareDocumentPosition(p1), PRE);
  assert.equal(root.compareDocumentPosition(p1), BY | FOL, "a descendant is contained by it and follows it");
  assert.equal(p1.compareDocumentPosition(root), CON | PRE, "an ancestor contains it and precedes it");
  const lone = el("div");
  const apart = root.compareDocumentPosition(lone);
  assert.equal(apart & DIS, DIS);
  assert.equal(apart & IMPL, IMPL);
  assert.ok((apart & PRE) || (apart & FOL));
  assert.equal(lone.compareDocumentPosition(root) & (PRE | FOL), (apart & PRE) ? FOL : PRE, "the two answers agree");
  assert.equal(document.compareDocumentPosition(document.body), BY | FOL, "the body is in the document");
  assert.equal(document.body.compareDocumentPosition(document.documentElement), CON | PRE);
  assert.equal(document.head.compareDocumentPosition(document.body), FOL);
});

test("normalize joins adjacent text and removes empty text", () => {
  const div = el("div");
  div.appendChild(document.createTextNode("a"));
  div.appendChild(document.createTextNode(""));
  div.appendChild(document.createTextNode("b"));
  const span = el("span");
  span.appendChild(document.createTextNode(""));
  span.appendChild(document.createTextNode("c"));
  span.appendChild(document.createTextNode("d"));
  div.appendChild(span);
  div.appendChild(document.createTextNode(""));
  div.normalize();
  assert.equal(div.childNodes.length, 2);
  assert.equal(div.firstChild.data, "ab");
  assert.equal(span.childNodes.length, 1);
  assert.equal(span.firstChild.data, "cd");
});

test("baseURI is the document's", () => {
  assert.equal(el("div").baseURI, document.baseURI);
  assert.equal(document.createTextNode("x").baseURI, document.baseURI);
});

test("an element's namespaceURI, prefix and localName; an SVG element keeps its case", () => {
  const div = el("DIV");
  assert.equal(div.namespaceURI, "http://www.w3.org/1999/xhtml");
  assert.equal(div.prefix, null);
  assert.equal(div.localName, "div");
  const gradient = document.createElementNS("http://www.w3.org/2000/svg", "linearGradient");
  assert.equal(gradient.namespaceURI, "http://www.w3.org/2000/svg");
  assert.equal(gradient.localName, "linearGradient");
});

test("outerHTML reads the element's markup, comments and SVG included, and writing it replaces the element", () => {
  const div = el("div", '<p id="a">x</p>');
  div.appendChild(document.createComment("c"));
  div.appendChild(el("br"));
  div.className = "k";
  assert.equal(div.outerHTML, '<div class="k"><p id="a">x</p><!--c--><br></div>');
  const host = el("section", "<i>1</i><b>2</b><u>3</u>");
  const b = host.childNodes[1];
  b.outerHTML = "<em>x</em><s>y</s>";
  assert.equal(host.innerHTML, "<i>1</i><em>x</em><s>y</s><u>3</u>");
  host.firstChild.outerHTML = "";
  assert.equal(host.innerHTML, "<em>x</em><s>y</s><u>3</u>");
  const loose = el("div");
  loose.outerHTML = "<p></p>";
  assert.equal(loose.outerHTML, "<div></div>", "an element with no parent is left as it is");
  assert.throws(() => { document.documentElement.outerHTML = "<html></html>"; }, (e) => e.name === "NoModificationAllowedError");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "linearGradient"));
  assert.equal(svg.outerHTML, "<svg><linearGradient></linearGradient></svg>");
});

test("click() dispatches an untrusted click that bubbles, and a disabled control does not", () => {
  const outer = el("div");
  const button = el("button");
  outer.appendChild(button);
  const seen = [];
  outer.addEventListener("click", (event) => seen.push([event.target === button, event.isTrusted, event.bubbles, event.constructor.name]));
  button.click();
  assert.deepEqual(seen, [[true, false, true, "MouseEvent"]]);
  button.disabled = true;
  button.click();
  assert.equal(seen.length, 1, "disabled");
});

test("title, lang, dir, hidden and the rest reflect their attributes both ways", () => {
  const div = el("div");
  assert.equal(div.title, "");
  div.title = "tip";
  assert.equal(div.getAttribute("title"), "tip");
  div.setAttribute("title", "other");
  assert.equal(div.title, "other");
  assert.equal(Object.prototype.hasOwnProperty.call(div, "title"), false, "no copy of the attribute is kept on the element");
  div.lang = "fr";
  assert.equal(div.getAttribute("lang"), "fr");
  assert.equal(div.dir, "");
  div.dir = "RTL";
  assert.equal(div.dir, "rtl");
  div.dir = "sideways";
  assert.equal(div.dir, "", "an invalid keyword is the missing value");
  assert.equal(div.hidden, false);
  div.hidden = true;
  assert.equal(div.getAttribute("hidden"), "");
  assert.equal(div.hidden, true);
  div.hidden = false;
  assert.equal(div.hasAttribute("hidden"), false);
  div.setAttribute("hidden", "hidden");
  assert.equal(div.hidden, true);
  div.removeAttribute("hidden");
  assert.equal(div.hidden, false);
  assert.equal(div.draggable, false);
  const link = el("a");
  assert.equal(link.draggable, false, "an <a> without an href");
  link.setAttribute("href", "x");
  assert.equal(link.draggable, true);
  div.draggable = true;
  assert.equal(div.getAttribute("draggable"), "true");
  assert.equal(div.spellcheck, true);
  div.spellcheck = false;
  assert.equal(div.getAttribute("spellcheck"), "false");
  assert.equal(div.translate, true);
  div.translate = false;
  assert.equal(div.getAttribute("translate"), "no");
  div.inert = true;
  assert.equal(div.hasAttribute("inert"), true);
  div.accessKey = "k";
  assert.equal(div.getAttribute("accesskey"), "k");
  div.setAttribute("inputmode", "NUMERIC");
  assert.equal(div.inputMode, "numeric");
  div.enterKeyHint = "go";
  assert.equal(div.getAttribute("enterkeyhint"), "go");
});

test("contentEditable and isContentEditable follow the attribute and the nearest ancestor that says", () => {
  const outer = el("div");
  const inner = el("div");
  outer.appendChild(inner);
  assert.equal(outer.contentEditable, "inherit");
  assert.equal(inner.isContentEditable, false);
  outer.contentEditable = "true";
  assert.equal(outer.getAttribute("contenteditable"), "true");
  assert.equal(inner.isContentEditable, true);
  inner.contentEditable = "false";
  assert.equal(inner.isContentEditable, false);
  inner.contentEditable = "inherit";
  assert.equal(inner.hasAttribute("contenteditable"), false);
  assert.equal(inner.isContentEditable, true);
  outer.setAttribute("contenteditable", "");
  assert.equal(outer.contentEditable, "true");
  assert.throws(() => { outer.contentEditable = "maybe"; }, SyntaxError);
});

test("the hidden attribute hides the element as the user agent's style sheet does, under an author's display", () => {
  const div = el("div");
  document.body.appendChild(div);
  assert.equal(getComputedStyle(div).display === "none", false);
  div.hidden = true;
  assert.equal(getComputedStyle(div).display, "none");
  div.style.display = "block";
  assert.equal(getComputedStyle(div).display, "block", "an author's display wins");
  div.remove();
});

test("scrollIntoView and the scrolling methods exist and do nothing; scrollWidth is the box's", () => {
  const div = el("div");
  div.scrollIntoView({ block: "center" });
  div.scrollTo(0, 10);
  div.scrollBy({ top: 5 });
  div.scroll(0, 0);
  assert.equal(div.scrollTop, 0);
  assert.equal(typeof div.scrollWidth, "number");
  assert.equal(div.scrollHeight, div.clientHeight);
});

test("offsetParent is <body> for a rendered element, null for <body>, a detached or display:none one; offsetTop and offsetLeft are numbers", () => {
  const div = el("div");
  assert.equal(div.offsetParent, null, "not in the document");
  document.body.appendChild(div);
  assert.equal(div.offsetParent, document.body);
  assert.equal(document.body.offsetParent, null);
  assert.equal(typeof div.offsetTop, "number");
  assert.equal(typeof div.offsetLeft, "number");
  const positioned = el("div");
  positioned.style.position = "relative";
  const child = el("span");
  positioned.appendChild(child);
  document.body.appendChild(positioned);
  assert.equal(child.offsetParent, positioned);
  div.style.display = "none";
  assert.equal(div.offsetParent, null);
  div.remove();
  positioned.remove();
});

test("a text node has before, after and replaceWith", () => {
  const p = el("p");
  const text = document.createTextNode("t");
  p.appendChild(text);
  text.before("a");
  text.after(el("b"));
  assert.equal(p.innerHTML, "at<b></b>");
  text.replaceWith("T");
  assert.equal(p.innerHTML, "aT<b></b>");
  const comment = document.createComment("c");
  p.appendChild(comment);
  comment.after("z");
  assert.equal(p.childNodes[p.childNodes.length - 1].data, "z");
});

if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log("node-members: ok");
