// `innerText` (CSSOM View): the text an element renders, and the way to set it. Run with `node tests/inner-text.test.mjs`.
//
// Contract:
//  - Setting it replaces the children with its text, each line break (\n, \r\n, \r) a <br> between Text nodes: a score
//    shown as `el.innerText = score` shows. (It was a plain property nothing read: crocidb's Spacebar Clicker read
//    `el.innerText.length` and stopped on undefined; every HUD written this way stayed blank.)
//    null is the empty string; any other value is its string.
//  - Reading it, for an element in the document, is the text a browser renders: runs of white space are one space and
//    are dropped at the ends of a line, <br> is a line break, a block starts and ends a line (a <p> leaves a blank line
//    around it), table cells are tab-separated, what `display: none` hides, and <script> and <style>, are left out;
//    `white-space: pre` keeps its text as it is.
//  - Reading it for an element that is not being rendered -- not in the document -- is its textContent.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  onError: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ getContext: () => ({}) }),
};

await import("../src/index.js");

const shown = (markup) => {
  const host = document.createElement("div");
  host.innerHTML = markup;
  document.body.appendChild(host);
  const text = host.innerText;
  document.body.removeChild(host);
  return text;
};

// The setter.
{
  const div = document.createElement("div");
  div.innerText = "score: 42";
  assert.equal(div.textContent, "score: 42");
  assert.equal(div.childNodes.length, 1);

  div.innerText = "a\nb\r\nc\rd";
  assert.equal(div.innerHTML, "a<br>b<br>c<br>d", "each line break is a <br>");
  assert.equal(div.childNodes.length, 7);
  assert.equal(div.textContent, "abcd");

  div.innerText = "<b>not markup</b>";
  assert.equal(div.children.length, 0, "text is not parsed");
  assert.equal(div.textContent, "<b>not markup</b>");

  div.innerText = null;
  assert.equal(div.childNodes.length, 0, "null is the empty string");
  div.innerText = 7;
  assert.equal(div.textContent, "7");
  div.innerText = undefined;
  assert.equal(div.textContent, "undefined", "undefined is the string");
  div.innerText = "";
  assert.equal(div.childNodes.length, 0);
}

// The getter, for an element that is not being rendered: the text content.
{
  const div = document.createElement("div");
  div.innerHTML = "a <b>b</b>\n  c<script>1</script>";
  assert.equal(div.innerText, div.textContent);
}

// The getter, rendered.
assert.equal(shown("Hello <b>big</b>   world"), "Hello big world", "runs of white space are one space");
assert.equal(shown("  \n  padded  \n  "), "padded", "and are dropped at the ends");
assert.equal(shown("a<br>b<br><br>c"), "a\nb\n\nc", "<br> is a line break");
assert.equal(shown("<div>a</div><div>b</div>"), "a\nb", "a block is a line");
assert.equal(shown("<div><div>a</div><div>b</div></div>"), "a\nb", "nested blocks do not double the break");
assert.equal(shown("x<div>y</div>z"), "x\ny\nz", "a block between inline text breaks the line");
assert.equal(shown("<p>one</p><p>two</p>"), "one\n\ntwo", "a paragraph leaves a blank line");
assert.equal(shown("<ul><li>a</li><li>b</li></ul>"), "a\nb");
assert.equal(shown("<h1>Title</h1>text"), "Title\ntext");
assert.equal(shown("<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>"), "a\tb\nc\td");
assert.equal(shown("a<span style=\"display:none\">hidden</span>b"), "ab", "display: none is not rendered");
assert.equal(shown("a<script>var x = 1;</script><style>b {}</style>b"), "ab", "script and style are not rendered");
assert.equal(shown("<span>0</span>"), "0");
assert.equal(shown("<pre>  a\n  b</pre>"), "  a\n  b", "white-space: pre keeps its text");
assert.equal(shown("<div style=\"white-space: pre\">a   b</div>"), "a   b");
assert.equal(shown("a &amp; b &lt; c"), "a & b < c");

// An element's own text, not its parent's.
{
  const host = document.createElement("div");
  host.innerHTML = "<div id='one'>first <i>one</i></div><div id='two'>second</div>";
  document.body.appendChild(host);
  assert.equal(host.querySelector("#one").innerText, "first one");
  assert.equal(host.querySelector("#two").innerText, "second");
  assert.equal(host.innerText, "first one\nsecond");
  host.querySelector("#two").innerText = "2nd\nline";
  assert.equal(host.innerText, "first one\n2nd\nline");
  document.body.removeChild(host);
}

console.log("inner text test passed");
