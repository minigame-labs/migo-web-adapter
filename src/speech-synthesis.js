// `speechSynthesis` (Web Speech API 5.2) on a system with no voice: `getVoices()` is empty, and what a page asks it to say is
// answered with the `error` event the specification has for that, `synthesis-unavailable`. A mini-game platform has no
// speech to offer. Pages read the global without asking whether it is there -- a 2048 lists its voices as it starts -- and
// stopped at "speechSynthesis is not defined".
import EventTarget from "./event-target.js";
import { Event, eventAttributes } from "./events.js";
import { getHandler, setHandler } from "./element-event-handlers.js";

const CONSTRUCTING = Symbol("SpeechSynthesis");

function handlers(Interface, types) {
  for (const type of types) {
    Object.defineProperty(Interface.prototype, `on${type}`, {
      get() { return getHandler(this, type); },
      set(value) { setHandler(this, type, value); },
      enumerable: true, configurable: true,
    });
  }
}

export class SpeechSynthesisEvent extends Event {
  constructor(type, init) {
    super(type, init);
    if (!(init && init.utterance instanceof SpeechSynthesisUtterance)) {
      throw new TypeError(`Failed to construct '${new.target.name}': Failed to read the 'utterance' property from 'SpeechSynthesisEventInit': Required member is undefined.`);
    }
    this.utterance = init.utterance;
    this.charIndex = init.charIndex >>> 0;
    this.charLength = init.charLength >>> 0;
    this.elapsedTime = Number(init.elapsedTime ?? 0);
    this.name = init.name === undefined ? "" : String(init.name);
  }
}
eventAttributes(SpeechSynthesisEvent, "utterance charIndex charLength elapsedTime name");

export class SpeechSynthesisErrorEvent extends SpeechSynthesisEvent {
  constructor(type, init) {
    super(type, init);
    this.error = String(init.error);
  }
}
eventAttributes(SpeechSynthesisErrorEvent, "error");

export class SpeechSynthesisUtterance extends EventTarget {
  constructor(text = "") {
    super();
    Object.assign(this, { text: String(text), lang: "", voice: null, volume: 1, rate: 1, pitch: 1 });
  }
}
handlers(SpeechSynthesisUtterance, ["start", "end", "error", "pause", "resume", "mark", "boundary"]);

export class SpeechSynthesis extends EventTarget {
  #waiting = new Set();
  #paused = false;

  constructor(key) {
    if (key !== CONSTRUCTING) throw new TypeError("Failed to construct 'SpeechSynthesis': Illegal constructor");
    super();
  }

  get pending() { return this.#waiting.size > 0; }
  get speaking() { return false; }
  get paused() { return this.#paused; }

  getVoices() { return []; }

  speak(utterance) {
    if (!(utterance instanceof SpeechSynthesisUtterance)) {
      throw new TypeError("Failed to execute 'speak' on 'SpeechSynthesis': parameter 1 is not of type 'SpeechSynthesisUtterance'.");
    }
    this.#waiting.add(utterance);
    setTimeout(() => {
      // One cancelled while it waited was told so.
      if (this.#waiting.delete(utterance)) fail(utterance, "synthesis-unavailable");
    }, 0);
  }

  cancel() {
    const cancelled = [...this.#waiting];
    this.#waiting.clear();
    for (const utterance of cancelled) setTimeout(() => fail(utterance, "canceled"), 0);
  }

  pause() { this.#paused = true; }
  resume() { this.#paused = false; }
}
handlers(SpeechSynthesis, ["voiceschanged"]);

const fail = (utterance, error) => utterance.dispatchEvent(new SpeechSynthesisErrorEvent("error", { utterance, error }));

export const speechSynthesis = new SpeechSynthesis(CONSTRUCTING);
