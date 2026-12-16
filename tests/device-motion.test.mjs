// The window's devicemotion and deviceorientation (src/device-motion.js), as Chromium 159 fires them. The expected values
// are Chromium's, measured through its sensor overrides: an accelerometer of (1.04, -2.26, 9.81) m/s^2 reads
// (1, -2.3000000000000003, 9.8); a gyroscope of (0.5, 1, 1.5) rad/s reads (28.6, 57.3, 85.9), of (0.01, 0, 0) 0.6000000000000001,
// of (-0.25, 0, 0) -14.3. Run with `node tests/device-motion.test.mjs`.
//
// Contract:
//  - The platform's sensors start (at the `game` rate) when the window first listens for devicemotion -- a listener or
//    `ondevicemotion` -- and stop once nothing listens, whichever way the listener went; nothing starts before.
//  - Each accelerometer reading is an event: accelerationIncludingGravity in m/s^2 from the platform's g, rotationRate in
//    degrees a second from the gyroscope's last reading (alpha x, beta y, gamma z), acceleration's x, y, z null, interval
//    20; trusted, not bubbling, not cancelable, a DeviceMotionEvent.
//  - With no accelerometer the gyroscope's readings are the events; with neither, one event of nulls.
//  - deviceorientation: one event of nulls, absolute false, each time the window comes to listen for it.

import assert from "node:assert/strict";

const G = 9.80665;
const sensors = {};
const calls = [];
let failing = new Set();
function sensor(kind) {
  sensors[kind] = { listeners: [] };
  return {
    ["start" + kind]: (o) => { calls.push("start" + kind + ":" + o.interval); if (failing.has(kind)) setTimeout(() => o.fail({ errMsg: "start" + kind + ":fail" }), 0); },
    ["stop" + kind]: () => { calls.push("stop" + kind); },
    ["on" + kind + "Change"]: (cb) => { sensors[kind].listeners.push(cb); },
    ["off" + kind + "Change"]: (cb) => { sensors[kind].listeners = sensors[kind].listeners.filter((l) => l !== cb); },
  };
}
const send = (kind, x, y, z) => { for (const cb of [...sensors[kind].listeners]) cb({ x, y, z }); };

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  ...sensor("Accelerometer"),
  ...sensor("Gyroscope"),
};

await import("../src/index.js");

let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log("ok -", name); }
  catch (e) { failures++; console.error("FAIL -", name, "\n   ", e.message); }
}
const tick = () => new Promise((r) => setTimeout(r, 5));
const values = (e) => ({
  a: [e.acceleration.x, e.acceleration.y, e.acceleration.z],
  g: [e.accelerationIncludingGravity.x, e.accelerationIncludingGravity.y, e.accelerationIncludingGravity.z],
  r: [e.rotationRate.alpha, e.rotationRate.beta, e.rotationRate.gamma],
  interval: e.interval,
});

await check("the interfaces are the window's", () => {
  assert.equal(typeof DeviceMotionEvent, "function");
  assert.equal(typeof DeviceOrientationEvent, "function");
  const e = new DeviceOrientationEvent("deviceorientation", { alpha: 10 });
  assert.deepEqual([e.alpha, e.beta, e.gamma, e.absolute], [10, null, null, false]);
  assert.ok(document.createEvent("DeviceOrientationEvent") instanceof DeviceOrientationEvent);
  assert.equal(window.ondevicemotion, null);
  assert.equal(window.ondeviceorientation, null);
});

await check("nothing starts before the window listens", () => {
  assert.deepEqual(calls, []);
});

const seen = [];
const listener = (e) => seen.push(e);

await check("a listener starts both sensors at the game rate", () => {
  window.addEventListener("devicemotion", listener);
  assert.deepEqual(calls, ["startAccelerometer:game", "startGyroscope:game"]);
});

await check("an accelerometer reading is an event, in m/s^2, rounded as Chromium rounds", () => {
  send("Accelerometer", 1.04 / G, -2.26 / G, 9.81 / G);
  assert.equal(seen.length, 1);
  const e = seen[0];
  assert.ok(e instanceof DeviceMotionEvent);
  assert.equal(e.type, "devicemotion");
  assert.equal(e.isTrusted, true);
  assert.equal(e.bubbles, false);
  assert.equal(e.cancelable, false);
  assert.deepEqual(values(e), { a: [null, null, null], g: [1, -2.3000000000000003, 9.8], r: [null, null, null], interval: 20 });
  // -9.75 is 97.5 tenths: a half, which std::round takes away from zero (Math.round would make it -9.7).
  send("Accelerometer", 0, -9.75 / G, 1);
  assert.equal(seen[1].accelerationIncludingGravity.y, -9.8);
  seen.pop();
});

await check("the gyroscope's last reading goes with the next accelerometer reading, in degrees a second", () => {
  send("Gyroscope", 0.5, 1, 1.5);
  assert.equal(seen.length, 1, "a gyroscope reading is no event while there is an accelerometer");
  send("Accelerometer", 0, 0, 1);
  assert.deepEqual(values(seen[1]), { a: [null, null, null], g: [0, 0, 9.8], r: [28.6, 57.3, 85.9], interval: 20 });
  send("Gyroscope", 0.01, 0, -0.25);
  send("Accelerometer", 0, 0, 1);
  assert.deepEqual(values(seen[2]).r, [0.6000000000000001, 0, -14.3]);
});

await check("the sensors stop once nothing listens, and only those started", () => {
  calls.length = 0;
  window.removeEventListener("devicemotion", listener);
  assert.deepEqual(calls, ["stopAccelerometer", "stopGyroscope"]);
  assert.equal(sensors.Accelerometer.listeners.length, 0);
  assert.equal(sensors.Gyroscope.listeners.length, 0);
  send("Accelerometer", 0, 0, 1);
  assert.equal(seen.length, 3, "no event after");
});

await check("a listener that went by `once` stops them at the next reading", () => {
  calls.length = 0;
  let heard = 0;
  window.addEventListener("devicemotion", () => { heard++; }, { once: true });
  send("Accelerometer", 0, 0, 1);
  assert.equal(heard, 1);
  assert.deepEqual(calls, ["startAccelerometer:game", "startGyroscope:game"]);
  send("Accelerometer", 0, 0, 1);
  assert.deepEqual(calls, ["startAccelerometer:game", "startGyroscope:game", "stopAccelerometer", "stopGyroscope"]);
});

await check("ondevicemotion listens", () => {
  calls.length = 0;
  let heard = 0;
  window.ondevicemotion = () => { heard++; };
  assert.equal(typeof window.ondevicemotion, "function");
  assert.deepEqual(calls, ["startAccelerometer:game", "startGyroscope:game"]);
  send("Accelerometer", 0, 0, 1);
  assert.equal(heard, 1);
  window.ondevicemotion = null;
  assert.deepEqual(calls.slice(2), ["stopAccelerometer", "stopGyroscope"]);
});

await check("no accelerometer: the gyroscope's readings are the events", async () => {
  failing = new Set(["Accelerometer"]);
  const got = [];
  const l = (e) => got.push(e);
  window.addEventListener("devicemotion", l);
  await tick();
  send("Gyroscope", 0.5, 0, 0);
  assert.equal(got.length, 1);
  assert.deepEqual(values(got[0]), { a: [null, null, null], g: [null, null, null], r: [28.6, 0, 0], interval: 20 });
  calls.length = 0;
  window.removeEventListener("devicemotion", l);
  assert.deepEqual(calls, ["stopGyroscope"], "the accelerometer that never started is not stopped");
});

await check("neither sensor: one event of nulls", async () => {
  failing = new Set(["Accelerometer", "Gyroscope"]);
  const got = [];
  const l = (e) => got.push(e);
  window.addEventListener("devicemotion", l);
  await tick();
  await tick();
  assert.equal(got.length, 1);
  assert.deepEqual(values(got[0]), { a: [null, null, null], g: [null, null, null], r: [null, null, null], interval: 20 });
  window.removeEventListener("devicemotion", l);
  failing = new Set();
});

await check("deviceorientation: one event of nulls each time the window comes to listen", async () => {
  calls.length = 0;
  const got = [];
  const l = (e) => got.push(e);
  window.addEventListener("deviceorientation", l);
  window.addEventListener("deviceorientation", () => {});
  await tick();
  assert.equal(got.length, 1);
  const e = got[0];
  assert.ok(e instanceof DeviceOrientationEvent);
  assert.deepEqual([e.alpha, e.beta, e.gamma, e.absolute, e.isTrusted], [null, null, null, false, true]);
  assert.deepEqual(calls.filter((c) => c.startsWith("start")), [], "no sensor starts for it");
});

if (failures) { console.error(`${failures} failed`); process.exit(1); }
console.log("device-motion tests: all passed");
