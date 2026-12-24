// XMLHttpRequest, WebSocket and FileReader as a page finds them in a browser: attributes on the prototype, constants on
// the instances, events that listeners and `on<type>` attributes both hear, and the order and the refusals of their
// standards. The attributes were fields of each object, so `"response" in XMLHttpRequest.prototype` was false and
// GameMaker's runner put a read-only `response` there: no request answered after it.
import assert from "node:assert/strict";

const later = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
const utf8 = (text) => new TextEncoder().encode(text).buffer;
const requests = [];
const sockets = [];
globalThis.migo = {
  getSystemInfoSync: () => ({ screenWidth: 100, screenHeight: 100, windowWidth: 100, windowHeight: 100, pixelRatio: 1, platform: "android", system: "Android 14", language: "en", version: "1" }),
  createCanvas: () => ({ width: 0, height: 0, style: {}, getContext: () => null, addEventListener() {}, removeEventListener() {} }),
  createImage: () => ({}),
  getFileSystemManager: () => ({
    readFileSync(path) {
      if (path === "html5game/Teams.txt") return utf8("Arizona\n").slice(0);
      throw Object.assign(new Error(`readFileSync:fail no such file or directory, open '${path}'`), { errMsg: "readFileSync:fail no such file or directory" });
    },
  }),
  onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
  request(options) { requests.push(options); return { abort() { options.aborted = true; } }; },
  connectSocket(options) {
    const on = {};
    const task = {
      options, on, sent: [], closed: null,
      onOpen: (f) => { on.open = f; }, onMessage: (f) => { on.message = f; }, onError: (f) => { on.error = f; }, onClose: (f) => { on.close = f; },
      send(message) { this.sent.push(message); }, close(end) { this.closed = end; },
    };
    sockets.push(task);
    return task;
  },
};
for (const name of ["XMLHttpRequest", "WebSocket", "FileReader", "Blob", "CloseEvent", "MessageEvent"]) { try { delete globalThis[name]; } catch { /* the adapter defines it */ } }
await import("../src/index.js");
const { XMLHttpRequest, WebSocket, FileReader, Blob } = globalThis;
const refused = (name) => (error) => error.name === name;
const listen = (target, types, log) => { for (const type of types) target.addEventListener(type, (event) => log.push(event.type)); };

// ---- what a page asks the prototypes ----------------------------------------------------------------------------------
{
  for (const [Interface, names] of [
    [XMLHttpRequest, ["readyState", "response", "responseText", "responseType", "responseURL", "responseXML", "status", "statusText", "timeout", "upload", "withCredentials", "onreadystatechange", "onload", "onloadend", "ontimeout", "DONE"]],
    [WebSocket, ["url", "readyState", "bufferedAmount", "extensions", "protocol", "binaryType", "onopen", "onmessage", "onerror", "onclose", "OPEN"]],
    [FileReader, ["readyState", "result", "error", "onload", "onloadend", "readAsBinaryString", "DONE"]],
  ]) for (const name of names) assert.ok(name in Interface.prototype, `${name} in ${Interface.name}.prototype`);
  assert.deepEqual(Object.keys(new XMLHttpRequest()).filter((name) => name[0] !== "_"), [], "no attribute is a field of the object");
  assert.ok("onload" in XMLHttpRequestEventTarget.prototype && new XMLHttpRequest().upload instanceof XMLHttpRequestUpload);

  // GameMaker's runner, as it is written (Celeste Classic's web export).
  (function (window) {
    if ("response" in XMLHttpRequest.prototype || "mozResponseArrayBuffer" in XMLHttpRequest.prototype) return;
    Object.defineProperty(XMLHttpRequest.prototype, "response", { get() { return this.responseBody; } });
  })(globalThis);
  const xhr = new XMLHttpRequest();
  xhr.open("GET", "https://example.com/data.bin");
  xhr.responseType = "arraybuffer";
  let bytes = null;
  xhr.onload = () => { bytes = new Uint8Array(xhr.response); };
  xhr.send();
  requests.pop().success({ data: new Uint8Array([1, 2, 3]).buffer, statusCode: 200, header: {} });
  await later();
  assert.deepEqual([...bytes], [1, 2, 3]);
}

// ---- XMLHttpRequest ---------------------------------------------------------------------------------------------------
{
  const xhr = new XMLHttpRequest();
  const log = [];
  xhr.addEventListener("load", () => log.push("listener"));
  xhr.onload = function (event) { log.push("attribute"); assert.equal(this, xhr); assert.ok(event instanceof ProgressEvent && event.isTrusted && event.loaded === 2 && event.target === xhr); };
  xhr.onreadystatechange = () => log.push(xhr.readyState);
  xhr.onloadend = () => log.push("loadend");
  assert.throws(() => xhr.send(), refused("InvalidStateError"));
  assert.throws(() => xhr.open("GET"), TypeError);
  assert.throws(() => xhr.open("GE T", "x"), refused("SyntaxError"));
  xhr.open("get", "https://example.com/a#part");
  xhr.open("GET", "https://example.com/a#part");
  xhr.responseType = "nonsense";
  assert.equal(xhr.responseType, "");
  assert.equal(xhr.response, "", "text before there is any");
  assert.equal(xhr.getResponseHeader("content-type"), null);
  xhr.send();
  requests.pop().success({ data: new Uint8Array([0xc3, 0xa9]).buffer, statusCode: 404, header: { "X-B": "2", "Content-Type": "text/plain", "X-A": "1" } });
  await later();
  assert.deepEqual(log, [1, 2, 3, 4, "listener", "attribute", "loadend"], "a second open() of an opened request is no new state; handlers run where they were set");
  assert.deepEqual([xhr.status, xhr.statusText, xhr.responseURL, xhr.response, xhr.responseText], [404, "Not Found", "https://example.com/a", "é", "é"]);
  assert.equal(xhr.getAllResponseHeaders(), "content-type: text/plain\r\nx-a: 1\r\nx-b: 2\r\n");
  assert.throws(() => { xhr.responseType = "json"; }, refused("InvalidStateError"));
  assert.throws(() => { "use strict"; xhr.status = 1; }, TypeError, "a browser's is read-only");
}
{
  // Each type's response is one object, and the text of one that is not text is refused.
  const get = async (type, text, header = {}) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", "https://example.com/x");
    xhr.responseType = type;
    assert.equal(xhr.response, type === "" || type === "text" ? "" : null);
    xhr.send();
    requests.pop().success({ data: typeof text === "string" ? utf8(text) : text, statusCode: 200, header });
    await later();
    return xhr;
  };
  const json = await get("json", '{"a":1}');
  assert.deepEqual(json.response, { a: 1 });
  assert.equal(json.response, json.response);
  assert.throws(() => json.responseText, refused("InvalidStateError"));
  assert.equal((await get("json", "{")).response, null);
  const blob = await get("blob", "abc", { "Content-Type": "image/png" });
  assert.deepEqual([blob.response instanceof Blob, blob.response.size, blob.response.type], [true, 3, "image/png"]);
  assert.equal((await get("text", new Uint8Array([0xff, 0xfe, 0x41, 0]).buffer)).response, "A", "the byte order mark says UTF-16");
}
{
  // abort(): in flight it is an abort and an unsent object after; a load handler that throws is reported and stops nothing.
  const xhr = new XMLHttpRequest();
  const log = [];
  xhr.open("POST", "https://example.com/up");
  xhr.onreadystatechange = () => log.push(xhr.readyState);
  listen(xhr, ["loadstart", "abort", "error", "load", "loadend"], log);
  listen(xhr.upload, ["loadstart", "abort", "loadend"], log);
  xhr.upload.onloadstart = (event) => assert.equal(event.total, 3, "in bytes");
  xhr.send("né");
  const request = requests.pop();
  assert.equal(request.data, "né");
  assert.equal(request.header["Content-Type"], "text/plain;charset=UTF-8");
  xhr.abort();
  assert.ok(request.aborted);
  assert.deepEqual(log, ["loadstart", "loadstart", 4, "abort", "loadend", "abort", "loadend"]);
  assert.equal(xhr.readyState, 0);
  request.success({ data: utf8("late"), statusCode: 200, header: {} });
  await later();
  assert.equal(log.length, 7, "an answer after the abort is nobody's");

  // A handler that opens the object again hears the end of the first request all the same, as in Chromium.
  const again = new XMLHttpRequest();
  const seen = [];
  again.onload = () => { seen.push("load"); again.open("GET", "https://example.com/2"); };
  again.onloadend = () => seen.push("loadend");
  again.open("GET", "https://example.com/1");
  again.send();
  requests.pop().success({ data: utf8("1"), statusCode: 200, header: {} });
  await later();
  assert.deepEqual([seen, again.readyState], [["load", "loadend"], 1]);

  // One that is over, then aborted, is as it was before it was sent.
  const over = new XMLHttpRequest();
  over.open("GET", "https://example.com/1");
  over.send();
  requests.pop().success({ data: utf8("1"), statusCode: 200, header: {} });
  await later();
  over.abort();
  over.withCredentials = true;
  assert.deepEqual([over.readyState, over.withCredentials], [0, true]);
}

{
  // A synchronous request: the package, a data: and a blob: URL answer before send() returns -- GameMaker's file_text_open
  // reads the game's files so -- and the network, which cannot be waited for, is the NetworkError of one that failed.
  let loaded;
  const read = (url, type = "") => {
    const xhr = new XMLHttpRequest();
    const log = [];
    xhr.addEventListener("load", (event) => { loaded = [event.loaded, event.total]; });
    listen(xhr, ["readystatechange", "loadstart", "progress", "load", "loadend"], log);
    xhr.open("GET", url, false);
    xhr.responseType = type;
    xhr.send(null);
    return [xhr.readyState, xhr.status, xhr.response, log.join(" ")];
  };
  assert.deepEqual(read("html5game/Teams.txt"), [4, 200, "Arizona\n", "readystatechange readystatechange load loadend"]);
  assert.deepEqual(loaded, [8, 8]);
  assert.deepEqual(read("html5game/None.txt").slice(0, 3), [4, 404, ""]);
  assert.equal(read("data:text/plain,a%20b")[2], "a b");
  assert.equal(read(URL.createObjectURL(new Blob(["xyz"])), "arraybuffer")[2].byteLength, 3);
  assert.throws(() => read("https://example.com/a"), refused("NetworkError"));
  assert.equal(requests.length, 0, "and nothing is asked of the network");
}

// ---- WebSocket --------------------------------------------------------------------------------------------------------
{
  for (const [url, protocols] of [["ftp://x/"], ["ws://x/#f"], ["ws://"], ["ws://x/", "a b"], ["ws://x/", ["a", "a"]]]) assert.throws(() => new WebSocket(url, protocols), refused("SyntaxError"), String(url));
  const socket = new WebSocket("https://example.com", ["one", "two"]);
  const task = sockets.pop();
  assert.deepEqual([task.options.url, task.options.protocols, socket.url, socket.protocol, socket.binaryType], ["wss://example.com/", ["one", "two"], "wss://example.com/", "", "blob"]);
  assert.equal(socket.readyState, socket.CONNECTING);
  assert.throws(() => socket.send("x"), refused("InvalidStateError"));
  const log = [];
  socket.onopen = () => log.push("open " + socket.protocol);
  task.on.open({ header: { "Sec-WebSocket-Protocol": "two" } });
  assert.deepEqual([log, socket.readyState === socket.OPEN, "OPEN" in WebSocket], [["open two"], true, true]);

  let event = null;
  socket.onmessage = (e) => { event = e; };
  task.on.message({ data: "hi" });
  assert.deepEqual([event.data, event.origin, event.target === socket, event.type], ["hi", "wss://example.com", true, "message"]);
  task.on.message({ data: new Uint8Array([1, 2]).buffer });
  assert.ok(event.data instanceof Blob && event.data.size === 2);
  socket.binaryType = "arraybuffer";
  task.on.message({ data: new Uint8Array([1, 2]).buffer });
  assert.ok(event.data instanceof ArrayBuffer);

  // The bytes are the ones at the call: a game writes its next message into the same buffer.
  const buffer = new Uint8Array([9, 1, 2, 3]);
  socket.send(buffer.subarray(1));
  buffer.fill(0);
  assert.deepEqual([[...new Uint8Array(task.sent[0].data)], socket.bufferedAmount], [[1, 2, 3], 3]);
  task.sent[0].success();
  assert.equal(socket.bufferedAmount, 0);
  socket.send(42);
  assert.equal(task.sent[1].data, "42");
  task.sent[1].success();

  assert.throws(() => socket.close(1001), refused("InvalidAccessError"));
  assert.throws(() => socket.close(1000, "x".repeat(124)), refused("SyntaxError"));
  let end = null;
  socket.addEventListener("close", (e) => { end = e; });
  socket.close();
  assert.deepEqual([task.closed.code, socket.readyState], [1000, socket.CLOSING]);
  socket.send("four");
  assert.deepEqual([task.sent.length, socket.bufferedAmount], [2, 4], "dropped, and counted");
  task.on.close({ code: 1000, reason: "" });
  assert.deepEqual([end instanceof CloseEvent, end.code, end.wasClean, socket.readyState], [true, 1005, true, socket.CLOSED]);
}
{
  // A connection that fails: one error, then the close; the same for one the page gives up before it opened.
  const ends = async (go) => {
    const socket = new WebSocket("ws://example.com/");
    const log = [];
    socket.onerror = (e) => log.push(e.type + socket.readyState);
    socket.onclose = (e) => log.push(e.code, e.wasClean);
    const { error } = console;
    console.error = () => {};
    go(sockets.pop(), socket);
    await later();
    console.error = error;
    return log;
  };
  const failure = ["error3", 1006, false];
  assert.deepEqual(await ends((task) => { task.on.error({ errMsg: "refused" }); task.on.close({ code: 1006, reason: "" }); }), failure);
  assert.deepEqual(await ends((task, socket) => socket.close()), failure);
}

// ---- FileReader -------------------------------------------------------------------------------------------------------
{
  const read = (method, blob, ...rest) => new Promise((resolve) => {
    const reader = new FileReader();
    const log = [];
    listen(reader, ["loadstart", "progress", "load", "error", "loadend"], log);
    reader.onloadend = (event) => { assert.ok(event instanceof ProgressEvent); setTimeout(() => resolve([reader.result, log]), 0); };
    reader[method](blob, ...rest);
    assert.equal(reader.readyState, reader.LOADING);
    assert.throws(() => reader.readAsText(blob), refused("InvalidStateError"));
  });
  const blob = new Blob([new Uint8Array([0xe9, 0x41])], { type: "text/plain;charset=latin1" });
  assert.deepEqual(await read("readAsBinaryString", blob), ["\xe9A", ["loadstart", "progress", "load", "loadend"]]);
  assert.equal((await read("readAsText", blob))[0], "éA", "the charset of the blob's type");
  assert.equal((await read("readAsText", new Blob([new Uint8Array([0xe9])]), "windows-1252"))[0], "é");
  assert.equal((await read("readAsDataURL", blob))[0], "data:text/plain;charset=latin1;base64,6UE=");
  assert.equal((await read("readAsArrayBuffer", blob))[0].byteLength, 2);
  assert.throws(() => new FileReader().readAsText("text"), TypeError);
  const reader = new FileReader();
  const log = [];
  listen(reader, ["loadstart", "load", "abort", "loadend"], log);
  reader.readAsText(blob);
  reader.abort();
  await later();
  assert.deepEqual([log, reader.readyState, reader.result], [["abort", "loadend"], 2, null]);
}

console.log("request-interfaces tests: all passed");
