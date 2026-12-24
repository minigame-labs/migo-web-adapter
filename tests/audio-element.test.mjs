// The media element the adapter gives engines, over a fake InnerAudioContext: the event sequence of a load, the on<type>
// handler properties, mute, volume, ended, error.

import assert from "node:assert/strict";

const contexts = [];
const files = new Map(); // the runtime's temporary directory
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => ({ width: 0, height: 0, getContext: () => ({}), toDataURL: () => "data:," }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
  env: { TEMP_PATH: "/tmp" },
  getFileSystemManager: () => ({
    writeFileSync(path, data) { files.set(path, new Uint8Array(data)); },
    unlinkSync(path) { files.delete(path); },
  }),
  createInnerAudioContext: () => {
    const ctx = {
      src: "", loop: false, volume: 1, autoplay: false, currentTime: 0, duration: 0.25, paused: true, playbackRate: 1, handlers: {},
      onCanplay(cb) { this.handlers.canplay = cb; }, onPlay(cb) { this.handlers.play = cb; }, onPause(cb) { this.handlers.pause = cb; },
      onEnded(cb) { this.handlers.ended = cb; }, onError(cb) { this.handlers.error = cb; }, onTimeUpdate(cb) { this.handlers.timeupdate = cb; },
      onSeeked(cb) { this.handlers.seeked = cb; }, onWaiting(cb) { this.handlers.waiting = cb; },
      play() { this.paused = false; queueMicrotask(() => this.handlers.play()); }, pause() { this.paused = true; queueMicrotask(() => this.handlers.pause()); }, seek() {}, destroy() {},
    };
    contexts.push(ctx);
    return ctx;
  },
};
await import("../src/index.js");
const { Blob } = await import("../src/blob.js");
const { createObjectURL } = await import("../src/blob-url.js");
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const audio = new globalThis.Audio();
const ctx = contexts.at(-1);
const seen = [];
for (const type of ["loadstart", "durationchange", "loadedmetadata", "loadeddata", "canplay", "canplaythrough", "play", "playing", "pause", "ended", "error", "volumechange"]) {
  audio.addEventListener(type, () => seen.push(type));
}

assert.equal(typeof audio.oncanplaythrough, "object", "on<type> handler properties exist (null): Howler probes oncanplaythrough by name");
assert.ok(Number.isNaN(audio.duration), "no duration before metadata");
assert.equal(audio.readyState, 0);
assert.equal(audio[Symbol.for("migo.innerAudioContext")], ctx,
  "the element gives the engine's createMediaElementSource the InnerAudioContext it plays through");

audio.src = "assets/tone.wav";
await flush();
assert.deepEqual(seen, ["loadstart"]);
ctx.handlers.canplay();
assert.deepEqual(seen, ["loadstart", "durationchange", "loadedmetadata", "loadeddata", "canplay", "canplaythrough"], "a load reports the sequence a browser does");
assert.equal(audio.readyState, 4);
assert.equal(audio.duration, 0.25);
assert.equal(audio.canPlayType("audio/wav; codecs=1"), "probably");

seen.length = 0;
let viaProperty = 0;
audio.onplay = () => viaProperty++;
assert.equal(audio.paused, true, "a new element is paused");
const playing = audio.play();
assert.equal(audio.paused, false, "paused is false as soon as play() returns, before the runtime reports the start: Howler checks it there");
await playing;
assert.deepEqual(seen, ["play", "playing"]);
assert.equal(viaProperty, 1, "the on<type> property is called too");
audio.pause();
assert.equal(audio.paused, true);

seen.length = 0;
audio.play();
seen.length = 0;
ctx.handlers.ended();
assert.equal(audio.ended, true);
assert.equal(audio.paused, true, "running to the end pauses the element");
assert.deepEqual(seen, ["pause", "ended"], "pause, then ended");
audio.play();
assert.equal(audio.ended, false, "playing again clears ended");

audio.volume = 0.5;
audio.muted = true;
assert.equal(ctx.volume, 0, "muted plays at volume 0");
assert.equal(audio.volume, 0.5, "and remembers its volume");
assert.equal(audio.muted, true);
audio.muted = false;
assert.equal(ctx.volume, 0.5);
assert.throws(() => { audio.volume = 2; }, (e) => e.name === "IndexSizeError");

seen.length = 0;
ctx.handlers.error({ errMsg: "decode fail" });
assert.deepEqual(seen, ["error"]);
assert.equal(audio.error.code, 4);
assert.match(audio.error.message, /decode fail/);
audio.src = "other.wav";
assert.equal(audio.error, null, "a new source clears the error");
assert.equal(audio.readyState, 0);

// Content attributes: setAttribute sets what the element reflects (Pac-Man loads each sound this way), booleans by their
// presence; anything else is kept as written.
{
  const made = globalThis.document.createElement("audio");
  const madeCtx = contexts.at(-1);
  made.setAttribute("preload", "true");
  made.setAttribute("autobuffer", "true");
  made.setAttribute("src", "audio/eatpill.ogg");
  assert.equal(madeCtx.src, "audio/eatpill.ogg");
  assert.equal(made.getAttribute("src"), "audio/eatpill.ogg");
  assert.equal(made.preload, "true");
  assert.equal(made.getAttribute("autobuffer"), "true");
  assert.equal(made.hasAttribute("loop"), false);
  made.setAttribute("loop", "");
  assert.equal(madeCtx.loop, true);
  made.removeAttribute("loop");
  assert.equal(madeCtx.loop, false);
  assert.equal(made.getAttribute("loop"), null);
  made.setAttribute("MUTED", "");
  assert.equal(made.muted, true);
}

console.log("audio-element tests: all passed");

// A sound's URL names a package file by its path, as an image's does; the bytes of a data: or an object URL are given to
// the runtime, which reads sounds by path, as a file: jsfxr plays each effect from a data: URL.
{
  const named = new globalThis.Audio("assets/a%20b.mp3?v=3");
  assert.equal(contexts.at(-1).src, "assets/a b.mp3");
  assert.equal(named.src, "assets/a%20b.mp3?v=3");

  const effect = "data:audio/wav;base64,UklGRg==";
  const first = new globalThis.Audio(effect);
  const path = contexts.at(-1).src;
  assert.deepEqual([...files.get(path)], [0x52, 0x49, 0x46, 0x46], "the runtime is given a file with the URL's bytes");
  assert.equal(first.src, effect);
  const second = new globalThis.Audio(effect);
  assert.equal(contexts.at(-1).src, path, "one URL is one file");
  const url = createObjectURL(new Blob([new Uint8Array([1, 2, 3])], { type: "audio/mpeg" }));
  const third = new globalThis.Audio(url);
  assert.deepEqual([...files.get(contexts.at(-1).src)], [1, 2, 3]);
  assert.equal(third.src, url);
  assert.equal(files.size, 2);

  // Files no element has are kept, for the next Audio of the same URL, up to a bound; one an element has stays.
  first.destroy();
  for (let i = 0; i < 100; i++) new globalThis.Audio("data:audio/wav;base64," + btoa("sound " + i)).destroy();
  assert.ok(files.size <= 35, `${files.size} files kept`);
  assert.ok(files.has(path), "the second element still has its file");
  second.destroy();

  // A URL with no bytes is the runtime's to refuse.
  new globalThis.Audio("blob:migo/none");
  assert.equal(contexts.at(-1).src, "blob:migo/none");
}
assert.equal(audio.canPlayType('audio/mp4; codecs="mp4a.40.2"'), "probably", "the runtime decodes AAC in MPEG-4 files");
assert.equal(audio.canPlayType("audio/aac"), "probably");
assert.equal(audio.canPlayType("audio/x-m4a"), "maybe");
assert.equal(audio.canPlayType('audio/mp4; codecs="flac"'), "");
{
  const { HTMLAudioElement, HTMLMediaElement, HTMLVideoElement, Audio } = globalThis;
  const video = document.createElement("video");
  for (const element of [new Audio(), document.createElement("audio")]) {
    assert.deepEqual([HTMLAudioElement, HTMLMediaElement, HTMLVideoElement].map((type) => element instanceof type), [true, true, false]);
  }
  assert.deepEqual([HTMLAudioElement, HTMLMediaElement, HTMLVideoElement].map((type) => video instanceof type), [false, true, true]);
}

// It is an element: in the page's markup, found by id, styled, told of events; what follows it in the markup is there too.
{
  const { document, HTMLElement, HTMLAudioElement, Audio, Event } = globalThis;
  document.body.innerHTML = '<audio id="theme" class="bgm" loop src="a/theme.mp3" onplay="globalThis.themePlays = 1"></audio><p id="after">x</p>';
  const theme = document.getElementById("theme");
  assert.ok(theme instanceof HTMLElement && theme.tagName === "AUDIO" && theme.isConnected);
  assert.equal(document.querySelector("audio.bgm"), theme);
  assert.ok(document.getElementById("after"));
  assert.deepEqual([contexts.at(-1).src, contexts.at(-1).loop, theme.loop, theme.src], ["a/theme.mp3", true, true, "a/theme.mp3"]);
  contexts.at(-1).handlers.play();
  assert.equal(globalThis.themePlays, 1);
  theme.classList.toggle("bgm");
  theme.style.display = "none";
  let clicks = 0;
  document.body.addEventListener("click", () => clicks++, { once: true });
  theme.click();
  assert.equal(clicks, 1);

  // `load()` again: a page that comes to its sounds after they loaded hears `canplaythrough` by asking for them.
  const themeCtx = contexts.at(-1);
  const sources = [];
  Object.defineProperty(themeCtx, "src", { get: () => sources.at(-1), set: (value) => sources.push(value), configurable: true });
  let ready = 0;
  theme.addEventListener("canplaythrough", () => ready++);
  themeCtx.handlers.canplay();
  assert.equal(ready, 1);
  theme.play();
  theme.load();
  assert.deepEqual([sources, theme.paused, theme.readyState], [["", "a/theme.mp3"], true, 0], "the runtime loads a source that changes");
  theme.load();
  assert.equal(sources.length, 2, "one still loading goes on");
  themeCtx.handlers.canplay();
  assert.equal(ready, 2);

  // <source> children: the first it can play, the next when that one fails.
  document.body.innerHTML = '<audio id="fx"><source src="fx.webm" type="audio/webm"><source src="fx.ogg" type="audio/ogg"><source src="fx.mp3" type="audio/mpeg"></audio>';
  const fx = document.getElementById("fx");
  const fxCtx = contexts.at(-1);
  await flush();
  assert.deepEqual([fxCtx.src, fx.currentSrc, fx.src], ["fx.ogg", "fx.ogg", ""]);
  let refused = 0;
  fx.children[1].addEventListener("error", () => refused++);
  fx.addEventListener("error", () => assert.fail("a source that fails is not the element's failure"));
  fxCtx.handlers.error({ errMsg: "not there" });
  assert.deepEqual([refused, fxCtx.src, fx.error], [1, "fx.mp3", null]);
  fxCtx.handlers.error({ errMsg: "not there" });
  assert.deepEqual([fx.currentSrc, fx.networkState], ["", 0]);
  const late = document.createElement("audio");
  late.innerHTML = '<source src="late.mp3">';
  late.play();
  assert.equal(contexts.at(-1).src, "late.mp3", "play() chooses at once");

  // A copy has its attributes; a class of the page's own is one.
  const copy = theme.cloneNode(true);
  assert.deepEqual([copy instanceof HTMLAudioElement, copy.src, copy.loop, contexts.at(-1).src], [true, "a/theme.mp3", true, "a/theme.mp3"]);
  class Sound extends Audio { twice() { return this.src + this.src; } }
  const sound = new Sound("s.mp3");
  assert.ok(sound instanceof Sound && sound instanceof Audio && sound instanceof HTMLAudioElement);
  assert.equal(sound.twice(), "s.mp3s.mp3");
  assert.throws(() => Audio("s.mp3"), TypeError);
}
{
  // What every element answers, the runtime's among them.
  const { document } = globalThis;
  document.body.innerHTML = '<div id="box" style="visibility: hidden"><b id="in">one</b></div><i id="gone" style="display: none">x</i>';
  const [box, inner, gone] = ["box", "in", "gone"].map((id) => document.getElementById(id));
  assert.deepEqual([box.checkVisibility(), inner.checkVisibility({ visibilityProperty: true }), gone.checkVisibility(), document.createElement("p").checkVisibility()], [true, false, false, false]);
  inner.style.visibility = "visible";
  assert.equal(inner.checkVisibility({ checkVisibilityCSS: true }), true);
  box.style.opacity = "0";
  assert.deepEqual([inner.checkVisibility(), inner.checkVisibility({ checkOpacity: true })], [true, false]);
  assert.deepEqual([box.nodeValue, inner.firstChild.nodeValue], [null, "one"]);
  box.nodeValue = "nothing";
  assert.equal(inner.outerText, "one");
  inner.outerText = "two\nthree";
  assert.equal(box.innerHTML, "two<br>three");
  assert.throws(() => { document.createElement("p").outerText = "x"; }, (error) => error.name === "NoModificationAllowedError");
}
console.log("audio-element in the page: all passed");
