// speechSynthesis with no voice (src/speech-synthesis.js). Run with `node tests/speech-synthesis.test.mjs`.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
};
await import("../src/index.js");

assert.ok(speechSynthesis instanceof SpeechSynthesis && speechSynthesis instanceof EventTarget);
assert.throws(() => new SpeechSynthesis(), TypeError);
assert.deepEqual(speechSynthesis.getVoices(), []);
assert.equal(speechSynthesis.onvoiceschanged, null);
assert.throws(() => speechSynthesis.speak("hello"), TypeError);

const heard = [];
const say = (text) => {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.onerror = (event) => heard.push([event.utterance.text, event.error, event instanceof SpeechSynthesisErrorEvent]);
  utterance.onstart = utterance.onend = () => heard.push("spoken");
  speechSynthesis.speak(utterance);
};
const turn = () => new Promise((resolve) => setTimeout(resolve, 5));

say("hello");
assert.deepEqual([heard.length, speechSynthesis.pending, speechSynthesis.speaking], [0, true, false], "it answers in a task");
await turn();
assert.deepEqual(heard, [["hello", "synthesis-unavailable", true]]);
assert.equal(speechSynthesis.pending, false);

heard.length = 0;
say("never");
speechSynthesis.cancel();
assert.equal(speechSynthesis.pending, false);
await turn();
assert.deepEqual(heard, [["never", "canceled", true]], "one event, for the cancellation");

console.log("speech-synthesis: ok");
