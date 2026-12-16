// The window's `devicemotion` and `deviceorientation` events (DeviceOrientation Event Specification), from the platform's
// motion sensors, as Chromium 159 fires them (measured with its sensor overrides, 2026-12):
//
// devicemotion, while the window has a listener for it (`addEventListener` or `ondevicemotion`) -- the sensors start with
// the first and stop once none is left, and only those the adapter started:
// - `accelerationIncludingGravity` is the accelerometer: the platform's reading in g (the device's reaction to gravity,
//   face up z = +1, on the device's axes: x right, y up the screen, z out of it -- migo's convention, the specification's
//   too) times standard gravity, in m/s^2;
// - `rotationRate` is the gyroscope in degrees a second, alpha from its x axis, beta from y, gamma from z -- Chromium's
//   order, not the one the specification's prose names (alpha about z);
// - `acceleration`, without gravity, needs a linear-acceleration sensor the platform does not have: its x, y and z are
//   null, as Chromium's are on a device without one;
// - rounded as Chromium rounds its sensors' readings (std::round(v / m) * m, halves away from zero): the acceleration to
//   a multiple of 0.1 m/s^2, the rotation rate to a multiple of 0.1 degree a second while still in radians, and then
//   turned into degrees (rad * (180 / pi)) -- which is why 1 rad/s reads 57.3 and 0.5 reads 28.6;
// - `interval` is the platform's `game` rate, 20 ms, at which the events come: one an accelerometer reading (with the
//   gyroscope's last), or a gyroscope reading where there is no accelerometer;
// - with neither sensor, one event whose every value is null, as Chromium fires on a device that has none.
//
// deviceorientation: one event whose angles are null (absolute false), as Chromium fires where there is no orientation
// sensor. The platform has one, but its angles are turned with the display's rotation (migo.onDeviceMotionChange, as
// the Android SDK computes them) where a browser's are the device's own, and the adapter cannot turn them back: it knows
// the screen is landscape, not whether by 90 or by 270 degrees.

import { DeviceMotionEvent, DeviceOrientationEvent } from "./events.js";
import { markTrusted } from "./event-state.js";

const STANDARD_GRAVITY = 9.80665;
const INTERVAL = 20; // the platform's `game` rate
const DEGREES = 180 / Math.PI;
const ACCELERATION_MULTIPLE = 0.1; // m/s^2
const ROTATION_MULTIPLE = Math.PI / 1800; // 0.1 degree, in radians

// Chromium's RoundToMultiple(value, multiple): std::round, halves away from zero.
function rounded(value, multiple) {
  const n = Math.round(Math.abs(value) / multiple);
  return (value < 0 ? -n : n) * multiple;
}
const acceleration = (value) => rounded(value, ACCELERATION_MULTIPLE);
const degrees = (radians) => rounded(radians, ROTATION_MULTIPLE) * DEGREES;

const nothing = () => ({ x: null, y: null, z: null });

export function installDeviceMotion(win, target) {
  const platform = () => globalThis.migo;
  const handlers = { devicemotion: null, deviceorientation: null };
  const listening = (type) => {
    const list = target._listeners && target._listeners[type];
    return (list && list.length > 0) || typeof handlers[type] === "function";
  };

  // ---- devicemotion ----
  let running = false;
  let accelerometer = "off"; // "off" | "starting" | "on" | "failed"
  let gyroscope = "off";
  let gravity = null; // the last accelerometer reading, m/s^2
  let rate = null; // the last gyroscope reading, rad/s

  const fire = () => {
    const event = new DeviceMotionEvent("devicemotion", {
      acceleration: nothing(),
      accelerationIncludingGravity: gravity ? { x: acceleration(gravity[0]), y: acceleration(gravity[1]), z: acceleration(gravity[2]) } : nothing(),
      rotationRate: rate
        ? { alpha: degrees(rate[0]), beta: degrees(rate[1]), gamma: degrees(rate[2]) }
        : { alpha: null, beta: null, gamma: null },
      interval: INTERVAL,
    });
    markTrusted(event);
    target.dispatchEvent(event);
  };

  // Whether to go on: a listener may have gone by a way that does not pass the window's removeEventListener (`once`,
  // an AbortSignal), so each reading asks.
  const stillWanted = () => {
    if (listening("devicemotion")) return true;
    stop();
    return false;
  };

  const onAccelerometer = (res) => {
    if (!running || accelerometer === "failed" || !stillWanted()) return;
    accelerometer = "on";
    gravity = [Number(res.x) * STANDARD_GRAVITY, Number(res.y) * STANDARD_GRAVITY, Number(res.z) * STANDARD_GRAVITY];
    fire();
  };
  const onGyroscope = (res) => {
    if (!running || gyroscope === "failed" || !stillWanted()) return;
    gyroscope = "on";
    rate = [Number(res.x), Number(res.y), Number(res.z)];
    if (accelerometer === "failed") fire();
  };

  // Neither sensor: the one event of nulls a browser fires, once both have answered.
  const settled = () => {
    if (running && accelerometer === "failed" && gyroscope === "failed") setTimeout(() => { if (listening("devicemotion")) fire(); }, 0);
  };

  const startSensor = (kind, on, listener) => {
    const m = platform();
    const start = m && m["start" + kind];
    if (typeof start !== "function" || typeof m["on" + kind + "Change"] !== "function") return "failed";
    m["on" + kind + "Change"](listener);
    try {
      const result = start.call(m, {
        interval: "game",
        fail: () => { if (on() === "starting") { set(kind, "failed"); settled(); } },
      });
      if (result && typeof result.then === "function") result.then(undefined, () => {});
    } catch {
      return "failed";
    }
    return "starting";
  };
  const set = (kind, state) => { if (kind === "Accelerometer") accelerometer = state; else gyroscope = state; };

  function start() {
    if (running) return;
    running = true;
    gravity = null;
    rate = null;
    accelerometer = startSensor("Accelerometer", () => accelerometer, onAccelerometer);
    gyroscope = startSensor("Gyroscope", () => gyroscope, onGyroscope);
    settled();
  }

  function stop() {
    if (!running) return;
    running = false;
    const m = platform();
    for (const [kind, listener, state] of [["Accelerometer", onAccelerometer, accelerometer], ["Gyroscope", onGyroscope, gyroscope]]) {
      if (state === "failed" || !m) continue;
      try { if (typeof m["off" + kind + "Change"] === "function") m["off" + kind + "Change"](listener); } catch {}
      try {
        const result = typeof m["stop" + kind] === "function" ? m["stop" + kind]({ fail() {} }) : undefined;
        if (result && typeof result.then === "function") result.then(undefined, () => {});
      } catch {}
    }
    accelerometer = gyroscope = "off";
  }

  // ---- deviceorientation: one event of nulls for each time it comes to be listened for ----
  let oriented = false;
  const orientationListened = () => {
    if (oriented) return;
    oriented = true;
    setTimeout(() => {
      if (!listening("deviceorientation")) { oriented = false; return; }
      const event = new DeviceOrientationEvent("deviceorientation", { alpha: null, beta: null, gamma: null, absolute: false });
      markTrusted(event);
      target.dispatchEvent(event);
    }, 0);
  };

  /// Called after the window's listeners or handlers for a type may have changed.
  function listenersChanged(type) {
    if (type === "devicemotion") {
      if (listening("devicemotion")) start();
      else stop();
    } else if (type === "deviceorientation") {
      if (listening("deviceorientation")) orientationListened();
      else oriented = false;
    }
  }

  // `ondevicemotion` / `ondeviceorientation`: setting one listens.
  for (const type of ["devicemotion", "deviceorientation"]) {
    Object.defineProperty(win, "on" + type, {
      configurable: true,
      enumerable: true,
      get() { return handlers[type]; },
      set(value) {
        handlers[type] = typeof value === "function" || (value !== null && typeof value === "object") ? value : null;
        listenersChanged(type);
      },
    });
  }

  return { listenersChanged };
}
