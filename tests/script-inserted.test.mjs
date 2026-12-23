// Inline scripts a page inserts. Run with `node tests/script-inserted.test.mjs`.
//
// Contract (HTML 4.12.1.1, "prepare the script element"): a classic script whose code is inline runs when it becomes
// connected, during the insertion, with `document.currentScript` the element. That covers the inserted script and the
// scripts inside an inserted node, in tree order. An empty connected script runs once it gets its code. A script runs
// once. A script that is not connected waits; a data block, or one innerHTML made, never runs.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  onError: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ getContext: () => ({}) }),
};

// The runtime's reportError, as the adapter takes it when it loads.
const reported = [];
globalThis.reportError = (e) => reported.push(String(e && e.message));

await import("../src/index.js");

const script = (code, type) => {
  const s = document.createElement("script");
  if (type) s.type = type;
  if (code !== undefined) s.text = code;
  return s;
};

// Inserted with its code: run during the insertion, as the current script.
{
  globalThis.log = [];
  const s = script("log.push(['ran', document.currentScript && document.currentScript.id]);");
  s.id = "first";
  document.body.appendChild(s);
  log.push("after");
  assert.deepEqual(log, [["ran", "first"], "after"], "an inserted inline script runs during appendChild");
  assert.equal(document.currentScript, null, "and the current script is reset after it");
  document.body.removeChild(s);
  document.body.appendChild(s);
  assert.equal(log.length, 2, "a script runs once: moving it does not run it again");
}

// Empty when inserted: run when it gets its code, once.
{
  globalThis.log = [];
  const s = script();
  document.head.appendChild(s);
  assert.deepEqual(log, [], "an empty script has nothing to run");
  s.text = "log.push('text');";
  assert.deepEqual(log, ["text"], "setting the text of a connected empty script runs it");
  s.text = "log.push('again');";
  assert.deepEqual(log, ["text"], "and a second text does not");
  const t = script();
  document.head.appendChild(t);
  t.appendChild(document.createTextNode("log.push('child');"));
  assert.deepEqual(log, ["text", "child"], "a text node inserted into a connected empty script runs it");
}

// Scripts inside an inserted node: run in tree order. Not connected: wait for the insertion.
{
  globalThis.log = [];
  const outer = document.createElement("div");
  const inner = document.createElement("div");
  outer.appendChild(script("log.push(1);"));
  inner.appendChild(script("log.push(2);"));
  outer.appendChild(inner);
  outer.appendChild(script("log.push(3);"));
  assert.deepEqual(log, [], "scripts in a detached tree do not run");
  document.body.appendChild(outer);
  assert.deepEqual(log, [1, 2, 3], "they run in tree order when the tree is inserted");
  const fragment = document.createDocumentFragment();
  fragment.appendChild(script("log.push(4);"));
  fragment.appendChild(script("log.push(5);"));
  document.body.insertBefore(fragment, outer);
  assert.deepEqual(log, [1, 2, 3, 4, 5], "a fragment's scripts run as each is inserted");
}

// What never runs here: a data block, a module's inline code, a script innerHTML made.
{
  globalThis.log = [];
  document.body.appendChild(script("log.push('data');", "application/json"));
  document.body.appendChild(script("log.push('shader');", "x-shader/x-vertex"));
  const holder = document.createElement("div");
  document.body.appendChild(holder);
  holder.innerHTML = "<script>log.push('inner');</scr" + "ipt>";
  const made = holder.firstChild;
  document.body.appendChild(made);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(log, [], "data blocks and innerHTML's scripts are not run");
}

// What it throws is reported, and the insertion goes on.
{
  globalThis.log = [];
  const div = document.createElement("div");
  div.appendChild(script("throw new Error('boom');"));
  div.appendChild(script("log.push('next');"));
  document.body.appendChild(div);
  assert.deepEqual(log, ["next"], "the script after a throwing one still runs");
  assert.deepEqual(reported, ["boom"], "the error is reported");
}

console.log("script-inserted: ok");
