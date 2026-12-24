// WebSocket (the WebSockets standard), over migo.connectSocket. What a page can tell from a browser's:
//
//   - The constants are on the interface and on every socket (`socket.readyState === socket.OPEN`), the attributes are
//     accessors on the prototype, and the events are a MessageEvent, a CloseEvent and Events that listeners and `on<type>`
//     attributes both hear; what a handler throws is reported, where it used to be swallowed.
//   - `send` throws only while the socket is connecting. Once it is closing or closed the message is dropped, and counted
//     in `bufferedAmount`: a game that sends its position every frame goes on when the server has gone. The bytes sent
//     are the ones the buffer holds at the call, whatever the page writes into it next.
//   - A connection that fails is one `error`, then a `close` with 1006 -- also the one a page closes before it opened, for
//     which the runtime has no event.
//   - `binaryType` is "blob" until the page asks for "arraybuffer"; `protocol` is what the server chose.
//
// The runtime's close carries a code, so a `close()` without one is sent as 1000; the page's own close event says 1005,
// "no status", as a browser's does.

import EventTarget from "./event-target.js";
import DOMException from "./dom-exception.js";
import { CloseEvent, Event } from "./events.js";
import { markTrusted } from "./event-state.js";
import { MessageEvent } from "./message-channel.js";
import { Blob } from "./blob.js";
import { TextEncoder } from "./text-codec.js";
import { documentBaseURI } from "./origin.js";
import { defineConstants } from "./constants.js";
import { defineHandlerAttributes } from "./handler-attributes.js";

const CONNECTING = 0, OPEN = 1, CLOSING = 2, CLOSED = 3;
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

const exception = (message, name) => new (globalThis.DOMException || DOMException)(message, name);
const encoder = new TextEncoder();

function parse(url) {
  const refuse = (why) => { throw exception(`Failed to construct 'WebSocket': The URL '${url}' ${why}`, "SyntaxError"); };
  let parsed;
  try { parsed = new URL(url, documentBaseURI()); } catch (_) { refuse("is invalid."); }
  if (parsed.protocol === "http:") parsed.protocol = "ws:";
  else if (parsed.protocol === "https:") parsed.protocol = "wss:";
  if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") refuse(`has the scheme '${parsed.protocol.slice(0, -1)}', which is none of 'http', 'https', 'ws' and 'wss'.`);
  if (parsed.hash || parsed.href.endsWith("#")) refuse("contains a fragment identifier, which is not allowed in WebSocket URLs.");
  return parsed;
}

function subprotocols(protocols) {
  const list = protocols === undefined ? [] : protocols !== null && typeof protocols === "object" && typeof protocols[Symbol.iterator] === "function" ? Array.from(protocols, String) : [String(protocols)];
  const seen = new Set();
  for (const protocol of list) {
    if (!TOKEN.test(protocol)) throw exception(`Failed to construct 'WebSocket': The subprotocol '${protocol}' is invalid.`, "SyntaxError");
    if (seen.has(protocol.toLowerCase())) throw exception(`Failed to construct 'WebSocket': The subprotocol '${protocol}' is duplicated.`, "SyntaxError");
    seen.add(protocol.toLowerCase());
  }
  return list;
}

// One of the headers the server answered the handshake with, whatever case it wrote the name in.
function headerOf(answer, name) {
  const headers = (answer && answer.header) || {};
  for (const key of Object.keys(headers)) if (key.toLowerCase() === name) return String(headers[key] ?? "");
  return "";
}

export default class WebSocket extends EventTarget {
  #url;
  #origin;
  #task;
  #readyState = CONNECTING;
  #binaryType = "blob";
  #protocol = "";
  #extensions = "";
  #bufferedAmount = 0;
  #failed = false;
  #closedWithoutCode = false;

  constructor(url, protocols) {
    if (arguments.length === 0) throw new TypeError("Failed to construct 'WebSocket': 1 argument required, but only 0 present.");
    super();
    const parsed = parse(String(url));
    const list = subprotocols(protocols);
    if (typeof migo.connectSocket !== "function") {
      throw new Error("[migo-web-adapter] migo.connectSocket is not available");
    }
    this.#url = parsed.href;
    this.#origin = `${parsed.protocol}//${parsed.host}`;
    const task = this.#task = migo.connectSocket({ url: parsed.href, protocols: list });
    task.onOpen((answer) => {
      if (this.#readyState !== CONNECTING) return;
      this.#readyState = OPEN;
      this.#protocol = headerOf(answer, "sec-websocket-protocol");
      this.#extensions = headerOf(answer, "sec-websocket-extensions");
      this.#fire(new Event("open"));
    });
    task.onMessage(({ data }) => {
      if (this.#readyState !== OPEN) return;
      if (typeof data !== "string" && this.#binaryType === "blob") data = new Blob([data]);
      this.#fire(new MessageEvent("message", { data, origin: this.#origin }));
    });
    task.onError((error) => {
      if (this.#readyState === CLOSED || this.#failed) return;
      this.#failed = true;
      console.error(`WebSocket connection to '${this.#url}' failed: ${(error && error.errMsg) || "unknown error"}`);
      // The close is next. Should the runtime have none to give, the page hears of the end all the same.
      setTimeout(() => this.#end(1006, ""), 1000);
    });
    task.onClose((end) => this.#end(end && end.code !== undefined ? end.code : 1005, (end && end.reason) || ""));
  }

  get url() { return this.#url; }
  get readyState() { return this.#readyState; }
  get protocol() { return this.#protocol; }
  get extensions() { return this.#extensions; }
  get bufferedAmount() { return this.#bufferedAmount; }
  get binaryType() { return this.#binaryType; }
  set binaryType(value) { if (value === "blob" || value === "arraybuffer") this.#binaryType = value; }

  send(data) {
    if (arguments.length === 0) throw new TypeError("Failed to execute 'send' on 'WebSocket': 1 argument required, but only 0 present.");
    if (this.#readyState === CONNECTING) throw exception("Failed to execute 'send' on 'WebSocket': Still in CONNECTING state.", "InvalidStateError");
    let size;
    if (data instanceof Blob) data = data._bytes.slice().buffer;
    else if (data instanceof ArrayBuffer) data = data.slice(0);
    else if (ArrayBuffer.isView(data)) data = new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice().buffer;
    else {
      data = String(data);
      size = encoder.encode(data).length;
    }
    if (size === undefined) size = data.byteLength;
    this.#bufferedAmount += size;
    if (this.#readyState !== OPEN) return;
    this.#task.send({ data, success: () => { this.#bufferedAmount -= size; } });
  }

  close(code, reason) {
    if (code !== undefined) {
      // [Clamp] unsigned short
      code = Math.min(Math.max(Math.round(Number(code)) || 0, 0), 65535);
      if (code !== 1000 && !(code >= 3000 && code <= 4999)) {
        throw exception(`Failed to execute 'close' on 'WebSocket': The close code must be either 1000, or between 3000 and 4999. ${code} is neither.`, "InvalidAccessError");
      }
    }
    reason = reason === undefined ? "" : String(reason);
    if (encoder.encode(reason).length > 123) throw exception("Failed to execute 'close' on 'WebSocket': The close reason must not be greater than 123 UTF-8 bytes.", "SyntaxError");
    if (this.#readyState === CLOSING || this.#readyState === CLOSED) return;
    const connecting = this.#readyState === CONNECTING;
    this.#readyState = CLOSING;
    this.#closedWithoutCode = !connecting && code === undefined;
    this.#task.close({ code: code === undefined ? 1000 : code, reason });
    if (connecting) {
      this.#failed = true;
      setTimeout(() => this.#end(1006, ""), 0);
    }
  }

  // The connection is gone, however it went: the page is told once.
  #end(code, reason) {
    if (this.#readyState === CLOSED) return;
    this.#readyState = CLOSED;
    if (this.#failed) this.#fire(new Event("error"));
    if (this.#closedWithoutCode && code === 1000) code = 1005;
    this.#fire(new CloseEvent("close", { code, reason, wasClean: code !== 1006 }));
  }

  #fire(event) {
    this.dispatchEvent(markTrusted(event));
  }
}
defineHandlerAttributes(WebSocket.prototype, ["open", "message", "error", "close"]);
defineConstants(WebSocket, { CONNECTING, OPEN, CLOSING, CLOSED });
