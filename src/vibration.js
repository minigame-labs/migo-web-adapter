// `navigator.vibrate(pattern)` (Vibration API), on the platform's vibrations. Thirty-five js13k games call it, half of
// them without asking whether it is there -- `navigator.vibrate(50)` when the player is hit -- and a missing method made
// that moment a TypeError.
//
// As Chromium has it:
// - the pattern is a duration or a list of durations, alternately on and off, each converted as a WebIDL unsigned long;
//   a list longer than 99 entries is cut to 99, and a duration over 10 s is 10 s;
// - it answers false, vibrating nothing, while the page is hidden or until the player has interacted with it (sticky
//   activation, user-activation.js); otherwise true;
// - a call cancels the pattern still running, and one of nothing but zeros (`vibrate(0)`, `vibrate([])`) only cancels.
//
// The platform has two vibrations, a short tick and a long buzz of 400 ms (`migo.vibrateShort`, `migo.vibrateLong`),
// not one of any length: a pulse of 400 ms or more is long buzzes back to back, what is left of it under 400 ms a tick,
// and a pulse under 400 ms one tick, `light` under 30 ms, `medium` under 100 ms, else `heavy`. The pauses are kept.

import { hasStickyActivation } from "./user-activation.js";

const MAX_LENGTH = 99; // Chromium's kVibrationPatternLengthMax
const MAX_DURATION = 10000; // Chromium's kVibrationDurationMsMax
const LONG = 400; // the platform's long vibration

// WebIDL's unsigned long: ToNumber (a Symbol throws), then NaN and the infinities 0, else truncated modulo 2^32.
function unsignedLong(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const t = Math.trunc(n);
  return ((t % 4294967296) + 4294967296) % 4294967296;
}

// `(unsigned long or sequence<unsigned long>)`: an object with an iterator is the sequence, anything else the number.
function normalize(pattern) {
  const iterable = pattern !== null && (typeof pattern === "object" || typeof pattern === "function")
    && typeof pattern[Symbol.iterator] === "function";
  let list = iterable ? Array.from(pattern, unsignedLong) : [unsignedLong(pattern)];
  if (list.length > MAX_LENGTH) list = list.slice(0, MAX_LENGTH);
  list = list.map((d) => Math.min(d, MAX_DURATION));
  return list;
}

let timers = [];

function cancel() {
  for (const t of timers) clearTimeout(t);
  timers = [];
}

const quietly = (result) => {
  if (result && typeof result.then === "function") result.then(undefined, () => {});
};

function buzz(ms) {
  const platform = globalThis.migo;
  if (!platform) return;
  if (ms >= LONG) {
    if (typeof platform.vibrateLong === "function") quietly(platform.vibrateLong({ fail() {} }));
  } else if (typeof platform.vibrateShort === "function") {
    quietly(platform.vibrateShort({ type: ms < 30 ? "light" : ms < 100 ? "medium" : "heavy", fail() {} }));
  }
}

function at(ms, fn) {
  if (ms <= 0) fn();
  else timers.push(setTimeout(fn, ms));
}

function isHidden() {
  const document = globalThis.document;
  return Boolean(document && document.visibilityState === "hidden");
}

export function vibrate(pattern) {
  if (arguments.length === 0) throw new TypeError("Failed to execute 'vibrate' on 'Navigator': 1 argument required, but only 0 present.");
  const list = normalize(pattern);
  if (isHidden() || !hasStickyActivation()) return false;
  cancel();
  let time = 0;
  for (let i = 0; i < list.length; i++) {
    const d = list[i];
    if (i % 2 === 0 && d > 0) {
      for (let t = 0; t < d; t += LONG) {
        const left = d - t;
        at(time + t, () => buzz(left));
      }
    }
    time += d;
  }
  return true;
}
