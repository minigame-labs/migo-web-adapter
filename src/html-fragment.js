// An HTML fragment, parsed into the adapter's nodes: what `insertAdjacentHTML` is handed.
//
// Not the specification's HTML parser -- there is no tree construction's error recovery here, no foster parenting and no
// implied end tags beyond the void elements -- but the markup a page's scripts write into it at run time: elements with
// attributes (double-quoted, single-quoted, unquoted or bare; the first of a repeated name wins), text, character
// references, comments, and the raw-text elements whose content is not markup. Defold's loader inserts its
// progress bar this way, and an exception there stopped the game before its engine was fetched.
//
// As in a browser, a <script> that arrives as markup is marked already started and never runs, wherever it is inserted.

import { attributeValue, setAttributeValue } from "./own-attributes.js";
import { leftToUpgrade } from "./custom-elements.js";

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
// Raw text: the content up to the matching end tag is text. RCDATA (title, textarea) decodes character references in it.
const RAW_TEXT = new Set(["script", "style", "xmp", "iframe", "noembed", "noframes", "noscript"]);
const RCDATA = new Set(["title", "textarea"]);
// The named references markup written by scripts uses; any other `&name;` is left as it is written.
const NAMED = {
  amp: "&", AMP: "&", lt: "<", LT: "<", gt: ">", GT: ">", quot: '"', QUOT: '"', apos: "'", nbsp: " ", copy: "©",
  reg: "®", hellip: "…", mdash: "—", ndash: "–", times: "×",
};

export function decodeCharacterReferences(text) {
  return String(text).replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);?/g, (whole, ref) => {
    if (ref[0] === "#") {
      const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      if (!(code > 0) || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "�";
      return String.fromCodePoint(code);
    }
    return Object.prototype.hasOwnProperty.call(NAMED, ref) ? NAMED[ref] : whole;
  });
}

const tagOf = (node) => (node && typeof node.tagName === "string" ? node.tagName.toLowerCase() : "");

function setAttribute(element, name, value) {
  if (typeof element.setAttribute === "function") {
    setAttributeValue(element, name, value);
  } else if (name === "id") {
    element.id = value;
  } else if (name === "class") {
    element.className = value;
  } else if (name === "style" && element.style && "cssText" in element.style) {
    element.style.cssText = value;
  } else if (/^[a-z_$][a-z0-9_$]*$/.test(name)) {
    element[name] = value;
  }
}

const SECTIONS = ["tbody", "thead", "tfoot"];
const TABLE_PARTS = new Set([...SECTIONS, "caption", "col", "colgroup", "td", "th", "tr"]);

// The nodes `html` describes, in order, each with its descendants; made with `document`'s factories and joined with
// `appendChildTo(parent, child)` (a host canvas has no appendChild of its own). `context` is the element they will be the
// children of (HTML's fragment parsing context element): a <tr> parsed into a <table>'s innerHTML is in a table. `page` is
// given for a whole document's markup (`parseHtmlDocument`), whose <html>, <head> and <body> are there already.
export function parseHtmlFragment(html, document, appendChildTo = (parent, child) => parent.appendChild(child), context = null, page = null) {
  const s = String(html);
  // Within an element whose content is not markup, neither is this: the tokenizer starts in the context element's state
  // (HTML 13.4), and no end tag ends it. vConsole compiles its templates to `script.innerHTML = code`, whose strings hold
  // tags; parsed as markup, the code lost them, and the console threw while it was built.
  const within = tagOf(context);
  if (RAW_TEXT.has(within) || RCDATA.has(within)) {
    const content = RCDATA.has(within) ? decodeCharacterReferences(s) : s;
    return content ? [document.createTextNode(content)] : [];
  }
  const roots = [];
  const open = [];
  const append = (node) => {
    const parent = open[open.length - 1];
    if (parent) appendChildTo(parent, node);
    else if (page) page.append(node);
    else roots.push(node);
  };
  const current = () => tagOf(open.length ? open[open.length - 1] : context);
  // Closes the innermost open element of `tags`, and what it holds; none is closed past one of `stops`.
  const closeInnermost = (tags, stops) => {
    for (let k = open.length - 1; k >= 0; k--) {
      const tag = tagOf(open[k]);
      if (tags.includes(tag)) { open.length = k; return; }
      if (stops.includes(tag)) return;
    }
  };
  const implied = (tag) => { const element = document.createElement(tag); append(element); open.push(element); };
  // The table structure HTML's tree builder supplies (13.2.6.4.9-15): a row is in a section -- a <tr> started in a <table>
  // gets a <tbody>, a cell started in a table or a section gets its row -- and a cell, row or section started while one is
  // open closes it, so `<tr><td>a<td>b` is a row of two cells, not a cell in a cell. A table's markup with the section
  // left out, the way most is written, made rows that were the table's children, which `table.tBodies` and a style for
  // `tbody tr` never found.
  const tableStructure = (name) => {
    if (name === "td" || name === "th") {
      closeInnermost(["td", "th"], ["tr", "table", ...SECTIONS]);
      if (current() === "table") implied("tbody");
      if (SECTIONS.includes(current())) implied("tr");
    } else if (name === "tr") {
      closeInnermost(["tr"], ["table", ...SECTIONS]);
      if (current() === "table") implied("tbody");
    } else if (SECTIONS.includes(name)) {
      closeInnermost(SECTIONS, ["table"]);
    }
  };
  // A tag of a table's parts, or of the document's, where there is no table open to have it, is dropped, not what it holds
  // (13.2.6.4.7). A template's contents have no context: there a row is made as it is written.
  const misplaced = (name) => {
    if (page || context === null) return false;
    if (["html", "head", "body", "frame"].includes(name)) return true;
    if (!TABLE_PARTS.has(name)) return false;
    return !TABLE_PARTS.has(within) && within !== "table" && within !== "template" && !open.some((element) => tagOf(element) === "table" || tagOf(element) === "template");
  };
  const text = (data) => { if (data) append(document.createTextNode(data)); };
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    if (lt === -1) { text(decodeCharacterReferences(s.slice(i))); break; }
    if (lt > i) { text(decodeCharacterReferences(s.slice(i, lt))); i = lt; }
    const comment = commentAt(s, i);
    if (comment !== null) {
      if (comment.data !== null) append(document.createComment(comment.data));
      i = comment.end;
      continue;
    }
    const next = s[i + 1];
    if (next === "/") {
      const end = /^<\/([A-Za-z][^\s/>]*)[^>]*(>|$)/.exec(s.slice(i));
      if (!end) { text("<"); i += 1; continue; }
      const name = end[1].toLowerCase();
      if (page) page.endTag(name, open.length === 0);
      let k = open.length - 1;
      while (k >= 0 && tagOf(open[k]) !== name) k--;
      if (k >= 0) open.length = k;
      // An end tag of neither has made one of each since before there was a rule for it (13.2.6.4.7).
      else if (name === "p" || name === "br") append(document.createElement(name));
      i += end[0].length;
      continue;
    }
    const start = /^<([A-Za-z][^\s/>]*)/.exec(s.slice(i));
    if (!start) { text("<"); i += 1; continue; }
    const name = start[1].toLowerCase();
    i += start[0].length;
    const attributes = [];
    while (i < s.length) {
      while (i < s.length && /\s/.test(s[i])) i++;
      if (s[i] === ">") { i++; break; }
      if (s[i] === "/") { i++; continue; } // `<div/>` is an open div in HTML: the solidus is ignored
      const attr = /^[^\s/>][^\s/>=]*/.exec(s.slice(i));
      if (!attr) { i++; continue; }
      const attrName = attr[0].toLowerCase();
      i += attr[0].length;
      while (i < s.length && /\s/.test(s[i])) i++;
      let value = "";
      if (s[i] === "=") {
        i++;
        while (i < s.length && /\s/.test(s[i])) i++;
        const quote = s[i];
        if (quote === '"' || quote === "'") {
          const end = s.indexOf(quote, i + 1);
          value = s.slice(i + 1, end === -1 ? s.length : end);
          i = end === -1 ? s.length : end + 1;
        } else {
          value = /^[^\s>]*/.exec(s.slice(i))[0];
          i += value.length;
        }
        value = decodeCharacterReferences(value);
      }
      if (!attributes.some(([n]) => n === attrName)) attributes.push([attrName, value]);
    }
    if (page && page.startTag(name, attributes, open.length === 0)) continue;
    if (misplaced(name)) continue;
    tableStructure(name);
    // A custom element in markup is upgraded as it enters the document, with its attributes and children.
    const element = name.includes("-") ? leftToUpgrade(() => document.createElement(name)) : document.createElement(name);
    if (name === "script") element._migoLoaded = true;
    for (const [n, v] of attributes) setAttribute(element, n, v);
    append(element);
    // A document parsed from text runs no script, so what a <noscript> in it holds is markup.
    if ((RAW_TEXT.has(name) && !(page && name === "noscript")) || RCDATA.has(name)) {
      const rest = s.slice(i);
      const close = new RegExp(`</${name}(?=[\\s/>]|$)`, "i").exec(rest);
      const content = rest.slice(0, close ? close.index : rest.length);
      if (content) appendChildTo(element, document.createTextNode(RCDATA.has(name) ? decodeCharacterReferences(content) : content));
      if (!close) break;
      const gt = s.indexOf(">", i + close.index);
      i = gt === -1 ? s.length : gt + 1;
      continue;
    }
    if (!VOID.has(name)) open.push(element);
  }
  return roots;
}

// The comment, or what the tokenizer makes one of, that starts at the `<` at `i`: `{ data, end }`, `data` null for what leaves
// nothing (a doctype in markup, `</>`), or null when it is none (HTML 13.2.5.6-8 and 41-54). A `<?`, a `<!` that begins
// neither a comment nor a doctype and a `</` before no letter are a comment up to the next `>`. Lit marks the places its
// templates fill with `<?lit$...$>` and finds them as comments: dropped, a component showed its template and nothing in it.
function commentAt(s, i) {
  const upTo = (from) => {
    const end = s.indexOf(">", from);
    return { data: s.slice(from, end === -1 ? s.length : end), end: end === -1 ? s.length : end + 1 };
  };
  if (s.startsWith("<!--", i)) {
    const none = /^-?>/.exec(s.slice(i + 4, i + 6));
    if (none) return { data: "", end: i + 4 + none[0].length };
    const close = /--!?>/g;
    close.lastIndex = i + 4;
    const end = close.exec(s);
    return end ? { data: s.slice(i + 4, end.index), end: end.index + end[0].length } : { data: s.slice(i + 4).replace(/--?!?$/, ""), end: s.length };
  }
  if (s[i + 1] === "!") return /^doctype/i.test(s.slice(i + 2, i + 9)) ? { data: null, end: upTo(i).end } : upTo(i + 2);
  // Chromium 155 makes `<?name ...>` a processing instruction, and a comment of the rest; here each is a comment, as in
  // every browser before it.
  if (s[i + 1] === "?") return i + 2 === s.length ? { data: null, end: s.length } : upTo(i + 1);
  if (s[i + 1] !== "/" || i + 2 >= s.length || /[A-Za-z]/.test(s[i + 2])) return null;
  return s[i + 2] === ">" ? { data: null, end: i + 3 } : upTo(i + 2);
}

const HEAD_CONTENT = new Set(["base", "basefont", "bgsound", "link", "meta", "title", "noscript", "noframes", "style", "script", "template"]);

// A document's markup, into `document`, which has an empty <html>, <head> and <body> (HTML 13.2.6.4.1-6): metadata before
// the body goes in the head, anything else opens the body, and a second <html>, <head> or <body> tag adds the attributes
// the element has not -- none, for a second <head>.
export function parseHtmlDocument(html, document) {
  const { documentElement, head, body } = document;
  let at = "before html";
  const beforeHead = () => at === "before html" || at === "before head";
  const merge = (element, attributes) => {
    for (const [name, value] of attributes) if (attributeValue(element, name) === null) setAttribute(element, name, value);
  };
  parseHtmlFragment(html, document, undefined, null, {
    append(node) {
      if (at === "body") { body.appendChild(node); return; }
      const space = node.nodeType === 3 ? /^[\t\n\f\r ]*/.exec(node.data)[0] : "";
      if (node.nodeType === 3 && space.length < node.data.length) {
        at = "body";
        // White space before the body's first text is the head's, or nothing's.
        if (space) node.data = node.data.slice(space.length);
        body.appendChild(node);
      } else if (node.nodeType === 3) {
        if (at === "in head") head.appendChild(node);
        else if (at === "after head") documentElement.insertBefore(node, body);
      } else if (node.nodeType === 8) {
        // One before <html> is the document's own child, and a document's one child here is its <html>.
        if (at === "before html") return;
        if (at === "before head") documentElement.insertBefore(node, head);
        else if (at === "in head") head.appendChild(node);
        else documentElement.insertBefore(node, body);
      } else if (HEAD_CONTENT.has(tagOf(node))) {
        if (beforeHead()) at = "in head";
        head.appendChild(node);
      } else {
        at = "body";
        body.appendChild(node);
      }
    },
    startTag(name, attributes, outermost) {
      if (name === "html") {
        merge(documentElement, attributes);
        if (at === "before html") at = "before head";
      } else if (name === "head") {
        if (beforeHead()) { merge(head, attributes); at = "in head"; }
      } else if (name === "body") {
        if (at === "body" || outermost) { merge(body, attributes); at = "body"; }
      } else return false;
      return true;
    },
    endTag(name, outermost) {
      if (name === "head" && outermost && at !== "body") at = "after head";
    },
  });
  return document;
}

const escapeText = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\u00a0/g, "&nbsp;");
const escapeAttribute = (text) => String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/\u00a0/g, "&nbsp;");

// An element's attributes as getAttributeNames and getAttribute answer -- the style a script changed through `style`, the
// runtime canvas's and image's own -- else the ones it was given.
function attributesOf(element) {
  if (typeof element.getAttributeNames === "function" && typeof element.getAttribute === "function") {
    return element.getAttributeNames().map((name) => ` ${name}="${escapeAttribute(attributeValue(element, name) ?? "")}"`).join("");
  }
  const pairs = element._attrs instanceof Map ? [...element._attrs] : [];
  const named = new Set(pairs.map(([name]) => name));
  // Set as properties rather than through setAttribute: what a script most often does with these two.
  if (!named.has("id") && element.id) pairs.unshift(["id", String(element.id)]);
  if (!named.has("class") && element.className && typeof element.className === "string") pairs.push(["class", element.className]);
  return pairs.map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`).join("");
}

// The markup of `node`'s children (the HTML fragment serialization algorithm, for the nodes the adapter makes): elements
// with their attributes, text escaped -- except inside the raw-text elements, whose text is written as it is -- and comments.
export function serializeChildren(node) {
  const children = Array.isArray(node.childNodes) ? node.childNodes : [];
  const raw = RAW_TEXT.has(tagOf(node));
  let out = "";
  for (const child of children) {
    if (!child) continue;
    if (child.nodeType === 3) out += raw ? String(child.textContent ?? "") : escapeText(child.textContent ?? "");
    else if (child.nodeType === 8) out += `<!--${child.data ?? child.textContent ?? ""}-->`;
    else if (child.nodeType === 1 && typeof child.tagName === "string") out += serializeNode(child);
  }
  return out;
}

// The markup of an element and what it holds: `outerHTML`.
export function serializeNode(element) {
  // An HTML element is written in lower case; a foreign one (SVG's `linearGradient`) as it is named.
  const tag = !element.namespaceURI || element.namespaceURI === "http://www.w3.org/1999/xhtml" ? element.tagName.toLowerCase() : element.tagName;
  let out = `<${tag}${attributesOf(element)}>`;
  // A <template>'s markup is its contents'.
  if (!VOID.has(tag)) out += `${serializeChildren(tag === "template" && element.content ? element.content : element)}</${tag}>`;
  return out;
}

