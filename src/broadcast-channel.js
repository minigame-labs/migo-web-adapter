// BroadcastChannel (HTML 9.5): what is posted to one channel reaches every other open one of the same name, a task later. The
// page's workers run on its thread (worker.js) and make theirs from this class too, so the page and its workers hear each
// other; there is no other page. Firebase and the state libraries make one while they load, to keep a site's tabs in step.
import EventTarget from "./event-target.js";
import { defineHandlerAttributes } from "./handler-attributes.js";
import { MessageEvent, cloneMessage } from "./message-channel.js";
import DOMException from "./dom-exception.js";
import { ORIGIN } from "./origin.js";

const open = new Map();

export class BroadcastChannel extends EventTarget {
  #name;
  #closed = false;

  constructor(name) {
    if (arguments.length < 1) throw new TypeError("Failed to construct 'BroadcastChannel': 1 argument required, but only 0 present.");
    super();
    this.#name = String(name);
    if (!open.has(this.#name)) open.set(this.#name, new Set());
    open.get(this.#name).add(this);
  }

  get name() { return this.#name; }

  postMessage(message) {
    if (arguments.length < 1) throw new TypeError("Failed to execute 'postMessage' on 'BroadcastChannel': 1 argument required, but only 0 present.");
    if (this.#closed) throw new DOMException("Failed to execute 'postMessage' on 'BroadcastChannel': Channel is closed", "InvalidStateError");
    // One that cannot be cloned is the poster's error, whoever listens.
    const data = cloneMessage(message);
    for (const channel of open.get(this.#name)) {
      if (channel === this) continue;
      const own = cloneMessage(data);
      setTimeout(() => { if (!channel.#closed) channel.dispatchEvent(new MessageEvent("message", { data: own, origin: ORIGIN })); }, 0);
    }
  }

  close() {
    if (this.#closed) return;
    this.#closed = true;
    const channels = open.get(this.#name);
    channels.delete(this);
    if (channels.size === 0) open.delete(this.#name);
  }

  get [Symbol.toStringTag]() { return "BroadcastChannel"; }
}
defineHandlerAttributes(BroadcastChannel.prototype, ["message", "messageerror"]);
