// document.write, writeln, open and close (HTML 8.4.3, "document.write()"): markup a script writes while the page loads
// goes into the page where the parser is -- right after the script that is running -- and what it makes is the page's:
// `document.write('<img id=tileset src="data:...">')` is how js13k's Feast Night puts its texture atlas in the page, and
// the script reads it back as `tileset`. A `<script>` in the written markup runs, as the parser's does.
//
// A page whose script is not running (the page has loaded, or a timer wrote) has no place the parser is at: a browser
// then opens the document anew, which clears it. This adapter has no document to open anew -- the page's canvases are in
// it -- so the markup goes at the end of the body, and `open()` leaves the document as it is.
import { parseHtmlFragment } from "./html-fragment.js";
import { runInlineScript } from "./element.js";

const scriptsIn = (root) => (root.tagName === "SCRIPT" ? [root] : []).concat(
  typeof root.querySelectorAll === "function" ? Array.from(root.querySelectorAll("script")) : [],
);

export function writeToDocument(document, markup) {
  const nodes = parseHtmlFragment(markup, document);
  const scripts = [];
  for (const node of nodes) {
    if (node.nodeType !== 1) continue;
    for (const script of scriptsIn(node)) {
      // The fragment parser leaves a script as innerHTML's are left, not run; the parser's own are.
      script._migoLoaded = false;
      scripts.push(script);
    }
  }
  const current = document.currentScript;
  const parent = current && current.parentNode ? current.parentNode : document.body || document.documentElement;
  let before = null;
  if (current && current.parentNode) {
    const siblings = current.parentNode.childNodes;
    before = siblings[siblings.indexOf(current) + 1] || null;
  }
  for (const node of nodes) {
    if (before) parent.insertBefore(node, before);
    else parent.appendChild(node);
  }
  // A script with a file has been started by its insertion; one with its code in the page runs now.
  for (const script of scripts) if (!script.src) runInlineScript(script);
}

export const documentWriteMembers = {
  write(...text) { writeToDocument(this, text.map(String).join("")); },
  writeln(...text) { writeToDocument(this, text.map(String).join("") + "\n"); },
  open() { return this; },
  close() {},
};
