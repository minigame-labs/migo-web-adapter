// HTMLCanvasElement.toBlob and OffscreenCanvas.convertToBlob. Run with `node tests/canvas-to-blob.test.mjs`.
//
// Contract:
//  - A canvas element's toBlob(callback, type, quality) encodes the pixels as they are when it is called -- through the
//    runtime canvas's `_encode(type, quality)` -- and hands the callback a Blob of the encoded bytes and their MIME
//    type in a task of its own, after toBlob has returned; PNG when no type is given.
//  - A canvas with no pixels hands the callback null, in a task of its own too.
//  - No callback is a TypeError, and so is a callback that is not a function; an encoding that throws throws from
//    toBlob, and the callback is never called.
//  - A runtime canvas without `_encode` is read through toDataURL.
//  - OffscreenCanvas.convertToBlob resolves with the same Blob through `_encode` (no data URL), and rejects with an
//    IndexSizeError for a canvas with no pixels. An OffscreenCanvas has no toBlob.

import assert from "node:assert/strict";

const encodes = [];
let encodeThrows = null;
let withEncode = true;
const canvases = [];
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 400, windowHeight: 800, screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 400, screenHeight: 800, pixelRatio: 1 }),
  onWindowResize: () => {},
  createImage: () => ({}),
  createCanvas: () => {
    const canvas = {
      width: 300,
      height: 150,
      pixels: 1,
      getContext() { return { canvas }; },
      toDataURL(type) {
        canvas.dataUrls = (canvas.dataUrls || 0) + 1;
        return `data:${type === "image/jpeg" ? "image/jpeg" : "image/png"};base64,` + btoa("\x01\x02\x03");
      },
    };
    if (withEncode) {
      canvas._encode = function (type, quality) {
        encodes.push({ canvas: this, type, quality, pixels: this.pixels });
        if (encodeThrows) throw encodeThrows;
        if (this.width === 0 || this.height === 0) return null;
        return { mime: type === "image/jpeg" ? "image/jpeg" : "image/png", bytes: new Uint8Array([this.pixels, 9, 9, 9]) };
      };
    }
    canvases.push(canvas);
    return canvas;
  },
  createInnerAudioContext: () => ({ onCanplay(){}, onPlay(){}, onPause(){}, onEnded(){}, onError(){}, play(){}, pause(){}, seek(){} }),
  getStorageInfoSync: () => ({ keys: [] }), getStorageSync: () => "", setStorageSync: () => {}, removeStorageSync: () => {}, clearStorageSync: () => {},
  request: () => ({ abort() {} }), connectSocket: () => ({ onOpen(){}, onMessage(){}, onClose(){}, onError(){}, send(){}, close(){} }),
  getFileSystemManager: () => ({ readFileSync: () => "" }),
};

await import("../src/index.js");
const { OffscreenCanvas } = await import("../src/offscreen-canvas.js");

let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log("ok -", name); } catch (e) { failures++; console.error("FAIL -", name, "\n   ", e.message); }
}
const toBlob = (canvas, ...args) => new Promise((resolve) => {
  let returned = false;
  canvas.toBlob((blob) => resolve({ blob, afterReturn: returned }), ...args);
  returned = true;
});
const bytesOf = async (blob) => Array.from(new Uint8Array(await blob.arrayBuffer()));

await check("toBlob hands the callback the pixels as they were when it was called, later, as a Blob", async () => {
  const canvas = document.createElement("canvas");
  canvas.pixels = 7;
  encodes.length = 0;
  const pending = toBlob(canvas, "image/jpeg", 0.5);
  canvas.pixels = 8;
  const { blob, afterReturn } = await pending;
  assert.ok(afterReturn, "the callback ran after toBlob returned");
  assert.deepEqual(encodes.map(({ type, quality, pixels }) => [type, quality, pixels]), [["image/jpeg", 0.5, 7]]);
  assert.equal(blob.type, "image/jpeg");
  assert.deepEqual(await bytesOf(blob), [7, 9, 9, 9]);
});

await check("toBlob without a type is PNG", async () => {
  const { blob } = await toBlob(document.createElement("canvas"));
  assert.equal(blob.type, "image/png");
  assert.equal(encodes.at(-1).type, "image/png");
});

await check("a canvas with no pixels hands the callback null, in a task of its own", async () => {
  const canvas = document.createElement("canvas");
  canvas.width = 0;
  const { blob, afterReturn } = await toBlob(canvas);
  assert.equal(blob, null);
  assert.ok(afterReturn);
});

await check("no callback, or one that is not a function, is a TypeError", async () => {
  const canvas = document.createElement("canvas");
  assert.throws(() => canvas.toBlob(), TypeError);
  assert.throws(() => canvas.toBlob("image/png"), TypeError);
});

await check("an encoding that throws throws from toBlob, and the callback is never called", async () => {
  const canvas = document.createElement("canvas");
  encodeThrows = new Error("tainted");
  let called = false;
  try {
    assert.throws(() => canvas.toBlob(() => { called = true; }), /tainted/);
  } finally {
    encodeThrows = null;
  }
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(called, false);
});

await check("OffscreenCanvas.convertToBlob encodes through the runtime, and has no toBlob", async () => {
  const offscreen = new OffscreenCanvas(4, 2);
  offscreen.pixels = 5;
  const blob = await offscreen.convertToBlob({ type: "image/jpeg", quality: 0.25 });
  assert.equal(blob.type, "image/jpeg");
  assert.deepEqual(await bytesOf(blob), [5, 9, 9, 9]);
  assert.equal(offscreen.dataUrls, undefined, "no data URL was made");
  assert.deepEqual([encodes.at(-1).type, encodes.at(-1).quality], ["image/jpeg", 0.25]);
  assert.ok(!("toBlob" in offscreen));
});

await check("convertToBlob of a canvas with no pixels rejects with an IndexSizeError", async () => {
  const offscreen = new OffscreenCanvas(0, 2);
  await assert.rejects(offscreen.convertToBlob(), (error) => error.name === "IndexSizeError");
});

await check("a runtime canvas without _encode is read through toDataURL", async () => {
  withEncode = false;
  const canvas = document.createElement("canvas");
  withEncode = true;
  const { blob } = await toBlob(canvas);
  assert.equal(blob.type, "image/png");
  assert.deepEqual(await bytesOf(blob), [1, 2, 3]);
  assert.equal(canvas.dataUrls, 1);
});

await check("and one of those with no pixels hands the callback null, without a data URL", async () => {
  withEncode = false;
  const canvas = document.createElement("canvas");
  withEncode = true;
  canvas.height = 0;
  const { blob } = await toBlob(canvas);
  assert.equal(blob, null);
  assert.equal(canvas.dataUrls, undefined);
});

if (failures) { console.error(`${failures} failure(s)`); process.exit(1); }
console.log("all toBlob/convertToBlob checks passed");
