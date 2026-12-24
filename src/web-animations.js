// Web Animations (level 1): an Animation plays an effect -- a KeyframeEffect, the values an element's properties go through --
// against the document's timeline. `element.animate()` makes one; the page's CSS animations and transitions are others
// (css-animations.js). What they give an element's properties the cascade reads through animated-values.js, and with it the
// layout, the composite and getComputedStyle.
//
// The timeline's time is the frame's. An animation started since the last frame is `pending`, at its first moment, until the
// next begins. A frame begins by moving the animations on and telling the page what they came to (`advance`, `sendEvents`,
// called by display.js); between frames nothing runs, and a value is worked out when it is asked for. An animation of an
// element a canvas is in needs a frame for each step; any other needs one only when it has something to tell (`nextWake`).
//
// Not done: `iterationComposite`, `composite: "accumulate"` (which adds), `pseudoElement`, scroll timelines.
import { provideAnimatedValues } from "./animated-values.js";
import { animationText, transformOf } from "./computed-style.js";
import { added, interpolation } from "./css-interpolate.js";
import { easingOf } from "./css-easing.js";
import { keyOf, nameOf, styleDeclaration } from "./css-style.js";
import DOMException from "./dom-exception.js";
import { markTrusted as asTrusted } from "./event-state.js";
import EventTarget from "./event-target.js";
import { isCanvas } from "./layout.js";
import { AnimationEvent, AnimationPlaybackEvent, TransitionEvent } from "./events.js";
import { reportException } from "./report.js";
import { cascadeVersion, declarationsOf, withBaseStyles } from "./style-sheets.js";

// ---- the timeline ---------------------------------------------------------------------------------------------------------

let now = null;
// Moves when anything an animation gives may have changed: its time, its effect, or the styles it starts from.
let clock = 0;
// And when what an effect's keyframes say has.
let changes = 0;
const wallClock = () => globalThis.performance.now();
// A page that asks for no frames still has a timeline that moves.
const LONGEST_FRAME = 50;

function timeNow() {
  const wall = wallClock();
  if (now === null || wall - now > LONGEST_FRAME) { now = wall; clock++; }
  return now;
}

export class AnimationTimeline {
  get currentTime() { return timeNow(); }
}
export class DocumentTimeline extends AnimationTimeline {}
export const documentTimeline = new DocumentTimeline();

/// Told that something started or changed: display.js then has a frame come.
let wake = () => {};
export function setAnimationWake(request) { wake = request; }

let styles = 0;
/// The styles animated values are worked out from have changed other than by the cascade's version.
export function animatedStylesChanged() { styles++; clock++; }

// ---- effects --------------------------------------------------------------------------------------------------------------

const FILLS = new Set(["none", "forwards", "backwards", "both", "auto"]);
const DIRECTIONS = new Set(["normal", "reverse", "alternate", "alternate-reverse"]);
const COMPOSITES = new Set(["replace", "add", "accumulate", "auto"]);
const INITIAL_TIMING = { delay: 0, endDelay: 0, fill: "auto", iterationStart: 0, iterations: 1, duration: "auto", direction: "normal", easing: "linear" };

function timingWith(timing, given, where) {
  const refuse = (message) => { throw new TypeError(`Failed to execute '${where}': ${message}`); };
  const out = { ...timing };
  const options = typeof given === "number" ? { duration: given } : given ?? {};
  for (const key of Object.keys(INITIAL_TIMING)) if (options[key] !== undefined) out[key] = options[key];
  for (const key of ["delay", "endDelay", "iterationStart", "iterations"]) out[key] = Number(out[key]);
  if (out.duration !== "auto") {
    out.duration = Number(out.duration);
    if (!(out.duration >= 0)) refuse("duration must be non-negative or auto.");
  }
  if (!Number.isFinite(out.delay) || !Number.isFinite(out.endDelay)) refuse("The provided double value is non-finite.");
  if (!(out.iterationStart >= 0) || !Number.isFinite(out.iterationStart)) refuse("iterationStart must be non-negative.");
  if (!(out.iterations >= 0)) refuse("iterationCount must be non-negative.");
  if (!FILLS.has(out.fill)) refuse(`The provided value '${out.fill}' is not a valid enum value of type FillMode.`);
  if (!DIRECTIONS.has(out.direction)) refuse(`The provided value '${out.direction}' is not a valid enum value of type PlaybackDirection.`);
  out.easing = String(out.easing).trim();
  if (easingOf(out.easing) === null) refuse(`'${out.easing}' is not a valid value for easing`);
  return out;
}

const lengthOf = (timing) => (timing.duration === "auto" ? 0 : timing.duration);
const activeLength = (timing) => (lengthOf(timing) === 0 || timing.iterations === 0 ? 0 : lengthOf(timing) * timing.iterations);
const endOf = (timing) => Math.max(0, timing.delay + activeLength(timing) + timing.endDelay);

/// Where an effect of `timing` is at `time` (Web Animations 4.5-4.10): its `phase`, the `iteration` it is in, and how far
/// through it its values are, `progress`, null where it gives none.
export function progressAt(timing, time, rate = 1) {
  if (time === null) return { phase: "idle", iteration: null, progress: null, before: false };
  const { delay, iterationStart, iterations, direction, fill } = timing;
  const active = activeLength(timing);
  const end = endOf(timing);
  const activeStart = Math.max(0, Math.min(delay, end));
  const activeEnd = Math.max(0, Math.min(delay + active, end));
  const phase = time < activeStart || (rate < 0 && time === activeStart) ? "before" : time > activeEnd || (rate >= 0 && time === activeEnd) ? "after" : "active";
  let through;
  if (phase === "active") through = time - delay;
  else if (phase === "before" ? fill === "backwards" || fill === "both" : fill === "forwards" || fill === "both") {
    through = phase === "before" ? Math.max(time - delay, 0) : Math.max(Math.min(time - delay, active), 0);
  } else return { phase, iteration: null, progress: null, before: phase === "before" };
  const length = lengthOf(timing);
  const overall = (length === 0 ? (phase === "before" ? 0 : iterations) : through / length) + iterationStart;
  let simple = overall === Infinity ? iterationStart % 1 : overall % 1;
  if (simple === 0 && (phase === "active" || phase === "after") && through === active && iterations !== 0) simple = 1;
  const iteration = phase === "after" && iterations === Infinity ? Infinity : simple === 1 ? Math.floor(overall) - 1 : Math.floor(overall);
  const turned = direction === "reverse" || (direction !== "normal" && (iteration === Infinity ? 0 : iteration + (direction === "alternate-reverse" ? 1 : 0)) % 2 === 1);
  const before = (phase === "before" && !turned) || (phase === "after" && turned);
  return { phase, iteration, progress: easingOf(timing.easing)(turned ? 1 - simple : simple, before), before };
}

export class AnimationEffect {
  #timing;
  static { timingOf = (effect) => effect.#timing; setTiming = (effect, timing) => { effect.#timing = timing; clock++; }; }

  constructor(timing) { this.#timing = timing; }

  getTiming() { return { ...this.#timing }; }

  getComputedTiming() {
    const timing = this.#timing;
    const animation = owners.get(this);
    const localTime = animation ? animation.currentTime : null;
    const { progress, iteration } = progressAt(timing, localTime, animation ? animation.playbackRate : 1);
    return {
      ...timing, fill: timing.fill === "auto" ? "none" : timing.fill, duration: lengthOf(timing),
      activeDuration: activeLength(timing), currentIteration: iteration, endTime: endOf(timing), localTime, progress,
    };
  }

  updateTiming(timing = {}) {
    this.#timing = timingWith(this.#timing, timing, "updateTiming' on 'AnimationEffect");
    clock++;
    owners.get(this)?._changed();
  }
}
var timingOf, setTiming;
const owners = new WeakMap();   // effect -> its Animation

// [{ offset, easing, composite, values: Map(property -> text) }] of what a page gives: a list of keyframes, or one object of
// lists.
function keyframesOf(given, where) {
  if (resolved.has(given)) return given;
  if (given === null || given === undefined) return [];
  if (typeof given !== "object") throw new TypeError(`Failed to execute '${where}': The provided value is not of type 'object'.`);
  const refuse = (message) => { throw new TypeError(`Failed to execute '${where}': ${message}`); };
  let frames;
  const NOT_VALUES = new Set(["offset", "easing", "composite"]);
  const property = (name) => (name === "cssFloat" || name === "cssOffset" ? name.slice(3).toLowerCase() : name.startsWith("--") ? name : keyOf(nameOf(name)));
  const valuesOf = (pairs) => {
    const values = new Map();
    for (const [name, value] of pairs) {
      const key = property(name);
      if (!name.startsWith("--") && !(key in PROPERTY_NAMES)) continue;
      for (const each of declarationsOf(`${nameOf(key)}: ${value}`)) values.set(each.key, each.value);
    }
    return values;
  };
  if (typeof given[Symbol.iterator] === "function") {
    frames = Array.from(given, (frame) => {
      if (frame !== null && frame !== undefined && typeof frame !== "object") refuse("Keyframes must be objects.");
      const { offset = null, easing = "linear", composite = "auto" } = frame ?? {};
      return { offset, easing, composite, values: valuesOf(Object.entries(frame ?? {}).filter(([name, value]) => !NOT_VALUES.has(name) && value !== undefined)) };
    });
  } else {
    const listed = (value) => (value !== null && typeof value === "object" && typeof value[Symbol.iterator] === "function" ? [...value] : [value]);
    const byOffset = new Map();
    for (const [name, value] of Object.entries(given)) {
      if (NOT_VALUES.has(name) || value === undefined) continue;
      const values = listed(value);
      values.forEach((one, i) => {
        const at = values.length === 1 ? 1 : i / (values.length - 1);
        if (!byOffset.has(at)) byOffset.set(at, []);
        byOffset.get(at).push([name, one]);
      });
    }
    const [offsets, easings, composites] = ["offset", "easing", "composite"].map((name) => (given[name] === undefined ? [] : listed(given[name])));
    frames = [...byOffset].sort(([a], [b]) => a - b).map(([, pairs], i) => ({
      offset: offsets[i] ?? null,
      easing: easings.length > 0 ? easings[i % easings.length] : "linear",
      composite: composites.length > 0 ? composites[i % composites.length] : "auto",
      values: valuesOf(pairs),
    }));
  }
  let last = 0;
  for (const frame of frames) {
    if (frame.offset !== null) {
      frame.offset = Number(frame.offset);
      if (!(frame.offset >= 0 && frame.offset <= 1)) refuse("Offsets must be null or in the range [0,1].");
      if (frame.offset < last) refuse("Offsets must be monotonically non-decreasing.");
      last = frame.offset;
    }
    frame.easing = String(frame.easing).trim();
    if (easingOf(frame.easing) === null) refuse(`'${frame.easing}' is not a valid value for easing`);
    if (!COMPOSITES.has(frame.composite)) refuse(`The provided value '${frame.composite}' is not a valid enum value of type CompositeOperationOrAuto.`);
  }
  return frames;
}
const PROPERTY_NAMES = styleDeclaration();

/// The keyframes of an @keyframes rule, the ones at one place together, each eased by `easing` where it does not say.
export function keyframesFrom(rule, easing) {
  const byPlace = new Map();
  for (const { _places, style } of rule._rules) {
    for (const place of _places) {
      const frame = byPlace.get(place) ?? { offset: place / 100, easing, composite: "auto", values: new Map() };
      byPlace.set(place, frame);
      for (const { key, value } of declarationsOf(style.cssText)) {
        if (/^(?:animation|transition)/.test(key)) {
          if (key === "animationTimingFunction" && easingOf(value) !== null) frame.easing = value;
          continue;
        }
        frame.values.delete(key);
        frame.values.set(key, value);
      }
    }
  }
  return RESOLVED([...byPlace.values()].sort((a, b) => a.offset - b.offset));
}
// Marks keyframes that are as an effect keeps them already.
const resolved = new WeakSet();
const RESOLVED = (frames) => { resolved.add(frames); return frames; };

// Each keyframe's place: its own, or evenly between those that have one.
function placed(frames) {
  const at = frames.map((frame) => frame.offset);
  if (at.length > 0) { at[at.length - 1] ??= 1; if (at.length > 1) at[0] ??= 0; }
  for (let i = 1; i < at.length; i++) {
    if (at[i] !== null) continue;
    let next = i;
    while (at[next] === null) next++;
    for (let k = i, from = at[i - 1]; k < next; k++) at[k] = from + ((at[next] - from) * (k - i + 1)) / (next - i + 1);
  }
  return at;
}

export class KeyframeEffect extends AnimationEffect {
  #target;
  #frames;
  #places;
  #composite;
  #tracks = null;   // property -> [{ at, easing, composite, text }], in order, from 0 to 1
  #worked = null;   // what lies between those, while the styles they are of are the same
  static { targetOf = (effect) => effect.#target; giveValues = (effect, values, time, rate) => effect.#give(values, time, rate);
    setFrames = (effect, frames) => effect.#setFrames(frames); }

  constructor(target, keyframes, options) {
    super(timingWith(INITIAL_TIMING, options, "constructor' on 'KeyframeEffect"));
    this.#target = target ?? null;
    this.#composite = options !== null && typeof options === "object" && options.composite !== undefined ? options.composite : "replace";
    this.#setFrames(keyframesOf(keyframes, "constructor' on 'KeyframeEffect"));
  }

  get target() { return this.#target; }
  set target(value) {
    const animation = owners.get(this);
    animation?._leave();
    this.#target = value ?? null;
    this.#worked = null;
    animation?._changed();
  }
  get pseudoElement() { return null; }
  get composite() { return this.#composite; }
  set composite(value) { if (COMPOSITES.has(value) && value !== "auto") { this.#composite = value; changes++; clock++; } }

  getKeyframes() {
    return this.#frames.map(({ offset, easing, composite, values }, i) => ({
      offset, computedOffset: this.#places[i], easing, composite,
      ...Object.fromEntries([...values].map(([key, text]) => [key === "float" ? "cssFloat" : key, text])),
    }));
  }

  setKeyframes(keyframes) { this.#setFrames(keyframesOf(keyframes, "setKeyframes' on 'KeyframeEffect")); }

  get _properties() { return this.#tracks.keys(); }

  #setFrames(frames) {
    this.#frames = frames;
    this.#places = placed(frames);
    this.#tracks = new Map();
    frames.forEach(({ easing, composite, values }, i) => {
      for (const [key, text] of values) {
        if (!this.#tracks.has(key)) this.#tracks.set(key, []);
        this.#tracks.get(key).push({ at: this.#places[i], easing, composite, text });
      }
    });
    for (const track of this.#tracks.values()) {
      // What a keyframe at an end does not say is what the element has without the animation.
      if (track[0].at !== 0) track.unshift({ at: 0, easing: "linear", composite: "auto", text: null });
      if (track[track.length - 1].at !== 1) track.push({ at: 1, easing: "linear", composite: "auto", text: null });
    }
    this.#worked = null;
    changes++;
    clock++;
    owners.get(this)?._changed();
  }

  // Puts what the effect gives at `time` in `values`, over what is there.
  #give(values, time, rate) {
    const { progress, before } = progressAt(timingOf(this), time, rate);
    if (progress === null || this.#tracks.size === 0) return;
    const version = `${cascadeVersion()}|${styles}`;
    if (this.#worked === null || this.#worked.version !== version) this.#worked = { version, segments: new Map() };
    for (const [key, track] of this.#tracks) {
      // The segment: the last keyframe the progress has come to, an earlier or later progress being of the first or last.
      let i = track.findLastIndex((frame) => frame.at <= progress);
      i = progress < 0 ? track.findLastIndex((frame) => frame.at === 0) : Math.min(i, track.length - 1);
      if (i >= track.length - 1) i = progress > 1 ? Math.max(0, track.findIndex((frame) => frame.at === 1) - 1) : track.length - 1;
      const text = i === track.length - 1 ? this.#text(track[i], key, values) : this.#between(track, i, key, values, progress, before);
      values.set(key, { text, transition: owners.get(this) instanceof CSSTransition });
    }
  }

  // A keyframe's own value as it computes on the target.
  #text(frame, key, values) {
    const under = () => values.get(key)?.text ?? withBaseStyles(() => animationText(this.#target, key, null));
    if (frame.text === null) return under();
    const composite = frame.composite === "auto" ? this.#composite : frame.composite;
    const text = withBaseStyles(() => animationText(this.#target, key, frame.text));
    return composite === "replace" ? text : added(key, under(), text);
  }

  #between(track, i, key, values, progress, before) {
    const [from, to] = [track[i], track[i + 1]];
    const own = `${key}|${i}`;
    const stands = !values.has(key);   // nothing under it that moves
    let between = stands ? this.#worked.segments.get(own) : undefined;
    if (between === undefined) {
      const [a, b] = [this.#text(from, key, values), this.#text(to, key, values)];
      const part = a === b ? null : interpolation(key, a, b, (transform) => withBaseStyles(() => transformOf(this.#target, transform)));
      between = a === b ? () => a : part ?? ((p) => (p < 0.5 ? a : b));
      if (stands) this.#worked.segments.set(own, between);
    }
    const p = (progress - from.at) / (to.at - from.at);
    return between(easingOf(from.easing)(p, before));
  }
}
var targetOf, giveValues, setFrames;

// ---- animations -----------------------------------------------------------------------------------------------------------

let made = 0;
const playing = new Set();          // the animations a frame moves on
const stacks = new Map();           // element -> its animations that give it values or will, in the order they are laid on it
const samples = new Map();          // element -> { clock, key, values }
const outbox = [];                  // { event, target, animation }: what the next frame tells

const order = (a, b) => a._rank - b._rank || a._order - b._order || a._made - b._made;
const later = () => { let settle; const promise = new Promise((resolve, reject) => { settle = { resolve, reject }; }); promise.catch(() => {}); return { promise, ...settle, done: false }; };

export class Animation extends EventTarget {
  #effect = null;
  #timeline;
  #start = null;
  #hold = null;
  #rate = 1;
  #nextRate = null;
  #pending = null;    // "play" or "pause"
  #ready = null;
  #finished = later();
  #replaceState = "active";
  #handlers = new Map();
  #id = "";

  constructor(effect = null, timeline = documentTimeline) {
    super();
    for (const [name, value] of [["_made", made++], ["_order", 0], ["_rank", 2], ["_told", { phase: "idle", iteration: null }]]) {
      Object.defineProperty(this, name, { value, writable: true });
    }
    Object.defineProperty(this, "_listeners", { value: this._listeners, writable: true });
    this.#timeline = timeline;
    this.effect = effect;
  }

  get id() { return this.#id; }
  set id(value) { this.#id = String(value); }
  get timeline() { return this.#timeline; }
  set timeline(value) { this.#timeline = value; }
  get effect() { return this.#effect; }
  set effect(effect) {
    if (effect === this.#effect) return;
    this._leave();
    if (this.#effect !== null) owners.delete(this.#effect);
    if (effect !== null) {
      const other = owners.get(effect);
      if (other) other.effect = null;
      owners.set(effect, this);
    }
    this.#effect = effect;
    this._changed();
  }

  get #end() { return this.#effect === null ? 0 : endOf(timingOf(this.#effect)); }
  #now() {
    if (this.#hold !== null) return this.#hold;
    return this.#start === null || this.#timeline === null ? null : (timeNow() - this.#start) * this.#rate;
  }

  get currentTime() { return this.#now(); }
  set currentTime(value) {
    if (value === null) {
      if (this.#now() !== null) throw new TypeError("Failed to set the 'currentTime' property on 'Animation': currentTime may not be changed from resolved to unresolved");
      return;
    }
    const time = Number(value);
    if (!Number.isFinite(time)) throw new TypeError("Failed to set the 'currentTime' property on 'Animation': The provided double value is non-finite.");
    this.#seek(time);
    if (this.#pending === "pause") { this.#hold = time; this.#start = null; this.#settleReady(); }
    this.#update(true);
  }
  #seek(time) {
    if (this.#hold !== null || this.#start === null || this.#rate === 0 || this.#timeline === null) this.#hold = time;
    else this.#start = timeNow() - time / this.#rate;
  }

  get startTime() { return this.#start; }
  set startTime(value) {
    const time = value === null ? null : Number(value);
    const current = this.#now();
    this.#applyRate();
    this.#start = time;
    this.#hold = time === null ? current : this.#rate === 0 ? current : null;
    this.#settleReady();
    this.#update(true);
  }

  get playbackRate() { return this.#rate; }
  set playbackRate(value) {
    const rate = Number(value);
    if (!Number.isFinite(rate)) throw new TypeError("Failed to set the 'playbackRate' property on 'Animation': The provided double value is non-finite.");
    this.#nextRate = null;
    const time = this.#now();
    this.#rate = rate;
    if (time !== null) { this.#seek(time); this.#update(true); }
  }
  #applyRate() { if (this.#nextRate !== null) { this.#rate = this.#nextRate; this.#nextRate = null; } }

  updatePlaybackRate(value) {
    const rate = Number(value);
    if (!Number.isFinite(rate)) throw new TypeError("Failed to execute 'updatePlaybackRate' on 'Animation': The provided double value is non-finite.");
    const state = this.playState;
    this.#nextRate = rate;
    if (this.#pending !== null) return;
    if (state === "running") { this.#wait("play"); return; }
    const time = this.#now();
    this.#applyRate();
    if (state === "finished" && this.#rate !== 0) { this.#start = timeNow() - time / this.#rate; this.#hold = null; }
    this.#update(false);
  }

  get pending() { return this.#pending !== null; }
  get replaceState() { return this.#replaceState; }
  get playState() {
    const time = this.#now();
    if (time === null && this.#pending === null) return "idle";
    if (this.#pending === "pause" || (this.#start === null && this.#pending !== "play")) return "paused";
    const rate = this.#nextRate ?? this.#rate;
    if (time !== null && ((rate > 0 && time >= this.#end) || (rate < 0 && time <= 0))) return "finished";
    return "running";
  }

  get ready() {
    if (this.#ready === null) { this.#ready = later(); if (this.#pending === null) { this.#ready.done = true; this.#ready.resolve(this); } }
    return this.#ready.promise;
  }
  get finished() { return this.#finished.promise; }

  #wait(what) {
    if (this.#pending === null && (this.#ready === null || this.#ready.done)) this.#ready = later();
    this.#pending = what;
    this._changed();
  }
  #settleReady() {
    this.#pending = null;
    if (this.#ready !== null && !this.#ready.done) { this.#ready.done = true; this.#ready.resolve(this); }
  }

  play() { this.#play(true); }
  #play(rewind) {
    const rate = this.#nextRate ?? this.#rate;
    const time = this.#now();
    let seek = null;
    if (rewind && rate >= 0 && (time === null || time < 0 || time >= this.#end)) seek = 0;
    else if (rewind && rate < 0 && (time === null || time <= 0 || time > this.#end)) {
      if (this.#end === Infinity) throw new DOMException("Failed to execute 'play' on 'Animation': Cannot play reversed Animation with infinite target effect end.", "InvalidStateError");
      seek = this.#end;
    } else if (time === null) seek = 0;
    if (seek !== null) { this.#start = null; this.#hold = seek; } else if (this.#hold === null && this.#pending !== "pause" && this.#nextRate === null) return;
    else if (this.#hold !== null) this.#start = null;
    this.#wait("play");
    this.#update(false);
  }

  pause() {
    if (this.#pending === "pause" || this.playState === "paused") return;
    let time = this.#now();
    if (time === null) {
      if (this.#rate < 0 && this.#end === Infinity) throw new DOMException("Failed to execute 'pause' on 'Animation': Cannot play reversed Animation with infinite target effect end.", "InvalidStateError");
      time = this.#rate >= 0 ? 0 : this.#end;
    }
    this.#hold = time;
    this.#start = null;
    this.#wait("pause");
    this.#update(false);
  }

  reverse() {
    const rate = this.#nextRate;
    this.#nextRate = -(rate ?? this.#rate);
    try { this.#play(true); } catch (error) { this.#nextRate = rate; throw error; }
  }

  finish() {
    this.#applyRate();
    if (this.#rate === 0 || (this.#rate > 0 && this.#end === Infinity)) {
      throw new DOMException("Failed to execute 'finish' on 'Animation': Cannot finish Animation with an infinite target effect end.", "InvalidStateError");
    }
    const limit = this.#rate > 0 ? this.#end : 0;
    this.#hold = null;
    this.#start = timeNow() - limit / this.#rate;
    this.#settleReady();
    this.#update(true);
  }

  cancel() {
    if (this.playState !== "idle") {
      if (this.#pending !== null) {
        this.#pending = null;
        this.#applyRate();
        if (this.#ready !== null && !this.#ready.done) { this.#ready.done = true; this.#ready.reject(aborted()); }
        this.#ready = null;
      }
      if (!this.#finished.done) this.#finished.reject(aborted());
      this.#finished = later();
      this.#tell("cancel", null);
    }
    this.#hold = this.#start = null;
    this._changed();
  }

  persist() { this.#replaceState = "persisted"; this._changed(); }

  commitStyles() {
    const target = this.#effect && targetOf(this.#effect);
    if (!target) return;
    const values = new Map();
    giveValues(this.#effect, values, this.#now(), this.#rate);
    for (const [key, { text }] of values) target.style.setProperty(nameOf(key), text);
  }

  // Brings what depends on the time up to it: whether it has finished, and whether it has values to give (4.4.13).
  #update(seeked) {
    let time = this.#now();
    if (time !== null && this.#start !== null && this.#pending === null) {
      if (this.#rate > 0 && time >= this.#end) this.#hold = seeked ? time : this.#end;
      else if (this.#rate < 0 && time <= 0) this.#hold = seeked ? time : 0;
      else if (this.#rate !== 0) {
        if (seeked && this.#hold !== null) this.#start = timeNow() - this.#hold / this.#rate;
        this.#hold = null;
      }
      time = this.#now();
    }
    if (this.playState === "finished") {
      if (!this.#finished.done) {
        this.#finished.done = true;
        this.#finished.resolve(this);
        this.#tell("finish", time);
      }
    } else if (this.#finished.done) {
      this.#finished = later();
    }
    this._changed();
  }

  #tell(type, currentTime) {
    outbox.push({ target: this, animation: this, event: () => new AnimationPlaybackEvent(type, { currentTime, timelineTime: timeNow() }) });
    wake();
  }

  // A frame begins.
  _advance() {
    if (this.#pending !== null) {
      if (this.#pending === "play") {
        const time = this.#hold ?? (this.#start === null ? 0 : (timeNow() - this.#start) * this.#rate);
        this.#applyRate();
        if (this.#rate === 0) { this.#hold = time; this.#start = timeNow(); } else { this.#start = timeNow() - time / this.#rate; this.#hold = null; }
      } else {
        this.#applyRate();
      }
      this.#settleReady();
    }
    this.#update(false);
  }

  get _state() {
    const effect = this.#effect;
    return effect === null ? { phase: "idle", iteration: null, progress: null } : progressAt(timingOf(effect), this.#now(), this.#rate);
  }

  // Whether it is laid on its element: it gives it a value, or will unless it is changed.
  get _relevant() {
    if (this.#replaceState === "removed") return false;
    const { phase, progress } = this._state;
    if (phase === "idle") return false;
    return progress !== null || phase === "active" || (this.playState !== "finished" && (phase === "before") === (this.#rate >= 0));
  }

  _leave() {
    playing.delete(this);
    const target = this.#effect && targetOf(this.#effect);
    const stack = target && stacks.get(target);
    if (!stack) return;
    const at = stack.indexOf(this);
    if (at >= 0) stack.splice(at, 1);
    if (stack.length === 0) { stacks.delete(target); samples.delete(target); }
    clock++;
  }

  _changed() {
    clock++;
    const target = this.#effect && targetOf(this.#effect);
    if (target) {
      const stack = stacks.get(target);
      const at = stack ? stack.indexOf(this) : -1;
      if (this._relevant) {
        if (at < 0) { if (stack) { stack.push(this); stack.sort(order); } else stacks.set(target, [this]); }
      } else if (at >= 0) {
        stack.splice(at, 1);
        if (stack.length === 0) { stacks.delete(target); samples.delete(target); }
      }
    }
    // One that waits, moves, or has something to tell goes on.
    const moves = this.#pending !== null || this.playState === "running" || (this._rank < 2 && this._state.phase !== this._told.phase);
    if (moves) { if (!playing.has(this)) { playing.add(this); wake(); } } else playing.delete(this);
  }

  // When it next has something of its own to do, on the timeline: a phase to go to, an iteration to begin, its end.
  get _next() {
    if (this.#pending !== null || (this._rank < 2 && this._state.phase !== this._told.phase)) return 0;
    if (this.#start === null || this.#rate === 0 || this.#effect === null) return Infinity;
    const timing = timingOf(this.#effect);
    const time = this.#now();
    const marks = [timing.delay, timing.delay + activeLength(timing), this.#end, 0];
    const length = lengthOf(timing);
    if (this._rank < 2 && length > 0 && this._state.phase === "active") {
      const through = Math.floor((time - timing.delay) / length + 1e-6);
      marks.push(timing.delay + (through + 1) * length, timing.delay + through * length);
    }
    const ahead = marks.filter((mark) => (this.#rate > 0 ? mark > time : mark < time)).map((mark) => (mark - time) / this.#rate);
    return timeNow() + Math.min(...ahead);
  }

  // One finished that later ones have covered is let go (Web Animations 5.5).
  _replace() {
    if (this.#replaceState !== "active" || this._rank < 2 || this.playState !== "finished") return;
    const target = this.#effect && targetOf(this.#effect);
    const stack = target && stacks.get(target);
    if (!stack) return;
    const above = stack.slice(stack.indexOf(this) + 1).filter((other) => other.playState === "finished" && other._state.progress !== null);
    if (![...this.#effect._properties].every((key) => above.some((other) => [...other.effect._properties].includes(key)))) return;
    this.#replaceState = "removed";
    this.#tell("remove", this.#now());
    this._changed();
  }

  _handler(type, value) {
    if (value === undefined) return this.#handlers.get(type)?.fn ?? null;
    let held = this.#handlers.get(type);
    const fn = typeof value === "function" ? value : null;
    if (held === undefined) {
      if (fn === null) return null;
      held = { fn: null };
      this.#handlers.set(type, held);
      this.addEventListener(type, (event) => held.fn?.call(this, event));
    }
    held.fn = fn;
    return fn;
  }
}
for (const type of ["finish", "cancel", "remove"]) {
  Object.defineProperty(Animation.prototype, `on${type}`, {
    get() { return this._handler(type); }, set(value) { this._handler(type, value ?? null); }, enumerable: true, configurable: true,
  });
}
const aborted = () => new DOMException("The user aborted a request.", "AbortError");

// ---- CSS's animations and transitions as Animations -------------------------------------------------------------------------

/// One an element's `animation-name` runs, `name`; `order` is its place among the element's.
export class CSSAnimation extends Animation {
  #name;
  constructor(target, name, keyframes, timing, place) {
    super(new KeyframeEffect(target, keyframes, timing));
    this.#name = name;
    this._rank = 1;
    this._order = place;
  }
  get animationName() { return this.#name; }
  get _event() { return (type, elapsed) => new AnimationEvent(type, { bubbles: true, cancelable: true, animationName: this.#name, elapsedTime: elapsed / 1000 }); }
}

/// One of a property's changes from one value to another.
export class CSSTransition extends Animation {
  #property;
  constructor(target, property, from, to, timing) {
    super(new KeyframeEffect(target, null, { ...timing, easing: "linear", fill: "backwards" }));
    setFrames(this.effect, [[from, timing.easing], [to, "linear"]].map(([text, easing], offset) => ({ offset, easing, composite: "auto", values: new Map([[property, text]]) })));
    this.#property = property;
    this._rank = 0;
  }
  get transitionProperty() { return nameOf(this.#property); }
  get _event() { return (type, elapsed) => new TransitionEvent(type, { bubbles: true, cancelable: true, propertyName: nameOf(this.#property), elapsedTime: elapsed / 1000 }); }
}

// What it has come to since it was last told of (CSS Animations 2, 4.2; CSS Transitions 2, 6).
function tellOf(animation) {
  const { phase, iteration } = animation._state;
  const was = animation._told;
  if (phase === was.phase && iteration === was.iteration) return;
  animation._told = { phase, iteration };
  const timing = timingOf(animation.effect);
  const active = activeLength(timing);
  const started = Math.max(Math.min(-timing.delay, active), 0);
  const ended = Math.max(Math.min(endOf(timing) - timing.delay, active), 0);
  const kind = animation instanceof CSSTransition ? "transition" : "animation";
  const [from, to] = [was.phase, phase];
  const say = (what, elapsed) => {
    const make = animation._event;
    outbox.push({ target: targetOf(animation.effect), animation, event: () => make(`${kind}${what}`, elapsed) });
  };
  if (to === "idle") { if (from !== "after") say("cancel", was.elapsed ?? 0); return; }
  if (from === "idle" && kind === "transition") say("run", started);
  if (from === "idle" || from === "before") {
    if (to === "active" || to === "after") say("start", started);
    if (to === "after") say("end", ended);
  } else if (from === "active") {
    if (to === "before") say("end", 0);
    else if (to === "after") say("end", ended);
    else if (kind === "animation") say("iteration", (iteration - timing.iterationStart) * lengthOf(timing));
  } else if (to === "active") say("start", ended);
  else { say("start", ended); say("end", 0); }
}

/// What `animation` gives `property` now, undefined where it gives nothing.
export function valueOf(animation, property) {
  const values = new Map();
  giveValues(animation.effect, values, animation.currentTime, animation.playbackRate);
  return values.get(property)?.text;
}

/// Ends one an element's style no longer has: it is told of as cancelled.
export function cancelStyleAnimation(animation) {
  const timing = timingOf(animation.effect);
  animation._told.elapsed = Math.max(0, Math.min((animation.currentTime ?? 0) - timing.delay, activeLength(timing)));
  animation.cancel();
  tellOf(animation);
  if (outbox.length > 0) wake();
}

// ---- frames ---------------------------------------------------------------------------------------------------------------

/// Whether a frame has animations to move on or events to send.
export const animationsWaiting = () => playing.size > 0 || outbox.length > 0;

/// A frame of time `time` begins: each animation is where it is then.
export function advance(time) {
  if (now === null || time > now) now = time;
  clock++;
  for (const animation of [...playing]) {
    animation._advance();
    if (animation._rank < 2) tellOf(animation);
    animation._changed();
    if (animation.playState === "finished") for (const other of stacks.get(targetOf(animation.effect)) ?? []) other._replace();
  }
}

/// Sends what the animations have to tell, in the animations' order, as Chromium does.
export function sendEvents() {
  if (outbox.length === 0) return;
  const due = outbox.splice(0).map((entry, i) => ({ ...entry, i }));
  due.sort((a, b) => order(a.animation, b.animation) || a.i - b.i);
  for (const { target, event } of due) {
    try {
      target.dispatchEvent(asTrusted(event()));
    } catch (error) {
      reportException(error);
    }
  }
}

const holdsCanvas = new WeakMap();   // element -> { version, holds }
function showsCanvas(element) {
  if (!element || !element.isConnected) return false;
  const version = cascadeVersion();
  const kept = holdsCanvas.get(element);
  if (kept && kept.version === version) return kept.holds;
  const holds = isCanvas(element) || (typeof element.querySelector === "function" && element.querySelector("canvas") !== null);
  holdsCanvas.set(element, { version, holds });
  return holds;
}

/// When the animations next need a frame, in ms from now: 0 for the next one, null where none is needed.
export function nextWake() {
  if (outbox.length > 0) return 0;
  let next = Infinity;
  for (const animation of playing) {
    const at = animation._next;
    if (at === 0) return 0;
    if (animation._state.phase === "active" && animation.playState === "running" && showsCanvas(targetOf(animation.effect))) return 0;
    next = Math.min(next, at);
  }
  return next === Infinity ? null : Math.max(0, next - timeNow());
}

// ---- what they give an element ----------------------------------------------------------------------------------------------

provideAnimatedValues((element) => {
  if (stacks.size === 0) return null;
  const stack = stacks.get(element);
  if (stack === undefined) return null;
  timeNow();
  const kept = samples.get(element);
  if (kept !== undefined && kept.clock === clock) return kept.values;
  // The same places in the same styles are the same values, and the same Map: what is kept of a layout stands.
  const key = `${cascadeVersion()}|${styles}|${stack.map((animation) => `${animation._made}:${animation._state.progress}:${animation.effect.composite}`).join()}`;
  if (kept !== undefined && kept.key === key && kept.effects === changes) { kept.clock = clock; return kept.values; }
  const values = new Map();
  samples.set(element, { clock, key, effects: changes, values: null }); // its own values are asked for in finding them
  for (const animation of stack) giveValues(animation.effect, values, animation.currentTime, animation.playbackRate);
  const sample = { clock, key, effects: changes, values: values.size > 0 ? values : null };
  samples.set(element, sample);
  return sample.values;
});

/// The animations that have, or will have, a part in how `element` looks.
export const animationsOf = (element) => [...(stacks.get(element) ?? [])].filter((animation) => animation.playState !== "finished" || animation._state.progress !== null);
/// Every element's.
export const allAnimations = () => [...stacks.values()].flat().filter((animation) => targetOf(animation.effect).isConnected).sort(order);

/// `element.animate(keyframes, options)`.
export function animate(element, keyframes, options) {
  const frames = keyframesOf(keyframes, "animate' on 'Element");
  const effect = new KeyframeEffect(element, null, timingWith(INITIAL_TIMING, options, "animate' on 'Element"));
  setFrames(effect, frames);
  if (options !== null && typeof options === "object" && options.composite !== undefined) effect.composite = options.composite;
  const animation = new Animation(effect, options !== null && typeof options === "object" && options.timeline !== undefined ? options.timeline : documentTimeline);
  if (options !== null && typeof options === "object" && options.id !== undefined) animation.id = options.id;
  animation.play();
  return animation;
}
