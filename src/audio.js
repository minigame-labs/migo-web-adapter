// <audio> (HTML 4.8.9), what `new Audio(src)`, `document.createElement("audio")` and markup make: an element as any other,
// that plays through migo.createInnerAudioContext, whose src, play(), pause(), loop, volume and on{Play,Pause,Ended,Error}
// it wires to a media element's. It was an object of its own that only looked like one: a page's `<audio id="theme">` was in
// no tree, so `getElementById("theme")` was null, and putting it in one threw and took the markup after it along.

import { attributeValue, keepAttributeMethods, removeAttributeValue, setAttributeValue } from "./own-attributes.js";
import { HTMLMediaElement, MEDIA_ERR_SRC_NOT_SUPPORTED } from "./element.js";
import { Event } from "./events.js";
import { reflects } from "./interface-registry.js";
import { markTrusted } from "./event-state.js";
import DOMException from "./dom-exception.js";
import { withinPackage } from "./origin.js";
import { decodeDataUrl, kindOf, packagePath } from "./resource.js";
import { resolveBlobURL } from "./blob-url.js";
import { holdFile, releaseFile } from "./held-file.js";

// Browser <audio>/Audio is GC-managed: when the object becomes unreachable the
// media resource is released. Our InnerAudioContext, by contrast, is pinned by
// the native player map AND the JS event registry until destroy() is called, so
// a wrapper that is merely dropped would leak both. Bridge the two by destroying
// the underlying context when the Audio wrapper is finalized. (Best-effort per
// spec; games wanting deterministic release can call destroy() directly.)
const _audioFinalizer =
  typeof FinalizationRegistry === "function"
    ? new FinalizationRegistry(({ ctx, source }) => {
        if (source.held) releaseFile(source.held);
        try {
          if (ctx && typeof ctx.destroy === "function") ctx.destroy();
        } catch (_) {
          /* ignore */
        }
      })
    : null;

// What the runtime's audio decoders accept (engine/crates/audio/src/pcm_source.rs): PCM WAV, MP3, Ogg Vorbis, and AAC in an
// ADTS stream or an MPEG-4 file. Nothing else -- not FLAC, Opus or WebM -- so `canPlayType` says so, and a library that picks a
// source by asking (Howler.js tests `audio/mpeg`, `audio/ogg; codecs="vorbis"`, `audio/wav; codecs="1"`, ... and refused to
// load any sound with "No codec support" while this method was missing) chooses one the engine can play.
const AAC = ["mp4a.40.2", "mp4a.40.5", "mp4a.40.29"];
const PLAYABLE = {
  "audio/mpeg": { codecs: ["mp3"], certain: true },
  "audio/mp3": { codecs: ["mp3"], certain: true },
  "audio/x-mpeg": { codecs: ["mp3"], certain: true },
  "audio/aac": { codecs: AAC, certain: true },
  "audio/mp4": { codecs: AAC, certain: false },
  "audio/x-m4a": { codecs: AAC, certain: false },
  "audio/ogg": { codecs: ["vorbis"], certain: false },
  "application/ogg": { codecs: ["vorbis"], certain: false },
  "audio/wav": { codecs: ["1"], certain: false },
  "audio/wave": { codecs: ["1"], certain: false },
  "audio/x-wav": { codecs: ["1"], certain: false },
  "audio/vnd.wave": { codecs: ["1"], certain: false },
};

/// HTMLMediaElement.canPlayType: "" (cannot), "maybe" (the container is supported, the codec was not named) or "probably".
export function canPlayType(type) {
  const text = String(type).trim().toLowerCase();
  const semicolon = text.indexOf(";");
  const essence = (semicolon === -1 ? text : text.slice(0, semicolon)).trim();
  const entry = Object.prototype.hasOwnProperty.call(PLAYABLE, essence) ? PLAYABLE[essence] : null;
  if (!entry) return "";
  const match = semicolon === -1 ? null : /codecs\s*=\s*"?([^"]*)"?/.exec(text.slice(semicolon + 1));
  if (!match) return entry.certain ? "probably" : "maybe";
  const named = match[1].split(",").map((codec) => codec.trim()).filter(Boolean);
  if (named.length === 0) return entry.certain ? "probably" : "maybe";
  return named.every((codec) => entry.codecs.includes(codec)) ? "probably" : "";
}

// The engine's AudioContext.createMediaElementSource takes an element's sound from the InnerAudioContext it plays
// through, which an element gives under this registered key (the engine reads it; no import, no name added).
const INNER_AUDIO_CONTEXT = Symbol.for("migo.innerAudioContext");

const text = (value) => (value === undefined || value === null ? "" : String(value));

export class HTMLAudioElement extends HTMLMediaElement {
  // The attributes it reads itself (element.js): setAttribute sets no property of the name.
  static { reflects(this, ["src", "preload", "crossorigin", "loop", "autoplay", "muted", "controls"]); }

  constructor() {
    super("audio");
    if (typeof migo.createInnerAudioContext !== "function") {
      throw new Error("[migo-web-adapter] migo.createInnerAudioContext is not available");
    }
    this._ctx = migo.createInnerAudioContext();
    this._src = "";
    // The URL whose temporary file the runtime plays (held-file.js), released with the next source and with the element.
    this._source = { held: null };
    this._readyState = 0; // 0 = HAVE_NOTHING
    this._ended = false;
    this._paused = true;
    this._muted = false;
    this._volume = 1;
    this._error = null;
    // The <source> child being played, where the element has no `src` of its own.
    this._candidate = null;

    // The event closures below are stored on _ctx, and _ctx is strongly held by the global InnerAudioContext registry
    // until destroy(). If those closures captured `this` strongly, the chain registry -> _ctx -> closure -> wrapper
    // would keep this wrapper reachable forever, and the FinalizationRegistry would never fire. Hold the wrapper via
    // WeakRef so the cycle is broken. (No WeakRef -- a very old runtime -- means a strong capture: GC-driven cleanup
    // is not available there anyway, so callers must destroy() explicitly.)
    const ref = typeof WeakRef === "function" ? new WeakRef(this) : { deref: () => this };
    const on = (register, handler) => {
      if (typeof register === "function") register.call(this._ctx, (...args) => { const self = ref.deref(); if (self) handler(self, ...args); });
    };
    on(this._ctx.onCanplay, (self) => self._canplay());
    on(this._ctx.onPlay, (self) => { self._ended = false; self._paused = false; self._fire("play"); self._fire("playing"); });
    on(this._ctx.onPause, (self) => { self._paused = true; self._fire("pause"); });
    // Playback that runs to its end pauses the element and then ends it (HTML Standard, "reaches the end").
    on(this._ctx.onEnded, (self) => {
      self._ended = true;
      if (!self._paused) { self._paused = true; self._fire("pause"); }
      self._fire("ended");
    });
    on(this._ctx.onTimeUpdate, (self) => self._fire("timeupdate"));
    on(this._ctx.onSeeked, (self) => self._fire("seeked"));
    on(this._ctx.onWaiting, (self) => self._fire("waiting"));
    on(this._ctx.onError, (self, err) => {
      if (self._candidate !== null && self._readyState === 0) {
        const failed = self._candidate;
        failed.dispatchEvent(markTrusted(new Event("error")));
        if (self._candidate === failed) self._selectSource(failed);
        return;
      }
      self._paused = true;
      self._error = { code: MEDIA_ERR_SRC_NOT_SUPPORTED, message: String((err && (err.errMsg || err.message)) || err || "") };
      self._fire("error", { error: err });
    });

    // Release the native context when this wrapper is garbage-collected.
    if (_audioFinalizer) _audioFinalizer.register(this, { ctx: this._ctx, source: this._source }, this);
  }

  _fire(type, extra) {
    this.dispatchEvent(Object.assign(markTrusted(new Event(type)), extra));
  }

  // The runtime reports one event when a source can play; a media element reports the sequence that leads there.
  _canplay() {
    this._readyState = 4; // HAVE_ENOUGH_DATA
    for (const type of ["durationchange", "loadedmetadata", "loadeddata", "canplay", "canplaythrough"]) this._fire(type);
  }

  // `src` is the attribute (HTML 4.8.11.2): setting either loads it.
  set src(v) { setAttributeValue(this, "src", text(v)); }
  get src() { return attributeValue(this, "src") ?? ""; }
  get currentSrc() { return this._src; }

  _load(url) {
    this._readyState = 0;
    this._ended = false;
    this._error = null;
    this._src = url;
    const before = this._source.held;
    this._source.held = null;
    this._ctx.src = this._hostSource(url);
    if (before) releaseFile(before);
    if (url) Promise.resolve().then(() => this._fire("loadstart"));
  }

  // The resource selection of an element with no `src` (HTML 4.8.11.5): its first <source> child, after `last` when that one
  // failed, that has an address and a type it can play, if it says one.
  _selectSource(last = null) {
    const sources = this.childNodes.filter((child) => child.tagName === "SOURCE");
    this._candidate = null;
    for (const source of sources.slice(sources.indexOf(last) + 1)) {
      const url = attributeValue(source, "src");
      const type = attributeValue(source, "type");
      if (!url || (type && canPlayType(type) === "")) continue;
      this._candidate = source;
      this._load(url);
      return;
    }
    this._src = "";
  }

  // A <source> was put in it (element.js). The parser puts them in one by one, and a script may set what one says after: the
  // choice is made when the script that did it is done.
  _sourceInserted() {
    if (this._choosing || this._src || attributeValue(this, "src") !== null) return;
    this._choosing = true;
    Promise.resolve().then(() => {
      this._choosing = false;
      if (!this._src && attributeValue(this, "src") === null) this._selectSource();
    });
  }

  // What the runtime is given for a URL: the package file it names, without its query and with its escapes read, as every
  // other loader here names one; the bytes of a data: or an object URL as a file. One with none is given as it is, and
  // the runtime reports the error.
  _hostSource(url) {
    const within = withinPackage(url);
    const kind = kindOf(within);
    if (kind === "file") return packagePath(within);
    if (kind !== "data" && kind !== "blob") return within;
    const path = holdFile(within, () => {
      if (kind === "data") return decodeDataUrl(within)?.bytes;
      return resolveBlobURL(within)?._bytes;
    });
    if (path === null) return within;
    this._source.held = within;
    return path;
  }

  // Attributes (HTML 4.8.11): `src`, `preload`, `crossorigin` and the booleans `loop`, `autoplay` and `controls`, whose
  // presence is true, are the properties; `muted` sets the property as the element is made. Pac-Man (daleharvey/pacman)
  // loads each sound with setAttribute("src", ...) on an <audio> it makes.
  get loop() { return attributeValue(this, "loop") !== null; }
  set loop(v) { this.toggleAttribute("loop", !!v); }
  get autoplay() { return attributeValue(this, "autoplay") !== null; }
  set autoplay(v) { this.toggleAttribute("autoplay", !!v); }
  get controls() { return attributeValue(this, "controls") !== null; }
  set controls(v) { this.toggleAttribute("controls", !!v); }
  get defaultMuted() { return attributeValue(this, "muted") !== null; }
  set defaultMuted(v) { this.toggleAttribute("muted", !!v); }
  get preload() { return attributeValue(this, "preload") ?? "auto"; }
  set preload(v) { setAttributeValue(this, "preload", String(v)); }
  get crossOrigin() { return attributeValue(this, "crossorigin"); }
  set crossOrigin(v) {
    if (v === null || v === undefined) removeAttributeValue(this, "crossorigin");
    else setAttributeValue(this, "crossorigin", String(v));
  }

  setAttribute(name, value) {
    super.setAttribute(name, value);
    const key = String(name).toLowerCase();
    if (key === "src") {
      this._candidate = null;
      this._load(attributeValue(this, "src"));
    } else if (key === "loop" || key === "autoplay") this._ctx[key] = true;
    else if (key === "muted") this.muted = true;
  }

  removeAttribute(name) {
    super.removeAttribute(name);
    const key = String(name).toLowerCase();
    if (key === "loop" || key === "autoplay") this._ctx[key] = false;
  }

  // The runtime has no mute: a muted element plays at volume 0 and remembers the volume it had.
  set volume(v) {
    const volume = Number(v);
    if (!(volume >= 0 && volume <= 1)) throw new (globalThis.DOMException || DOMException)("The volume provided (" + v + ") is outside the range [0, 1].", "IndexSizeError");
    this._volume = volume;
    this._ctx.volume = this._muted ? 0 : volume;
    this._fire("volumechange");
  }
  get volume() { return this._volume; }

  set muted(v) {
    this._muted = !!v;
    this._ctx.volume = this._muted ? 0 : this._volume;
    this._fire("volumechange");
  }
  get muted() { return this._muted; }

  set playbackRate(v) { if ("playbackRate" in this._ctx) this._ctx.playbackRate = v; this._rate = v; this._fire("ratechange"); }
  get playbackRate() { return this._rate === undefined ? 1 : this._rate; }

  get currentTime() { return this._ctx.currentTime || 0; }
  set currentTime(v) { if (typeof this._ctx.seek === "function") this._ctx.seek(v); }
  get duration() { return this._readyState >= 1 ? this._ctx.duration || 0 : NaN; }
  // A media element is not paused from the moment play() is called, before anything has started: libraries check
  // `paused` right after `play()` to tell whether playback was refused (Howler reports "unable to start"). The runtime
  // reports the start as an event later, so the element tracks it itself.
  get paused() { return this._paused; }
  get ended() { return this._ended; }
  get error() { return this._error; }
  get readyState() { return this._readyState; }
  get networkState() { return this._src ? (this._readyState >= 4 ? 1 : 2) : 0; }

  canPlayType(type) { return canPlayType(type); }

  // HTMLMediaElement.play() returns a promise that settles when playback has started. InnerAudioContext reports the start
  // as an event, and a rejected play() (autoplay policy, bad source) as an error event.
  play() {
    if (!this._src) this._selectSource();
    this._ended = false;
    this._paused = false;
    this._ctx.play();
    return Promise.resolve();
  }
  pause() {
    this._paused = true;
    this._ctx.pause();
  }

  // Load again what is loaded, or failed to (HTML 4.8.11.5): a page that has its sounds in its markup listens for
  // `canplaythrough` when it gets to them and calls load() to hear it, however long ago they loaded. One still loading goes
  // on. The runtime loads a source when it changes.
  load() {
    if (!this._src) {
      this._selectSource();
      return;
    }
    if (this._readyState === 0 && this._error === null) return;
    this._paused = true;
    this._ctx.src = "";
    if (this._candidate !== null) this._selectSource();
    else this._load(this._src);
  }

  // The InnerAudioContext this element plays through: a MediaElementAudioSourceNode made from the element takes its sound
  // into the graph, and from then on it is heard only through the node (KAPLAY's music, Construct 3's).
  get [INNER_AUDIO_CONTEXT]() { return this._ctx; }

  // Not a standard HTMLMediaElement method, but exposed so callers can release
  // the native context deterministically instead of waiting for GC.
  destroy() {
    if (_audioFinalizer) _audioFinalizer.unregister(this);
    if (this._source.held) releaseFile(this._source.held);
    this._source.held = null;
    if (this._ctx && typeof this._ctx.destroy === "function") this._ctx.destroy();
  }
}
keepAttributeMethods(HTMLAudioElement.prototype);

/// `new Audio(src)`: the named constructor of HTMLAudioElement (HTML 4.8.9), which `class Sound extends Audio` extends too.
export default function Audio(src) {
  if (new.target === undefined) {
    throw new TypeError("Failed to construct 'Audio': Please use the 'new' operator, this DOM object constructor cannot be called as a function.");
  }
  const element = Reflect.construct(HTMLAudioElement, [], new.target);
  setAttributeValue(element, "preload", "auto");
  if (src !== undefined && src !== null && src !== "") element.src = src;
  return element;
}
Object.defineProperty(Audio, "prototype", { value: HTMLAudioElement.prototype, writable: false });
