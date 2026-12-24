// `fetch`, with `Headers`, `Request` and `Response`, over resource.js: the network, data: URLs and the game package.
//
// A Response's body is held as bytes (an ArrayBuffer), so `arrayBuffer()`, `text()`, `json()` and `blob()` are what
// they are in a browser. `body` is a ReadableStream (streams.js) of those bytes, made when it is first asked for, and a
// body can also be a ReadableStream of the page's own -- the pair a loader that shows progress uses: read
// `response.body`, hand on `new Response(new ReadableStream(...))` (Godot's web loader, three.js's FileLoader). A body
// read through its stream is used, as in a browser; cloning a streamed body tees its stream. HTTP error statuses resolve
// -- `ok` is false and `status` says which -- and only a request that could not be made at all rejects, with the
// TypeError a browser gives.
//
// The promise resolves when the response's status and headers are here, and the body follows as the server sends it: a
// page that draws a progress bar, or reads a stream of events that never ends, is given each piece as it comes. What goes
// wrong after that is the body's: its reader, or `arrayBuffer()` and the rest, reject.

import { Blob } from "./blob.js";
import { TextDecoder } from "./text-codec.js";
import DOMException from "./dom-exception.js";
import { joinedBytes, loadResource, statusText } from "./resource.js";
import { ReadableStream, readAllBytes, streamOfBytes } from "./streams.js";
import { FormData, encodeFormData, decodeFormData } from "./form-data.js";

const exception = (message, name) => new (globalThis.DOMException || DOMException)(message, name);

const lowerName = (name) => {
  const text = String(name);
  if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(text)) throw new TypeError(`Failed to execute 'Headers': Invalid name '${text}'`);
  return text.toLowerCase();
};

export class Headers {
  constructor(init) {
    this._map = new Map();
    if (init instanceof Headers) {
      for (const [name, value] of init) this.append(name, value);
    } else if (Array.isArray(init)) {
      for (const pair of init) {
        if (!pair || pair.length !== 2) throw new TypeError("Failed to construct 'Headers': Invalid value");
        this.append(pair[0], pair[1]);
      }
    } else if (init && typeof init === "object") {
      for (const name of Object.keys(init)) this.append(name, init[name]);
    }
  }
  append(name, value) {
    const key = lowerName(name);
    const text = String(value).trim();
    this._map.set(key, this._map.has(key) ? this._map.get(key) + ", " + text : text);
  }
  set(name, value) { this._map.set(lowerName(name), String(value).trim()); }
  get(name) { const key = lowerName(name); return this._map.has(key) ? this._map.get(key) : null; }
  has(name) { return this._map.has(lowerName(name)); }
  delete(name) { this._map.delete(lowerName(name)); }
  forEach(callback, thisArg) { for (const [name, value] of this) callback.call(thisArg, value, name, this); }
  *entries() { for (const key of [...this._map.keys()].sort()) yield [key, this._map.get(key)]; }
  *keys() { for (const [key] of this.entries()) yield key; }
  *values() { for (const [, value] of this.entries()) yield value; }
  [Symbol.iterator]() { return this.entries(); }
}

function bodyBytes(body) {
  if (body === undefined || body === null) return null;
  if (body instanceof ArrayBuffer) return new Uint8Array(body.slice(0));
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength));
  if (body instanceof Blob) return body._bytes.slice();
  return null;
}

const isStream = (body) => body instanceof ReadableStream || (body !== null && typeof body === "object" && typeof body.getReader === "function");

// A body on its way: the chunks that have come, until the page asks for the body as a stream, and then the stream's.
class Incoming {
  #chunks = [];
  #controller = null;
  #ended = false;
  #reason;
  #settle;
  #finished = new Promise((resolve, reject) => { this.#settle = { resolve, reject }; });
  #cancel;

  constructor(cancel) {
    this.#cancel = cancel;
    this.#finished.catch(() => {}); // told to whoever reads the body, if anyone does
  }

  push(chunk) {
    if (this.#controller) this.#controller.enqueue(chunk);
    else this.#chunks.push(chunk);
  }
  end() {
    if (this.#ended) return;
    this.#ended = true;
    if (this.#controller) this.#controller.close();
    this.#settle.resolve();
  }
  // `reason` is what a reader of the body is told; `whole`, what one who asked for all of it is.
  fail(reason, whole = reason) {
    if (this.#ended) return;
    this.#ended = true;
    this.#reason = reason;
    if (this.#controller) this.#controller.error(reason);
    this.#settle.reject(whole);
  }

  bytes() { return this.#finished.then(() => new Uint8Array(joinedBytes(this.#chunks))); }

  stream() {
    return new ReadableStream({
      start: (controller) => {
        this.#controller = controller;
        for (const chunk of this.#chunks.splice(0)) controller.enqueue(chunk);
        if (this.#ended) this.#finished.then(() => controller.close(), () => controller.error(this.#reason));
      },
      cancel: () => {
        this.#ended = true;
        this.#cancel();
      },
    });
  }
}

// The mixin: body / bodyUsed / arrayBuffer / text / json / blob over `this._bytes` -- or, once the body is a stream (one
// the page gave, or `body` asked for), over `this._stream`; or, while it is still coming, over `this._incoming`.
class Body {
  _initBody(body, contentType) {
    this._used = false;
    this._stream = null;
    this._incoming = null;
    this._nullBody = body === undefined || body === null;
    if (this._nullBody) {
      this._bytes = new Uint8Array(0);
      return contentType;
    }
    if (isStream(body)) {
      this._bytes = null;
      this._stream = body;
      return contentType;
    }
    const bytes = bodyBytes(body);
    if (bytes) {
      this._bytes = bytes;
      return contentType || (body instanceof Blob && body.type ? body.type : null);
    }
    // Fetch's "extract a body": a FormData is its multipart encoding, URLSearchParams its urlencoded text.
    if (body instanceof FormData) {
      const encoded = encodeFormData(body);
      this._bytes = encoded.bytes;
      return contentType || encoded.type;
    }
    if (typeof URLSearchParams === "function" && body instanceof URLSearchParams) {
      this._bytes = new Blob([body.toString()])._bytes;
      return contentType || "application/x-www-form-urlencoded;charset=UTF-8";
    }
    const text = String(body);
    const encoded = new Blob([text])._bytes;
    this._bytes = encoded;
    return contentType || "text/plain;charset=UTF-8";
  }
  get body() {
    if (this._nullBody) return null;
    if (this._incoming !== null && !this._used) {
      this._stream = this._incoming.stream();
      this._incoming = null;
    } else if (this._stream === null) {
      // From here on the bytes are the stream's: read through it, or through arrayBuffer() and the rest, once.
      this._stream = streamOfBytes(this._used ? new Uint8Array(0) : this._bytes);
      this._bytes = null;
    }
    return this._stream;
  }
  get bodyUsed() { return this._used || (this._stream !== null && this._stream._disturbed === true); }
  _consume(method) {
    const refused = (why) => Promise.reject(new TypeError(`Failed to execute '${method}' on '${this instanceof Response ? "Response" : "Request"}': ${why}`));
    if (this.bodyUsed) return refused("body stream already read");
    if (this._stream !== null && this._stream.locked) return refused("body stream is locked");
    this._used = true;
    if (this._incoming !== null) return this._incoming.bytes();
    if (this._stream === null) return Promise.resolve(this._bytes);
    return readAllBytes(this._stream);
  }
  // `_bytes` is always this body's own copy and a body is read once, so a body that fills its buffer hands the buffer
  // itself over: a downloaded asset is not copied a second time on its way to the caller.
  arrayBuffer() {
    return this._consume("arrayBuffer").then((bytes) =>
      bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? bytes.buffer
        : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }
  bytes() { return this._consume("bytes").then((bytes) => bytes.slice()); }
  text() { return this._text("text"); }
  json() { return this._text("json").then((text) => JSON.parse(text)); }
  _text(method) { return this._consume(method).then((bytes) => new TextDecoder().decode(bytes)); }
  blob() {
    const type = this.headers.get("content-type") || "";
    return this._consume("blob").then((bytes) => new Blob([bytes], { type: type.split(";")[0].trim() }));
  }
  formData() {
    const type = this.headers.get("content-type") || "";
    return this._consume("formData").then((bytes) => decodeFormData(bytes, type));
  }
}

export class Request extends Body {
  constructor(input, init = {}) {
    super();
    const base = input instanceof Request ? input : null;
    this.url = base ? base.url : String(input);
    this.method = String((init.method !== undefined ? init.method : base ? base.method : "GET")).toUpperCase();
    this.headers = new Headers(init.headers !== undefined ? init.headers : base ? base.headers : undefined);
    this.signal = init.signal !== undefined ? init.signal : base ? base.signal : null;
    this.mode = init.mode || (base && base.mode) || "cors";
    this.credentials = init.credentials || (base && base.credentials) || "same-origin";
    this.cache = init.cache || (base && base.cache) || "default";
    this.redirect = init.redirect || (base && base.redirect) || "follow";
    this.referrer = "about:client";
    const body = init.body !== undefined ? init.body : base && !base.bodyUsed ? (base._stream || base._bytes) : null;
    if ((this.method === "GET" || this.method === "HEAD") && body !== null && body !== undefined && init.body !== undefined) {
      throw new TypeError("Failed to construct 'Request': Request with GET/HEAD method cannot have body.");
    }
    const type = this._initBody(body, null);
    if (type && !this.headers.has("content-type")) this.headers.set("content-type", type);
  }
  clone() {
    if (this.bodyUsed) throw new TypeError("Failed to execute 'clone' on 'Request': Request body is already used");
    if (this._stream === null) return new Request(this);
    const [mine, theirs] = this._stream.tee();
    this._stream = mine;
    return new Request(this, { body: theirs });
  }
}

export class Response extends Body {
  constructor(body = null, init = {}) {
    super();
    const status = init.status === undefined ? 200 : Number(init.status);
    if (!(status >= 200 && status <= 599)) throw new RangeError("Failed to construct 'Response': The status provided (" + status + ") is outside the range [200, 599].");
    this.status = status;
    this.statusText = init.statusText === undefined ? "" : String(init.statusText);
    this.headers = new Headers(init.headers);
    this.url = "";
    this.type = "default";
    this.redirected = false;
    const type = this._initBody(body, null);
    if (type && !this.headers.has("content-type")) this.headers.set("content-type", type);
  }
  get ok() { return this.status >= 200 && this.status <= 299; }
  clone() {
    if (this.bodyUsed) throw new TypeError("Failed to execute 'clone' on 'Response': Response body is already used");
    let copyBody = this._nullBody ? null : this._bytes;
    if (this._stream !== null || this._incoming !== null) {
      const [mine, theirs] = this.body.tee();
      this._stream = mine;
      copyBody = theirs;
    } else if (copyBody !== null) {
      copyBody = copyBody.slice();
    }
    const copy = new Response(copyBody, { status: this.status, statusText: this.statusText, headers: this.headers });
    copy.url = this.url;
    copy.type = this.type;
    return copy;
  }
  static error() { const r = new Response(null, { status: 200 }); r.status = 0; r.type = "error"; return r; }
  static json(data, init = {}) {
    const headers = new Headers(init.headers);
    if (!headers.has("content-type")) headers.set("content-type", "application/json");
    return new Response(JSON.stringify(data), { ...init, headers });
  }
}

export function fetch(input, init) {
  return new Promise((resolve, reject) => {
    let request;
    try { request = new Request(input, init); } catch (e) { return reject(e); }
    const signal = request.signal;
    const abortReason = () => (signal.reason !== undefined ? signal.reason : exception("The user aborted a request.", "AbortError"));
    if (signal && signal.aborted) return reject(abortReason());
    const headers = {};
    for (const [name, value] of request.headers) headers[name] = value;
    const send = (bytes) => {
      if (signal && signal.aborted) return reject(abortReason());
      let incoming = null;
      const listens = signal && typeof signal.addEventListener === "function";
      const onAbort = () => {
        const reason = abortReason();
        load.abort();
        if (incoming) incoming.fail(reason);
        else reject(reason);
      };
      const finished = () => { if (listens) signal.removeEventListener("abort", onAbort); };
      const load = loadResource({
        url: request.url,
        method: request.method,
        headers,
        body: bytes.length ? bytes : undefined,
        onHead: (head) => {
          const response = new Response(null, { status: head.status === 0 ? 200 : head.status, statusText: head.statusText || statusText(head.status), headers: head.headers });
          incoming = new Incoming(() => { finished(); load.abort(); });
          // Of a HEAD and a 204 too, as in Chromium: a body with nothing in it, not null.
          response._incoming = incoming;
          response._nullBody = false;
          response.url = head.url;
          response.type = "basic";
          resolve(response);
        },
        onChunk: (chunk) => incoming.push(chunk),
      });
      if (listens) signal.addEventListener("abort", onAbort, { once: true });
      load.promise.then(
        () => { finished(); incoming.end(); },
        (failure) => {
          finished();
          if (failure && failure.kind === "abort") return;
          if (incoming) incoming.fail(new TypeError("network error"), new TypeError("Failed to fetch"));
          else reject(new TypeError("Failed to fetch"));
        },
      );
    };
    // A body that is a stream is sent once it has all arrived: the request underneath takes bytes.
    if (request._stream !== null) readAllBytes(request._stream).then(send, reject);
    else send(request._bytes);
  });
}
