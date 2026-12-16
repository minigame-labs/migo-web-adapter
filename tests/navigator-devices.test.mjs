// navigator.userActivation, navigator.vibrate, navigator.mediaDevices and navigator.clipboard, as Chromium has them.
// Run with `node tests/navigator-devices.test.mjs`.
//
// Contract:
//  - The page is activated by a trusted touchend, a pointerup that is not a mouse's, a mousedown, a mouse's pointerdown
//    and a keydown other than Escape -- not by a touchstart. userActivation.hasBeenActive stays true after; isActive
//    lasts 5 seconds.
//  - vibrate() answers false and vibrates nothing until the page has been activated, and while it is hidden. A pattern
//    is converted as WebIDL converts (unsigned long or sequence<unsigned long>), cut to 99 entries, each at most 10 s; a
//    new call cancels the pattern still running; all zeros only cancels. Each pulse is the
//    platform's: 400 ms and more long buzzes, under 400 ms a short tick (light < 30 ms <= medium < 100 ms <= heavy).
//  - mediaDevices is a device with no camera or microphone: enumerateDevices() is [], getUserMedia() a NotFoundError,
//    and a request for neither audio nor video a TypeError.
//  - clipboard.writeText / readText go through the platform's clipboard; a hidden page, a failing platform: NotAllowedError.

import assert from "node:assert/strict";

let keyDown, touchStart, touchEnd, mouseDown, mouseUp, onHide, onShow;
const buzzes = [];
let clip = "from the clipboard";
let clipboardFails = false;
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  onKeyDown: (cb) => { keyDown = cb; }, onKeyUp: () => {},
  onTouchStart: (cb) => { touchStart = cb; }, onTouchMove: () => {}, onTouchEnd: (cb) => { touchEnd = cb; }, onTouchCancel: () => {},
  onMouseDown: (cb) => { mouseDown = cb; }, onMouseMove: () => {}, onMouseUp: (cb) => { mouseUp = cb; }, onWheel: () => {},
  onHide: (cb) => { onHide = cb; }, onShow: (cb) => { onShow = cb; },
  vibrateShort: (o) => { buzzes.push(["short", o.type, Math.round(performance.now())]); return Promise.resolve(); },
  vibrateLong: () => { buzzes.push(["long", null, Math.round(performance.now())]); return Promise.resolve(); },
  setClipboardData: (o) => { if (clipboardFails) o.fail({ errMsg: "setClipboardData:fail" }); else { clip = o.data; o.success({}); } },
  getClipboardData: (o) => { if (clipboardFails) o.fail({ errMsg: "getClipboardData:fail" }); else o.success({ data: clip }); },
};

await import("../src/index.js");
const { noteActivation, resetActivationForTests } = await import("../src/user-activation.js");
const { navigator } = globalThis;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log("ok -", name); }
  catch (e) { failures++; console.error("FAIL -", name, "\n   ", e.message); }
}
const touch = { identifier: 1, clientX: 5, clientY: 5 };
const types = (list) => list.map(([kind, type]) => (type ? `${kind}:${type}` : kind));

await check("the interfaces are the window's, and a page cannot make one", () => {
  for (const name of ["UserActivation", "MediaDevices", "Clipboard"]) {
    assert.equal(typeof globalThis[name], "function", name);
    assert.throws(() => new globalThis[name](), TypeError, name);
  }
  assert.ok(navigator.userActivation instanceof globalThis.UserActivation);
  assert.ok(navigator.mediaDevices instanceof globalThis.MediaDevices);
  assert.ok(navigator.mediaDevices instanceof globalThis.EventTarget);
  assert.ok(navigator.clipboard instanceof globalThis.Clipboard);
  assert.equal(Object.prototype.toString.call(navigator.userActivation), "[object UserActivation]");
  assert.equal(navigator.appName, "Netscape");
  assert.equal(navigator.appCodeName, "Mozilla");
});

await check("nobody has touched the page: not active, and vibrate() is refused", () => {
  assert.equal(navigator.userActivation.hasBeenActive, false);
  assert.equal(navigator.userActivation.isActive, false);
  assert.equal(navigator.vibrate(50), false);
  assert.deepEqual(buzzes, []);
});

await check("a touchstart does not activate the page; its touchend does", () => {
  touchStart({ touches: [touch], changedTouches: [touch], timeStamp: 1 });
  assert.equal(navigator.userActivation.hasBeenActive, false, "after touchstart");
  touchEnd({ touches: [], changedTouches: [touch], timeStamp: 2 });
  assert.equal(navigator.userActivation.hasBeenActive, true);
  assert.equal(navigator.userActivation.isActive, true);
});

await check("transient activation lasts 5 seconds; sticky activation stays", () => {
  const realNow = performance.now.bind(performance);
  const start = realNow();
  performance.now = () => start + 4900;
  try {
    assert.equal(navigator.userActivation.isActive, true, "at 4.9 s");
    performance.now = () => start + 5100;
    assert.equal(navigator.userActivation.isActive, false, "at 5.1 s");
    assert.equal(navigator.userActivation.hasBeenActive, true);
  } finally {
    performance.now = realNow;
  }
});

await check("a keydown activates, Escape does not; a mousedown activates", () => {
  resetActivationForTests();
  keyDown({ key: "Escape", code: "Escape", timeStamp: 3 });
  assert.equal(navigator.userActivation.hasBeenActive, false, "Escape");
  keyDown({ key: "a", code: "KeyA", timeStamp: 4 });
  assert.equal(navigator.userActivation.hasBeenActive, true, "a");
  resetActivationForTests();
  mouseDown({ x: 5, y: 5, button: 0, timeStamp: 5 });
  assert.equal(navigator.userActivation.hasBeenActive, true, "mousedown");
  mouseUp({ x: 5, y: 5, button: 0, timeStamp: 6 });
});

await check("each activation-triggering event alone activates the page, and nothing else does", () => {
  const triggers = [
    [{ type: "touchend" }, true], [{ type: "pointerup", pointerType: "touch" }, true], [{ type: "pointerup", pointerType: "pen" }, true],
    [{ type: "pointerup", pointerType: "mouse" }, false], [{ type: "pointerdown", pointerType: "mouse" }, true],
    [{ type: "pointerdown", pointerType: "touch" }, false], [{ type: "mousedown" }, true], [{ type: "keydown", key: "Enter" }, true],
    [{ type: "keydown", key: "Escape" }, false], [{ type: "touchstart" }, false], [{ type: "mouseup" }, false], [{ type: "click" }, false],
    [{ type: "keyup", key: "a" }, false], [{ type: "pointermove", pointerType: "touch" }, false],
  ];
  for (const [event, activates] of triggers) {
    resetActivationForTests();
    noteActivation(event);
    assert.equal(navigator.userActivation.hasBeenActive, activates, JSON.stringify(event));
  }
  noteActivation({ type: "touchend" });
});

await check("vibrate(50): one medium tick, at once", () => {
  buzzes.length = 0;
  assert.equal(navigator.vibrate(50), true);
  assert.deepEqual(types(buzzes), ["short:medium"]);
});

await check("a pulse's length picks the tick: light under 30 ms, heavy from 100 ms", () => {
  buzzes.length = 0;
  navigator.vibrate(29);
  navigator.vibrate(30);
  navigator.vibrate(99);
  navigator.vibrate(100);
  navigator.vibrate(399);
  navigator.vibrate(400);
  assert.deepEqual(types(buzzes), ["short:light", "short:medium", "short:medium", "short:heavy", "short:heavy", "long"]);
});

await check("a pattern: pulses and pauses in turn, the long pulse as long buzzes", async () => {
  buzzes.length = 0;
  const t0 = performance.now();
  assert.equal(navigator.vibrate([20, 60, 900, 5000]), true);
  await sleep(1100);
  assert.deepEqual(types(buzzes), ["short:light", "long", "long", "short:heavy"]);
  const at = buzzes.map(([, , t]) => t - Math.round(t0));
  assert.ok(at[1] >= 70 && at[1] < 200, `the long pulse after the 20 ms pulse and the 60 ms pause: ${at}`);
  assert.ok(at[3] - at[1] >= 780, `its last 100 ms 800 ms after it began: ${at}`);
});

await check("a new call cancels the pattern running; all zeros only cancels", async () => {
  buzzes.length = 0;
  navigator.vibrate([10, 200, 10]);
  assert.equal(navigator.vibrate(0), true);
  await sleep(300);
  assert.deepEqual(types(buzzes), ["short:light"], "the second pulse cancelled");
  buzzes.length = 0;
  assert.equal(navigator.vibrate([]), true);
  assert.equal(navigator.vibrate([0, 100, 0]), true);
  assert.deepEqual(buzzes, []);
});

await check("the pattern is converted as WebIDL converts it", () => {
  buzzes.length = 0;
  assert.throws(() => navigator.vibrate(), TypeError);
  assert.throws(() => navigator.vibrate(Symbol("x")), TypeError);
  assert.equal(navigator.vibrate("50"), true, "a string is a number");
  assert.equal(navigator.vibrate("nope"), true, "NaN is 0: a cancel");
  assert.equal(navigator.vibrate({}), true, "an object with no iterator is a number, NaN");
  assert.equal(navigator.vibrate(new Set([70])), true, "an iterable is a sequence");
  assert.equal(navigator.vibrate(-1), true, "-1 is 4294967295, held to 10 s");
  navigator.vibrate(0);
  assert.deepEqual(types(buzzes), ["short:medium", "short:medium", "long"]);
});

await check("a pattern longer than 99 entries is cut to 99", async () => {
  buzzes.length = 0;
  navigator.vibrate(new Array(200).fill(1));
  await sleep(250);
  navigator.vibrate(0);
  assert.equal(buzzes.length, 50, "the pulses of 99 entries");
});

await check("a hidden page is refused", () => {
  buzzes.length = 0;
  onHide();
  try {
    assert.equal(navigator.vibrate(50), false);
    assert.deepEqual(buzzes, []);
  } finally {
    onShow();
  }
  assert.equal(navigator.vibrate(50), true);
});

await check("mediaDevices: no devices, no stream", async () => {
  const md = navigator.mediaDevices;
  assert.deepEqual(await md.enumerateDevices(), []);
  assert.equal(md.getSupportedConstraints().facingMode, true);
  for (const constraints of [{ audio: true }, { video: { facingMode: "environment" } }, { audio: true, video: true }, { audio: {} }]) {
    await assert.rejects(md.getUserMedia(constraints), (e) => e.name === "NotFoundError" && e.message === "Requested device not found", JSON.stringify(constraints));
  }
  for (const constraints of [undefined, {}, { audio: false }, { audio: false, video: false }, null]) {
    await assert.rejects(md.getUserMedia(constraints), TypeError, String(JSON.stringify(constraints)));
  }
  await assert.rejects(md.getUserMedia(5), TypeError);
  assert.equal(md.ondevicechange, null);
  let heard = 0;
  md.ondevicechange = () => { heard++; };
  md.addEventListener("devicechange", () => { heard++; });
  md.dispatchEvent(new Event("devicechange"));
  assert.equal(heard, 2);
});

await check("clipboard: text in and out through the platform", async () => {
  const cb = navigator.clipboard;
  assert.equal(await cb.writeText("an invite link"), undefined);
  assert.equal(clip, "an invite link");
  await cb.writeText(42);
  assert.equal(clip, "42", "a DOMString");
  assert.equal(await cb.readText(), "42");
  await assert.rejects(cb.writeText(), TypeError);
  await assert.rejects(cb.writeText(Symbol("s")), TypeError);
  clipboardFails = true;
  await assert.rejects(cb.writeText("x"), (e) => e.name === "NotAllowedError");
  await assert.rejects(cb.readText(), (e) => e.name === "NotAllowedError");
  clipboardFails = false;
  onHide();
  try {
    await assert.rejects(cb.writeText("x"), (e) => e.name === "NotAllowedError" && /not focused/.test(e.message));
    await assert.rejects(cb.readText(), (e) => e.name === "NotAllowedError");
  } finally {
    onShow();
  }
});

if (failures) { console.error(`${failures} failed`); process.exit(1); }
console.log("navigator-devices tests: all passed");
