// document.write / writeln / open / close (src/document-write.js): markup a script writes goes in right after the running
// script; with none running it goes at the end of the body; a written <script> runs.
import assert from "node:assert/strict";

const reported = [];
globalThis.reportError = (error) => reported.push(error);
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ width: 390, height: 844, getContext() { return {}; } }),
};
await import("../src/index.js");
const { setMember } = await import("../src/interface-members.js");

const names = (parent) => Array.from(parent.childNodes).map((n) => (n.nodeType === 1 ? n.tagName.toLowerCase() + (n.id ? "#" + n.id : "") : "text"));

assert.equal(typeof document.write, "function");
assert.equal(typeof document.writeln, "function");
assert.equal(document.open(), document);
assert.equal(document.close(), undefined);

// While a script runs: right after it, before what follows it.
{
  const holder = document.createElement("div");
  document.body.appendChild(holder);
  const before = document.createElement("i");
  const script = document.createElement("script");
  const after = document.createElement("b");
  holder.appendChild(before);
  holder.appendChild(script);
  holder.appendChild(after);
  setMember(document, "currentScript", script);
  document.write('<img id="tileset" src="data:image/png;base64,AAAA"><p id="p">hello</p>');
  setMember(document, "currentScript", null);
  assert.deepEqual(names(holder), ["i", "script", "img#tileset", "p#p", "b"]);
  // The written image is the page's: found by id, and (named access) as a bare identifier.
  assert.equal(document.getElementById("tileset").tagName, "IMG");
  assert.equal(globalThis.tileset, document.getElementById("tileset"));
  holder.remove();
}

// With no script running: at the end of the body. Several arguments are one string; writeln ends its line.
{
  const count = document.body.childNodes.length;
  document.write('<span id="a">1</span>', '<span id="b">2</span>');
  document.writeln('<span id="c">3</span>');
  const added = Array.from(document.body.childNodes).slice(count);
  assert.deepEqual(added.map((n) => (n.nodeType === 1 ? n.id : JSON.stringify(n.textContent))), ["a", "b", "c", '"\\n"']);
  for (const id of ["a", "b", "c"]) document.getElementById(id).remove();
}

// Text and elements mixed, as the parser has them.
{
  const holder = document.createElement("div");
  document.body.appendChild(holder);
  const script = document.createElement("script");
  holder.appendChild(script);
  setMember(document, "currentScript", script);
  document.write("before <em>mid</em> after");
  setMember(document, "currentScript", null);
  assert.deepEqual(names(holder), ["script", "text", "em", "text"]);
  assert.equal(holder.textContent, "before mid after");
  holder.remove();
}

// A written <script> with its code in the page runs, as the script that is running: `document.currentScript` is it.
{
  globalThis.__written = [];
  const holder = document.createElement("div");
  document.body.appendChild(holder);
  const script = document.createElement("script");
  holder.appendChild(script);
  setMember(document, "currentScript", script);
  document.write('<script id="w">globalThis.__written.push(document.currentScript.id)</script>');
  setMember(document, "currentScript", null);
  assert.deepEqual(globalThis.__written, ["w"]);
  assert.equal(document.currentScript, null, "currentScript is as it was after the written script");
  // What a written script throws is reported and the page goes on.
  reported.length = 0;
  setMember(document, "currentScript", script);
  document.write("<script>throw new Error('written script threw')</script><p id=after>still here</p>");
  setMember(document, "currentScript", null);
  assert.equal(reported.length, 1);
  assert.equal(reported[0].message, "written script threw");
  assert.ok(document.getElementById("after"));
  holder.remove();
}

console.log("document write ok");
