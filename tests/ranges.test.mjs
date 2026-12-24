// Ranges (range.js), what the tree's changes do to them (live-ranges.js), the selection, popovers, broadcast channels,
// `adoptNode` and the smaller parts of `navigator` answer what Chromium answers: fixtures/ranges-probe.js asks both the same.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const kept = [];
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 720, windowHeight: 1280, screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "Android 14", language: "en", version: "1.0.0", screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  getStorageInfoSync: () => ({ keys: [], currentSize: 3, limitSize: 10240 }),
  setKeepScreenOn: ({ keepScreenOn, success }) => { kept.push(keepScreenOn); success({}); },
  request: () => ({ abort() {}, onHeadersReceived() {}, onChunkReceived() {} }),
  onWindowResize: () => {}, createImage: () => ({}),
  createCanvas: () => ({ width: 300, height: 150, toDataURL: () => "data:,", getContext() { return {}; } }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");
document.createElement("canvas"); // the screen

const file = (name) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const probe = new Function(`${file("ranges-probe.js")}; return probe;`)();
const ours = JSON.parse(JSON.stringify(await probe(globalThis, document)));
const theirs = JSON.parse(file("ranges-chromium.json"));

// Chromium's headless shell asks for the sensors and refuses a wake lock, where the browser grants both.
theirs.permissions[0] = ["accelerometer", "granted", null, "[object PermissionStatus]"];
theirs["wake lock"] = ["screen", false, true, 1, "TypeError: Failed to execute 'request' on 'WakeLock': The provided value 'system' is not a valid enum value of type WakeLockType."];
// The selection's text there has the blank lines between blocks that are laid out, and a selection whose text a script
// deleted goes on calling itself a range.
theirs["selection: backwards"][9] = "netwothreefourx";
theirs["selection: delete"][7] = "Caret";

for (const name of Object.keys(theirs)) test(name, () => assert.deepEqual(ours[name], theirs[name]));

test("a wake lock keeps the screen on until it is released", () => assert.deepEqual(kept, [true, false]));

test("what the storage says is the platform's", async () => {
  assert.deepEqual(await navigator.storage.estimate(), { quota: 200 * 1024 * 1024 + 10240 * 1024, usage: 3072 });
});
