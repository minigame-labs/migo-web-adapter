// `navigator.clipboard`'s text: `writeText(text)` puts it on the platform's clipboard (`migo.setClipboardData`) and
// `readText()` reads what is there (`migo.getClipboardData`). Fourteen js13k games copy an invite link or a level code
// with `navigator.clipboard.writeText(...)`, most without asking whether it is there.
//
// As Chromium has them: a page that is not focused (here, one that is hidden) is refused with a `NotAllowedError`
// ("Document is not focused."), a platform that fails or has no clipboard too, and `writeText()` without its argument
// rejects with a TypeError; `writeText` takes a DOMString, so `writeText(42)` copies "42". Not modelled: `read()` and
// `write()` of ClipboardItems (images and other types), and the `copy` / `paste` events.

import EventTarget from "./event-target.js";
import DOMException from "./dom-exception.js";

const CONSTRUCTING = Symbol("Clipboard");

const notAllowed = (message) => new DOMException(message, "NotAllowedError");

function unfocused() {
  const document = globalThis.document;
  return Boolean(document && document.visibilityState === "hidden");
}

export class Clipboard extends EventTarget {
  constructor(key) {
    if (key !== CONSTRUCTING) throw new TypeError("Failed to construct 'Clipboard': Illegal constructor");
    super();
  }

  readText() {
    if (unfocused()) return Promise.reject(notAllowed("Document is not focused."));
    const platform = globalThis.migo;
    if (!platform || typeof platform.getClipboardData !== "function") return Promise.reject(notAllowed("Read permission denied."));
    return new Promise((resolve, reject) => {
      try {
        const result = platform.getClipboardData({
          success: (res) => resolve(res && res.data !== undefined && res.data !== null ? String(res.data) : ""),
          fail: () => reject(notAllowed("Read permission denied.")),
        });
        if (result && typeof result.then === "function") result.then(undefined, () => reject(notAllowed("Read permission denied.")));
      } catch {
        reject(notAllowed("Read permission denied."));
      }
    });
  }

  writeText(data) {
    if (arguments.length === 0) {
      return Promise.reject(new TypeError("Failed to execute 'writeText' on 'Clipboard': 1 argument required, but only 0 present."));
    }
    // WebIDL's DOMString: a Symbol, or an object whose conversion throws, is the promise's rejection.
    if (typeof data === "symbol") return Promise.reject(new TypeError("Cannot convert a Symbol value to a string"));
    let text;
    try { text = String(data); } catch (e) { return Promise.reject(e); }
    if (unfocused()) return Promise.reject(notAllowed("Document is not focused."));
    const platform = globalThis.migo;
    if (!platform || typeof platform.setClipboardData !== "function") return Promise.reject(notAllowed("Write permission denied."));
    return new Promise((resolve, reject) => {
      try {
        const result = platform.setClipboardData({
          data: text,
          success: () => resolve(undefined),
          fail: () => reject(notAllowed("Write permission denied.")),
        });
        if (result && typeof result.then === "function") result.then(undefined, () => reject(notAllowed("Write permission denied.")));
      } catch {
        reject(notAllowed("Write permission denied."));
      }
    });
  }

  get [Symbol.toStringTag]() { return "Clipboard"; }
}

export const clipboard = new Clipboard(CONSTRUCTING);
