// DecompressionStream (Compression Streams): a TransformStream from compressed bytes to the bytes they decode to, in
// "gzip", "deflate" (zlib) or "deflate-raw" format. PlayCanvas inflates a zip's entries through one
// (`new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))`), melonJS an Aseprite file's cels
// (`response.body.pipeThrough(new DecompressionStream("deflate"))`). Each chunk written must be a BufferSource; output
// comes as it is decoded (inflate.js). Malformed data, an early end, and data after the end are TypeErrors that error
// both sides.

import { TransformStream } from "./streams.js";
import { Inflater } from "./inflate.js";

const FORMATS = ["deflate", "deflate-raw", "gzip"];

function bytesOf(chunk, kind) {
  if (chunk instanceof ArrayBuffer) return new Uint8Array(chunk);
  if (ArrayBuffer.isView(chunk)) return new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  throw new TypeError(`Failed to execute 'write' on '${kind}': The provided value is not of type '(ArrayBuffer or ArrayBufferView)'.`);
}

export class DecompressionStream {
  constructor(format) {
    if (arguments.length < 1) throw new TypeError("Failed to construct 'DecompressionStream': 1 argument required, but only 0 present.");
    const name = String(format);
    if (!FORMATS.includes(name)) {
      throw new TypeError(`Failed to construct 'DecompressionStream': The provided value '${name}' is not a valid enum value of type CompressionFormat.`);
    }
    const inflater = new Inflater(name);
    const enqueue = (controller, chunks) => { for (const chunk of chunks) controller.enqueue(chunk); };
    this._transform = new TransformStream({
      transform(chunk, controller) { enqueue(controller, inflater.push(bytesOf(chunk, "DecompressionStream"))); },
      flush(controller) { enqueue(controller, inflater.finish()); },
    });
  }

  get readable() { return this._transform.readable; }
  get writable() { return this._transform.writable; }
}
Object.defineProperty(DecompressionStream.prototype, Symbol.toStringTag, { value: "DecompressionStream", configurable: true });
