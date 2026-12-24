// EventSource (HTML, "Server-sent events"), over resource.js: a response that does not end, read a line at a time, and
// asked for again when it does.
//
//   - A connection the server ends, or the network drops, is an `error` with `readyState` CONNECTING, and another request
//     after the wait the server last gave (`retry:`), 3 seconds until it gives one. The request carries the id of the last
//     event as `Last-Event-ID`, so that a server can go on from there.
//   - An answer that is not a 200 of `text/event-stream` ends it: one `error`, `readyState` CLOSED, and no further request.
//     So does a 204, which is how a server says that there is no more.
//   - An event the end of the stream cut off is not told.

import EventTarget from "./event-target.js";
import DOMException from "./dom-exception.js";
import { Event } from "./events.js";
import { markTrusted } from "./event-state.js";
import { MessageEvent } from "./message-channel.js";
import { TextDecoder } from "./text-codec.js";
import { loadResource } from "./resource.js";
import { documentBaseURI } from "./origin.js";
import { defineConstants } from "./constants.js";
import { defineHandlerAttributes } from "./handler-attributes.js";

const CONNECTING = 0, OPEN = 1, CLOSED = 2;
const RECONNECT_AFTER = 3000;

export default class EventSource extends EventTarget {
  #url;
  #withCredentials;
  #readyState = CONNECTING;
  #retry = RECONNECT_AFTER;
  #lastEventId = "";
  #load = null;
  #timer = 0;
  #stream = null; // the connection's: { decoder, rest, afterReturn, data, type, id }

  constructor(url, init) {
    if (arguments.length === 0) throw new TypeError("Failed to construct 'EventSource': 1 argument required, but only 0 present.");
    super();
    let parsed;
    try {
      parsed = new URL(String(url), documentBaseURI());
    } catch (_) {
      throw new (globalThis.DOMException || DOMException)(`Failed to construct 'EventSource': Cannot open an EventSource to '${url}'. The URL is invalid.`, "SyntaxError");
    }
    this.#url = parsed;
    this.#withCredentials = !!(init && init.withCredentials);
    this.#connect();
  }

  get url() { return this.#url.href; }
  get withCredentials() { return this.#withCredentials; }
  get readyState() { return this.#readyState; }

  close() {
    this.#readyState = CLOSED;
    clearTimeout(this.#timer);
    this.#drop();
  }

  #drop() {
    const load = this.#load;
    this.#load = null;
    this.#stream = null;
    if (load) load.abort();
  }

  #connect() {
    const headers = { Accept: "text/event-stream", "Cache-Control": "no-store" };
    if (this.#lastEventId !== "") headers["Last-Event-ID"] = this.#lastEventId;
    const load = this.#load = loadResource({
      url: this.#url.href,
      headers,
      onHead: (head) => this.#begin(head),
      onChunk: (chunk) => this.#take(load, chunk),
    });
    const again = () => { if (this.#load === load) this.#reconnect(); };
    load.promise.then(again, again);
  }

  #begin(head) {
    const type = String(head.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    if (head.status !== 200 || type !== "text/event-stream") {
      const why = head.status !== 200 ? `the status ${head.status}` : `the MIME type "${type}", which is not "text/event-stream"`;
      console.error(`EventSource's response has ${why}. Aborting the connection.`);
      this.#readyState = CLOSED;
      this.#drop();
      this.#fire(new Event("error"));
      return;
    }
    this.#stream = { decoder: new TextDecoder(), rest: "", afterReturn: false, data: "", type: "", id: this.#lastEventId };
    this.#readyState = OPEN;
    this.#fire(new Event("open"));
  }

  #reconnect() {
    this.#load = null;
    this.#stream = null;
    this.#readyState = CONNECTING;
    this.#fire(new Event("error"));
    if (this.#readyState !== CONNECTING) return; // the page closed it when it heard
    this.#timer = setTimeout(() => this.#connect(), this.#retry);
  }

  // The lines of a chunk, each ended by CR LF, LF or CR. What follows the last of them waits for the next chunk, and so
  // does the LF of a CR LF that the chunks cut in two.
  #take(load, chunk) {
    const stream = this.#stream;
    let text = stream.decoder.decode(chunk, { stream: true });
    if (text === "") return;
    if (stream.afterReturn && text[0] === "\n") text = text.slice(1);
    stream.afterReturn = text === "" ? false : text[text.length - 1] === "\r";
    const lines = text.split(/\r\n|\n|\r/);
    lines[0] = stream.rest + lines[0];
    stream.rest = lines.pop();
    for (const line of lines) {
      this.#line(stream, line);
      if (this.#load !== load) return;
    }
  }

  #line(stream, line) {
    if (line === "") return this.#dispatch(stream);
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon); // "" for a comment, which is no field's name
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value[0] === " ") value = value.slice(1);
    if (field === "data") stream.data += value + "\n";
    else if (field === "event") stream.type = value;
    else if (field === "id") { if (!value.includes("\0")) stream.id = value; }
    else if (field === "retry") { if (/^[0-9]+$/.test(value)) this.#retry = Math.min(Number(value), 0x7fffffff); }
  }

  #dispatch(stream) {
    this.#lastEventId = stream.id;
    const { data, type } = stream;
    stream.data = "";
    stream.type = "";
    if (data === "") return;
    this.#fire(new MessageEvent(type || "message", { data: data.slice(0, -1), origin: this.#url.origin, lastEventId: this.#lastEventId }));
  }

  #fire(event) { this.dispatchEvent(markTrusted(event)); }
}
defineHandlerAttributes(EventSource.prototype, ["open", "message", "error"]);
defineConstants(EventSource, { CONNECTING, OPEN, CLOSED });
Object.defineProperty(EventSource.prototype, Symbol.toStringTag, { value: "EventSource", configurable: true });
