// The network as a page sees it, piece by piece: XMLHttpRequest's events, a fetch read while it comes, and EventSource,
// against Chromium's answers to the same script (fixtures/network-probe.js) from the same server. `migo.request` is
// Node's http client here, with the runtime's shape: headers, chunks, then `success`.

import assert from "node:assert/strict";
import http from "node:http";
import { createGunzip } from "node:zlib";
import { readFileSync } from "node:fs";
import { serve } from "./fixtures/network-server.mjs";

const asked = [];
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ width: 0, height: 0, getContext: () => ({}), toDataURL: () => "data:," }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
  getFileSystemManager: () => ({ readFile: ({ fail }) => fail({ errMsg: "readFile:fail" }) }),
  request(options) {
    asked.push(options);
    let onHead = () => {}, onChunk = () => {}, over = false;
    const fail = (error) => { if (!over) { over = true; options.fail({ errMsg: `request:fail ${error.message}` }); } };
    const request = http.request(options.url, { method: options.method, headers: options.header, agent: false }, (response) => {
      const answer = { statusCode: response.statusCode, header: response.headers };
      onHead(answer);
      // Unpacked, as the runtime does it, with the headers of what the server sent.
      const body = response.headers["content-encoding"] === "gzip" ? response.pipe(createGunzip()) : response;
      body.on("data", (chunk) => { if (!over) onChunk({ data: new Uint8Array(chunk).buffer }); });
      body.on("end", () => { if (!over) { over = true; options.success(answer); } });
      response.on("error", fail);
    });
    request.on("error", fail);
    request.end(options.data === undefined ? undefined : typeof options.data === "string" ? options.data : new Uint8Array(options.data));
    return {
      onHeadersReceived(listener) { onHead = listener; },
      onChunkReceived(listener) { onChunk = listener; },
      abort() { over = true; request.destroy(); },
    };
  },
};

const { EventSource: NodeEventSource } = globalThis;
await import("../src/index.js");
const { fetch } = await import("../src/fetch.js");
const { AbortController } = await import("../src/abort.js");
const { default: EventSource } = await import("../src/event-source.js");
const { loadResource } = await import("../src/resource.js");
await import("./fixtures/network-probe.js");

let failed = 0;
const test = async (name, fn) => { try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n  " + (e && e.stack || e)); } };

const server = await serve(0);
const base = `http://127.0.0.1:${server.address().port}`;
const quiet = console.error;
console.error = (...what) => { if (!String(what[0]).startsWith("EventSource's response")) quiet(...what); };
const mine = JSON.parse(JSON.stringify(await networkProbe(base, { XMLHttpRequest: globalThis.XMLHttpRequest, fetch, EventSource, AbortController })));
const chromium = JSON.parse(readFileSync(new URL("./fixtures/network-chromium.json", import.meta.url), "utf8"));

// Where Chromium keeps the first of the bytes back, for a time of its own (a body without a length, and text too short to
// have a byte order mark ruled out), the adapter tells them when they are here, as the standard has it.
const progressed = (text, bytes) => [`readystatechange 3 -/-/- ${JSON.stringify(text)}`, `progress 3 ${bytes}/0/false ${JSON.stringify(text)}`];
const whole = (text, bytes, ...pieces) => ['readystatechange 1 -/-/- ""', 'loadstart 1 0/0/false ""', 'readystatechange 2 -/-/- ""', ...pieces.flat(),
  ...["readystatechange 4 -/-/-", `load 4 ${bytes}/0/false`, `loadend 4 ${bytes}/0/false`].map((event) => `${event} ${JSON.stringify(text)}`)];
chromium["xhr, in pieces, no length"] = whole("abcdefghi", 9, progressed("abc", 3), progressed("abcdef", 6), progressed("abcdefghi", 9));
chromium["xhr, a character cut in two"] = whole("a€b", 5, progressed("a", 2), progressed("a€b", 5));
chromium["xhr, a body sent"].splice(7, 2, ...progressed("10", 2));

for (const name of new Set([...Object.keys(chromium), ...Object.keys(mine)])) {
  await test(name, () => assert.deepEqual(mine[name], chromium[name]));
}

await test("a request has no time limit of the runtime's, and is asked for in chunks", () => {
  assert.ok(asked.length > 20);
  for (const options of asked) assert.ok(options.enableChunked === true && options.timeout > 24 * 3600 * 1000, JSON.stringify(options));
});

await test("whoever asks for a body whole has its pieces joined, and nothing is kept for one who takes them", async () => {
  const whole = await loadResource({ url: `${base}/pieces` }).promise;
  assert.equal(new TextDecoder().decode(whole.body), "abcdefghi");
  const pieces = [];
  const taken = await loadResource({ url: `${base}/pieces`, onChunk: (chunk) => pieces.push(chunk.byteLength) }).promise;
  assert.deepEqual([pieces, taken.body, taken.status], [[3, 3, 3], null, 200]);
});

await test("a body first asked for as a stream half way, and after the end", async () => {
  const text = async (response) => { let out = ""; for (const reader = response.body.getReader(); ;) { const { value, done } = await reader.read(); if (done) return out; out += `${new TextDecoder().decode(value)}|`; } };
  const half = await fetch(`${base}/pieces`);
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(await text(half), "abc|def|ghi|");
  const over = await fetch(`${base}/pieces`);
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(await text(over), "abc|def|ghi|");
  const lost = await fetch(`${base}/drop`);
  await new Promise((resolve) => setTimeout(resolve, 300));
  await assert.rejects(text(lost), { name: "TypeError", message: "network error" });
});

await test("a request that is aborted or timed out closes its connection", async () => {
  const send = (prepare) => { const request = new XMLHttpRequest(); request.open("GET", `${base}/pieces`); prepare(request); request.send(); return request; };
  const starts = {
    aborted: () => { const request = send(() => {}); setTimeout(() => request.abort(), 60); },
    "timed out": () => send((request) => { request.timeout = 60; }),
    "a fetch whose stream is cancelled": async () => { const reader = (await fetch(`${base}/pieces`)).body.getReader(); await reader.read(); await reader.cancel(); },
  };
  for (const [how, start] of Object.entries(starts)) {
    const closed = new Promise((resolve) => server.once("connection", (socket) => socket.once("close", resolve)));
    const began = Date.now();
    start();
    await closed;
    assert.ok(Date.now() - began < 400, `${how}: closed after ${Date.now() - began} ms`); // the response takes 450
  }
});

server.closeAllConnections();
server.close();
console.log(failed ? `${failed} failed` : "network: all passed");
process.exit(failed ? 1 : 0);
