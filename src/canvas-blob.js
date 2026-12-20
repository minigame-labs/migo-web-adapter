// A canvas's pixels as an encoded image Blob: what `HTMLCanvasElement.toBlob` hands its callback and
// `OffscreenCanvas.convertToBlob` resolves with (canvas.js, offscreen-canvas.js). The runtime's canvas encodes them
// itself (`_encode(type, quality)`: `{ mime, bytes }`, or null for a canvas with no pixels), as its toDataURL does but
// without the base64 text a data URL would be decoded from; a canvas without it (an older runtime) is read through
// toDataURL.
import { Blob } from "./blob.js";

/// The canvas's pixels encoded as `type` (PNG for a type the runtime does not write), or null when it has none.
export function canvasBlob(canvas, type, quality) {
  if (typeof canvas._encode === "function") {
    const encoded = canvas._encode(type, quality);
    return encoded ? new Blob([encoded.bytes], { type: encoded.mime }) : null;
  }
  if (!(canvas.width > 0 && canvas.height > 0)) return null;
  const url = canvas.toDataURL(type, quality);
  const comma = url.indexOf(",");
  const mime = url.slice(5, url.indexOf(";")) || "image/png";
  const binary = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
