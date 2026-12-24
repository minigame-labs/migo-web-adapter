// XMLHttpRequest (the XHR standard), over resource.js: the network (`migo.request`), data: URLs and the game package (a
// relative path is a file in the package, the origin being the package).
//
// A synchronous request (`open(method, url, false)`) is answered at once from the package, a data: or a blob: URL:
// GameMaker's file_text_open reads the game's included files that way, and Emscripten its lazy files. One to the network
// is refused by send() with the NetworkError a browser gives a synchronous request that fails, as there is no way to block a
// Migo script on the network. It may have a response type, which a browser allows only in a worker: this adapter's workers
// run in the page's realm (worker.js), with this XMLHttpRequest.
//
// Its attributes are accessors on the prototype, read from what the request holds, as WebIDL has them, and not fields of
// the object: a page asks the prototype what a browser can do and mends what it lacks. GameMaker's runner defines a
// read-only `response` on XMLHttpRequest.prototype when `"response" in XMLHttpRequest.prototype` is false, for the
// Internet Explorer that has none; with the attributes kept as fields the answer was false, and every request the game
// made after that ended in "Cannot set property response of #<XMLHttpRequest> which has only a getter".
//
// The response's pieces are told as they come: `progress` carries how much there is, at most once in 50 ms as the standard
// has it, and the total is the Content-Length the server gave. They are kept as bytes and decoded when the page reads
// them: a page that reads `response` as bytes pays for no text, one that asks twice gets the same object, and one that
// reads `responseText` at every `progress` has each byte decoded once.

import EventTarget from "./event-target.js";
import DOMException from "./dom-exception.js";
import { Event, ProgressEvent } from "./events.js";
import { markTrusted } from "./event-state.js";
import { TextDecoder, TextEncoder } from "./text-codec.js";
import { Blob } from "./blob.js";
import { joinedBytes, loadResource, loadResourceSync, statusText } from "./resource.js";
import { FormData, encodeFormData } from "./form-data.js";
import { DOMParser, parseXMLDocument } from "./dom-parser.js";
import { defineConstants } from "./constants.js";
import { defineHandlerAttributes } from "./handler-attributes.js";

const UNSENT = 0, OPENED = 1, HEADERS_RECEIVED = 2, LOADING = 3, DONE = 4;
const RESPONSE_TYPES = new Set(["", "arraybuffer", "blob", "document", "json", "text"]);
// The methods whose name is upper-cased (Fetch, "normalize a method"); any other is sent as the page spelled it.
const NORMALIZED = /^(delete|get|head|options|post|put)$/i;
// The least time between two `progress` events, in milliseconds.
const PROGRESS_EVERY = 50;
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

const exception = (message, name) => new (globalThis.DOMException || DOMException)(message, name);

function charsetOf(contentType) {
  const match = /charset\s*=\s*"?([^";\s]+)/i.exec(contentType || "");
  return match ? match[1] : "utf-8";
}

// Encoding's "decode": a byte order mark says the encoding, whatever the headers do.
// The encoding of text that begins with `view`: the one its byte order mark says, or `label`.
function encodingOf(view, label) {
  if (view[0] === 0xff && view[1] === 0xfe) label = "utf-16le";
  else if (view[0] === 0xef && view[1] === 0xbb && view[2] === 0xbf) label = "utf-8";
  return label;
}
function decoderFor(view, label) {
  try { return new TextDecoder(encodingOf(view, label)); } catch (_) { return new TextDecoder("utf-8"); }
}
function decodeBytes(bytes, label) {
  const view = new Uint8Array(bytes);
  return decoderFor(view, label).decode(view);
}

export class XMLHttpRequestEventTarget extends EventTarget {}
defineHandlerAttributes(XMLHttpRequestEventTarget.prototype, ["loadstart", "progress", "abort", "error", "load", "timeout", "loadend"]);

export class XMLHttpRequestUpload extends XMLHttpRequestEventTarget {}

const fireProgress = (target, type, loaded = 0, total = 0) =>
  target.dispatchEvent(markTrusted(new ProgressEvent(type, { lengthComputable: total > 0, loaded, total })));

export default class XMLHttpRequest extends XMLHttpRequestEventTarget {
  #readyState = UNSENT;
  #responseType = "";
  #timeout = 0;
  #withCredentials = false;
  #upload = new XMLHttpRequestUpload();
  #method = "GET";
  #url = "";
  #headers = {};
  #mimeOverride = null;
  #async = true;
  #sent = false;
  #load = null; // the request in flight
  #uploading = 0; // the bytes of a body whose upload the page has not been told the end of
  #received = null; // what came back: { status, statusText, url, headers, body }, null for none and for a failure
  #chunks = []; // the body so far, until it is `#received.body`
  #loaded = 0; // its bytes
  #told = null; // the last progress told: { loaded, at }
  #partial = null; // the text of the first `chunks` of them: { decoder, text, chunks }
  #value = undefined; // the response as the page's response type has it, made when it is first read
  #document = undefined;

  get readyState() { return this.#readyState; }
  get upload() { return this.#upload; }

  // `timeout` is a WebIDL unsigned long (`attribute unsigned long timeout`): what is assigned goes through ToUint32, so
  // Infinity and NaN are 0 -- no timeout -- and -1 is 4294967295. Galacean leaves it at Infinity, its requests' default,
  // which was kept as it was and armed a timer of Infinity ms: a delay of 0, so every model and texture it asked for
  // timed out before the response came.
  get timeout() { return this.#timeout; }
  set timeout(value) { this.#timeout = Number(value) >>> 0; }

  get withCredentials() { return this.#withCredentials; }
  set withCredentials(value) {
    if (this.#readyState > OPENED || this.#sent) throw exception("Failed to set the 'withCredentials' property on 'XMLHttpRequest': The value may only be set if the object's state is UNSENT or OPENED.", "InvalidStateError");
    this.#withCredentials = !!value;
  }

  get responseType() { return this.#responseType; }
  set responseType(value) {
    // An enumeration: a value that is none of its own is ignored.
    const type = String(value);
    if (!RESPONSE_TYPES.has(type)) return;
    if (this.#readyState >= LOADING) throw exception("Failed to set the 'responseType' property on 'XMLHttpRequest': The response type cannot be set if the object's state is LOADING or DONE.", "InvalidStateError");
    this.#responseType = type;
  }

  get status() { return this.#received ? this.#received.status : 0; }
  get statusText() { return this.#received ? this.#received.statusText || statusText(this.#received.status) : ""; }
  get responseURL() { return this.#received ? String(this.#received.url || "").split("#")[0] : ""; }

  get response() {
    const type = this.#responseType;
    if (type === "" || type === "text") return this.#text();
    if (this.#readyState !== DONE || !this.#received) return null;
    if (this.#value === undefined) this.#value = this.#object(type);
    return this.#value;
  }

  get responseText() {
    if (this.#responseType !== "" && this.#responseType !== "text") {
      throw exception(`Failed to read the 'responseText' property from 'XMLHttpRequest': The value is only accessible if the object's 'responseType' is '' or 'text' (was '${this.#responseType}').`, "InvalidStateError");
    }
    return this.#text();
  }

  get responseXML() {
    if (this.#responseType !== "" && this.#responseType !== "document") {
      throw exception(`Failed to read the 'responseXML' property from 'XMLHttpRequest': The value is only accessible if the object's 'responseType' is '' or 'document' (was '${this.#responseType}').`, "InvalidStateError");
    }
    return this.#readyState === DONE ? this.#responseDocument() : null;
  }

  open(method, url, async) {
    if (arguments.length < 2) throw new TypeError(`Failed to execute 'open' on 'XMLHttpRequest': 2 arguments required, but only ${arguments.length} present.`);
    method = String(method);
    if (!TOKEN.test(method)) throw exception(`Failed to execute 'open' on 'XMLHttpRequest': '${method}' is not a valid HTTP method.`, "SyntaxError");
    async = async === undefined || !!async;
    this.#cancel();
    this.#async = async;
    this.#method = NORMALIZED.test(method) ? method.toUpperCase() : method;
    this.#url = String(url);
    this.#headers = {};
    this.#sent = false;
    this.#forget();
    if (this.#readyState !== OPENED) this.#setReady(OPENED);
  }

  setRequestHeader(name, value) {
    if (this.#readyState !== OPENED || this.#sent) throw exception("Failed to execute 'setRequestHeader' on 'XMLHttpRequest': The object's state must be OPENED.", "InvalidStateError");
    const key = String(name);
    const lower = key.toLowerCase();
    for (const existing of Object.keys(this.#headers)) {
      if (existing.toLowerCase() === lower) {
        this.#headers[existing] += ", " + String(value);
        return;
      }
    }
    this.#headers[key] = String(value);
  }

  overrideMimeType(type) {
    if (this.#readyState >= LOADING) throw exception("Failed to execute 'overrideMimeType' on 'XMLHttpRequest': MimeType cannot be overridden when the state is LOADING or DONE.", "InvalidStateError");
    this.#mimeOverride = String(type);
  }

  getResponseHeader(name) {
    const headers = this.#received && this.#received.headers;
    const value = headers ? headers[String(name).toLowerCase()] : undefined;
    return value === undefined ? null : value;
  }

  getAllResponseHeaders() {
    const headers = this.#received && this.#received.headers;
    return headers ? Object.keys(headers).sort().map((key) => `${key}: ${headers[key]}\r\n`).join("") : "";
  }

  abort() {
    if (this.#load) {
      this.#cancel();
      this.#fail("abort");
    }
    if (this.#readyState === DONE) {
      this.#readyState = UNSENT;
      this.#forget();
    }
  }

  send(body) {
    if (this.#readyState !== OPENED || this.#sent) throw exception("Failed to execute 'send' on 'XMLHttpRequest': The object's state must be OPENED.", "InvalidStateError");
    this.#sent = true;
    const method = this.#method;
    let sendBody = method === "GET" || method === "HEAD" || body === null ? undefined : body;
    // XMLHttpRequest's send(): the body extracted as Fetch extracts one, and its type the Content-Type unless the page
    // set one -- a FormData's multipart boundary is only known here.
    const headers = { ...this.#headers };
    let type = null;
    if (sendBody instanceof FormData) {
      const encoded = encodeFormData(sendBody);
      sendBody = encoded.bytes;
      type = encoded.type;
    } else if (typeof URLSearchParams === "function" && sendBody instanceof URLSearchParams) {
      sendBody = sendBody.toString();
      type = "application/x-www-form-urlencoded;charset=UTF-8";
    } else if (sendBody instanceof Blob) {
      type = sendBody.type || null;
    } else if (sendBody !== undefined && !(sendBody instanceof ArrayBuffer) && !ArrayBuffer.isView(sendBody)) {
      sendBody = String(sendBody);
      type = "text/plain;charset=UTF-8";
    }
    if (type !== null && !Object.keys(headers).some((key) => key.toLowerCase() === "content-type")) headers["Content-Type"] = type;
    if (!this.#async) {
      this.#sendAndWait({ url: this.#url, method, headers, body: sendBody });
      return;
    }
    const load = this.#load = loadResource({
      url: this.#url, method, headers, body: sendBody, timeout: this.#timeout,
      onHead: (head) => this.#begin(load, head),
      onChunk: (chunk) => this.#take(load, chunk),
    });
    load.promise.then(
      () => { if (this.#load === load) this.#complete(load); },
      (failure) => {
        if (this.#load !== load) return;
        this.#load = null;
        this.#fail(failure && (failure.kind === "timeout" || failure.kind === "abort") ? failure.kind : "error");
      },
    );
    fireProgress(this, "loadstart");
    if (this.#load !== load || sendBody === undefined) return;
    this.#uploading = typeof sendBody === "string" ? new TextEncoder().encode(sendBody).length : sendBody.byteLength ?? sendBody.size;
    if (this.#uploading > 0) fireProgress(this.#upload, "loadstart", 0, this.#uploading);
  }

  #sendAndWait(request) {
    let received;
    try {
      received = loadResourceSync(request);
    } catch (error) {
      this.#sent = false;
      this.#forget();
      this.#readyState = DONE;
      throw exception(`Failed to execute 'send' on 'XMLHttpRequest': Failed to load '${request.url}': ${(error && error.message) || error}.`, "NetworkError");
    }
    this.#sent = false;
    this.#received = received;
    this.#loaded = received.body.byteLength;
    this.#finish();
  }

  #setReady(state) {
    this.#readyState = state;
    this.dispatchEvent(markTrusted(new Event("readystatechange")));
  }

  #cancel() {
    const load = this.#load;
    this.#load = null;
    if (load) load.abort();
  }

  #forget() {
    this.#received = null;
    this.#value = undefined;
    this.#document = undefined;
    this.#chunks = [];
    this.#loaded = 0;
    this.#told = null;
    this.#partial = null;
  }

  // The body's length as the server gave it: 0 when it gave none, or gave that of an encoding the runtime undid.
  #total() {
    const headers = this.#received ? this.#received.headers : {};
    const length = /^\d+$/.test(headers["content-length"]) && !headers["content-encoding"] ? Number(headers["content-length"]) : 0;
    return length >= this.#loaded ? length : 0;
  }

  // The response, as it comes. A handler may abort the request or open the object again at any of these events, and the
  // rest of them are then no longer its own.
  #begin(load, head) {
    if (this.#uploading > 0) {
      const total = this.#uploading;
      this.#uploading = 0;
      for (const type of ["progress", "load", "loadend"]) {
        fireProgress(this.#upload, type, total, total);
        if (this.#load !== load) return;
      }
    }
    this.#received = head;
    this.#setReady(HEADERS_RECEIVED);
  }

  #take(load, chunk) {
    this.#chunks.push(chunk);
    this.#loaded += chunk.byteLength;
    const now = Date.now();
    if (this.#told !== null && now - this.#told.at < PROGRESS_EVERY && now >= this.#told.at) return;
    this.#tellProgress(load, now);
  }

  #tellProgress(load, now) {
    this.#told = { loaded: this.#loaded, at: now };
    this.#setReady(LOADING);
    if (this.#load === load) fireProgress(this, "progress", this.#loaded, this.#total());
  }

  #complete(load) {
    // The last of it, when it came too soon after what was told before.
    if (this.#told !== null && this.#told.loaded < this.#loaded) {
      this.#tellProgress(load, Date.now());
      if (this.#load !== load) return;
    }
    const received = this.#received;
    received.body = joinedBytes(this.#chunks);
    this.#chunks = [];
    this.#partial = null;
    this.#load = null;
    this.#sent = false;
    this.#finish();
  }

  #finish() {
    const received = this.#received;
    this.#setReady(DONE);
    if (this.#received !== received) return;
    fireProgress(this, "load", this.#loaded, this.#total());
    // Told whatever the page did in `load`: a request it sent again there hears of this end while it is under way.
    fireProgress(this, "loadend", this.#loaded, this.#total());
  }

  // The XHR standard's "request error steps".
  #fail(type) {
    this.#sent = false;
    this.#forget();
    this.#setReady(DONE);
    if (this.#readyState !== DONE) return;
    if (this.#uploading > 0) {
      this.#uploading = 0;
      fireProgress(this.#upload, type);
      fireProgress(this.#upload, "loadend");
    }
    fireProgress(this, type);
    fireProgress(this, "loadend");
  }

  #contentType() {
    return this.#mimeOverride || (this.#received && this.#received.headers["content-type"]) || "";
  }

  #text() {
    if (this.#readyState < LOADING || !this.#received) return "";
    if (this.#received.body === null) return this.#textSoFar();
    if (this.#value === undefined) this.#value = decodeBytes(this.#received.body, charsetOf(this.#contentType()));
    return this.#value;
  }

  // The text of what has come, a character whose bytes are not all here left for the next time.
  #textSoFar() {
    const chunks = this.#chunks;
    if (this.#partial === null) this.#partial = { decoder: decoderFor(chunks[0], charsetOf(this.#contentType())), text: "", chunks: 0 };
    const partial = this.#partial;
    for (; partial.chunks < chunks.length; partial.chunks++) partial.text += partial.decoder.decode(chunks[partial.chunks], { stream: true });
    return partial.text;
  }

  #object(type) {
    const { body } = this.#received;
    switch (type) {
      case "arraybuffer":
        return body;
      case "blob":
        return new Blob([body], { type: this.#contentType() });
      case "json":
        try { return JSON.parse(decodeBytes(body, "utf-8")); } catch (_) { return null; }
      default:
        return this.#responseDocument();
    }
  }

  // The response as a Document (XHR standard, "document response"): the bytes parsed as XML when the final MIME type is an
  // XML one (text/xml, application/xml, or one ending in +xml), null when the XML is not well-formed; as HTML when it is
  // text/html and the page asked for a document -- with the default response type the standard answers null for HTML. The
  // final MIME type is the override or the Content-Type, text/xml when there is neither.
  #responseDocument() {
    if (this.#document !== undefined) return this.#document;
    let document = null;
    if (this.#received) {
      const contentType = this.#contentType();
      const mime = contentType.split(";")[0].trim().toLowerCase() || "text/xml";
      const text = () => decodeBytes(this.#received.body, charsetOf(contentType));
      if (/^(text\/xml|application\/xml|[^\s;]+\+xml)$/.test(mime)) document = parseXMLDocument(text(), mime);
      else if (mime === "text/html" && this.#responseType === "document") document = new DOMParser().parseFromString(text(), "text/html");
    }
    return (this.#document = document);
  }
}
defineHandlerAttributes(XMLHttpRequest.prototype, ["readystatechange"]);
defineConstants(XMLHttpRequest, { UNSENT, OPENED, HEADERS_RECEIVED, LOADING, DONE });
