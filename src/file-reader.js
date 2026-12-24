// FileReader (File API 6): reads a Blob or a File into text, an ArrayBuffer, a binary string or a data: URL. The bytes are
// in memory already, so a read is one task: loadstart, then progress, load and loadend, each a ProgressEvent that a
// listener and the `on<type>` attribute both hear.

import EventTarget from "./event-target.js";
import DOMException from "./dom-exception.js";
import { ProgressEvent } from "./events.js";
import { markTrusted } from "./event-state.js";
import { TextDecoder } from "./text-codec.js";
import { btoa } from "./base64.js";
import { defineConstants } from "./constants.js";
import { defineHandlerAttributes } from "./handler-attributes.js";

const EMPTY = 0, LOADING = 1, DONE = 2;

export default class FileReader extends EventTarget {
  #readyState = EMPTY;
  #result = null;
  #error = null;
  #read = null; // the read under way, an object of its own

  get readyState() { return this.#readyState; }
  get result() { return this.#result; }
  get error() { return this.#error; }

  readAsArrayBuffer(blob) { this.#start(blob, "readAsArrayBuffer", (bytes) => bytes.slice().buffer); }
  readAsBinaryString(blob) { this.#start(blob, "readAsBinaryString", binaryString); }
  readAsText(blob, encoding) { this.#start(blob, "readAsText", (bytes) => text(bytes, encoding, blob.type)); }
  readAsDataURL(blob) {
    this.#start(blob, "readAsDataURL", (bytes) => `data:${blob.type || "application/octet-stream"};base64,${btoa(binaryString(bytes))}`);
  }

  abort() {
    if (this.#readyState !== LOADING) {
      this.#result = null;
      return;
    }
    this.#read = null;
    this.#readyState = DONE;
    this.#result = null;
    this.#fire("abort");
    if (this.#readyState !== LOADING) this.#fire("loadend");
  }

  #start(blob, method, make) {
    const bytes = blob && blob._bytes;
    if (!(bytes instanceof Uint8Array)) throw new TypeError(`Failed to execute '${method}' on 'FileReader': parameter 1 is not of type 'Blob'.`);
    if (this.#readyState === LOADING) {
      throw new (globalThis.DOMException || DOMException)(`Failed to execute '${method}' on 'FileReader': The object is already busy reading Blobs.`, "InvalidStateError");
    }
    this.#readyState = LOADING;
    this.#result = null;
    this.#error = null;
    const read = this.#read = {};
    setTimeout(() => {
      if (this.#read !== read) return;
      const size = bytes.length;
      this.#fire("loadstart", 0, size);
      if (this.#read !== read) return;
      let event = "load";
      let result = null;
      try {
        result = make(bytes);
      } catch (error) {
        event = "error";
        this.#error = new (globalThis.DOMException || DOMException)(String((error && error.message) || error), "NotReadableError");
      }
      if (event === "load" && size > 0) {
        this.#fire("progress", size, size);
        if (this.#read !== read) return;
      }
      this.#read = null;
      this.#result = result;
      this.#readyState = DONE;
      this.#fire(event, size, size);
      // A handler that began another read has this one's end behind it.
      if (this.#readyState !== LOADING) this.#fire("loadend", size, size);
    }, 0);
  }

  #fire(type, loaded = 0, total = 0) {
    this.dispatchEvent(markTrusted(new ProgressEvent(type, { lengthComputable: total > 0, loaded, total })));
  }
}
defineHandlerAttributes(FileReader.prototype, ["loadstart", "progress", "load", "abort", "error", "loadend"]);
defineConstants(FileReader, { EMPTY, LOADING, DONE });

// The encoding of a text read: the one asked for, the charset of the blob's type, or UTF-8 -- whatever a byte order mark
// says before all of them.
function text(bytes, encoding, type) {
  const charset = /charset\s*=\s*"?([^";\s]+)/i.exec(type || "");
  const labels = [encoding, charset && charset[1]];
  if (bytes[0] === 0xff && bytes[1] === 0xfe) labels.unshift("utf-16le");
  else if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) labels.unshift("utf-8");
  for (const label of labels) {
    if (label === undefined || label === null) continue;
    try { return new TextDecoder(String(label)).decode(bytes); } catch (_) { /* not an encoding: the next one */ }
  }
  return new TextDecoder().decode(bytes);
}

function binaryString(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return binary;
}
