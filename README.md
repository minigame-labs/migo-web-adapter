# migo-web-adapter

[English](README.md) | [中文](README.zh-CN.md)

A browser-style BOM/DOM adapter layered on top of the [migo](https://github.com/minigame-labs/migo-runtime) mini-game runtime. Lets games written for browser-like environments run on migo, by mapping `window.*`, `document.*`, `Image`, `XMLHttpRequest`, etc. onto the corresponding `migo.*` APIs.

The migo runtime intentionally ships **no BOM/DOM** — it offers only `migo.*` plus standard JavaScript. Browser-style globals are this adapter's job. If your content is wx-shaped instead (calls `wx.*` directly), see [`migo-wx-adapter`](https://github.com/minigame-labs/migo-wx-adapter). The two publish different globals, but that one also removes the Web Audio globals (`AudioContext`, `AudioWorkletNode`, ...), which a mini-game platform does not have and browser content uses.

## When to use

- Your game uses browser globals (`document.createElement`, `new Image()`, `window.innerWidth`, `XMLHttpRequest`, `localStorage`, `WebSocket`, etc.).
- Your engine is built against a browser-like environment (Pixi / Phaser / three.js / Babylon.js / PlayCanvas / a custom WebGL stack: see **Verified engines** below for what has actually been run).
- You want to drop a wx-style game onto migo with minimal changes.

If your game uses only `migo.*` APIs directly (no `window`, no `document`), you don't need this adapter.

## Verified engines

Everything below is run, unmodified, with this adapter by our engine tests (pinned versions; scenes that draw known colours and read the pixels back, play taps and drags, load assets from the game package, and play sounds). Where each one has been run differs, and the tables say so; a host not named is one nothing is claimed about.

Run on the macOS host and an iPhone 12 (Performance+; both 2026-10-09), and on a Huawei Mate 30 Pro (Android, 2026-11-19). The taps and drags are replayed on the macOS host and the Linux player only.

| Engine | Version | What is checked |
|---|---|---|
| Pixi | 7.4.3 | rendering (graphics, sprites, text, render textures), ticker, pointer events |
| Phaser | 3.90.0 | rendering, scene input (`pointerdown` at the exact tap), the loader (images, spritesheet, JSON, text, audio, a missing file), a sound to its `complete` event |
| three.js | 0.186.1 | rendering, shadows, MSAA targets, PMREM environments, instancing, skinning, depth textures, multiple render targets, OrbitControls, FileLoader / TextureLoader / AudioLoader / GLTFLoader |
| Babylon.js | 9.29.0 | rendering, a lit scene, dynamic textures, pointer picking |
| PlayCanvas | 2.22.6 | rendering, touch input |
| Howler.js | 2.2.4 | loading, decoding, playing and ending a sound through WebAudio and through an `<audio>` element |
| Egret | 5.4.1 | rendering (shapes, alpha and blend modes, transforms, scroll rects, canvas and file textures, text), XML assets through `DOMParser`, tweens on the frame clock |
| EaselJS | 2.0.0-beta.4 | Canvas 2D shapes, transforms, bitmaps, a cached `ColorFilter`, text, hit testing, the ticker |
| p5.js | 1.11.3 | shapes, text, an image from the package, pixel access, `createGraphics`, blend modes, transforms, filters |

On the iPhone, three checks of Phaser's Canvas renderer (its WebGL renderer is not affected) are known failures. Egret's engine files are not on npm, so the tests pin them by commit and sha256.

Added since, one scene or a few each, on the hosts named (the Linux player is the headless reference host; the Linux C host embeds the C ABI):

| Engine or library | Version | Run on |
|---|---|---|
| PixiJS 4, Phaser CE, regl, OGL, Planck.js | 4.8.9, 2.22.0, 2.1.1, 1.0.11, 1.4.2 | Linux player, Linux C host, macOS host |
| CanvasKit, deck.gl, TensorFlow.js | 0.42.0, 9.4.2, 4.22.0 | Linux player, Huawei Mate 30 5G |
| PixiJS 8, Kontra, LittleJS, Matter.js, Rapier | 8.23.0, 10.0.2, 1.31.0, 0.20.0, 0.21.0 | Linux C host |
| Hilo, cannon-es, Konva, Paper.js, Two.js | 2.0.2, 0.20.0, 10.11.0, 0.17.0, 0.8.24 | Linux C host |
| Phaser 4, Excalibur, Kaplay, melonJS, Galacean | 4.2.1, 1.0.1, 3001.0.19, 20.17.0, 1.6.14 | Linux player |
| LayaAir (the engine library, 3.x and 2.x) | 3.4.3, 2.13.8 | Linux player |
| lottie-web, pdf.js | 5.13.0, 6.5.438 | Linux player |

Whole builds have also been run through this adapter, up to their title screen: web exports of Godot, Defold and GDevelop, and pages built on CesiumJS and MapLibre GL JS among them. Those were verified on the Linux player.

Cocos Creator is **not** verified through this adapter: its projects are run as mini-game exports, through [`migo-wx-adapter`](https://github.com/minigame-labs/migo-wx-adapter), and so are LayaAir's, whose engine library alone is in the table above.

## Install

The package is not on npm yet. Install it from GitHub; it is plain ESM source and needs no build step.

```sh
npm install github:minigame-labs/migo-web-adapter
```

```js
// game entry, BEFORE the engine boots
import "@minigame-labs/migo-web-adapter";
// or, with a require/AMD loader:
require("./src/index.js");
```

The adapter detects re-entry via `globalThis.__migoWebAdapterInjected` and is safe to import twice.

### Zero-touch testing via runtime boot prelude

If you have a third-party browser-style game that does **not** import this
adapter and you don't want to (or can't) modify its source, the migo runtime
can inject the adapter as a *boot prelude script*. Build the IIFE bundle
once and feed it to the runtime via `InitOptions::with_prelude_script`.

Build the bundle:

```sh
npm run build
# → dist/migo-web-adapter.bundle.js
```

Wire it into the runtime (Rust side, e.g. desktop launcher or Android JNI
bootstrap):

```rust
let bundle = std::fs::read_to_string("path/to/migo-web-adapter.bundle.js")?;
let init = InitOptions::new()
    .with_prelude_script("<migo-web-adapter>", bundle)
    // ... other options
    ;
// then EvaluateModule the game's entry as usual
```

On Android, configure it via `RuntimeConfig.Builder`:

```java
String bundle = readAssetAsString(context, "migo-web-adapter.bundle.js");
RuntimeConfig config = new RuntimeConfig.Builder(context)
        .addPreludeScript("<migo-web-adapter>", bundle)
        .build();
```

Drop `migo-web-adapter.bundle.js` into your app's `assets/` folder so the
host app can read it once at launch and pass the source to the builder.

The prelude runs in the global scope before every `EvaluateModule`, so the
game sees `window.innerWidth`, `document.createElement`, `Image`,
`XMLHttpRequest`, etc. already wired up. Multiple `with_prelude_script`
calls accumulate and execute in declaration order; the same
`__migoWebAdapterInjected` sentinel makes the bundle safe to combine with a
game that *also* imports the ESM entry.

The bundle takes the ECMAScript built-ins (`Map`, `Set`, `Date`, `Error`, ...) once, when it is evaluated, and its code
uses those: a game's own top-level `class Map` is a binding of the page's global scope, which a bare `Map` in the
adapter's code would otherwise find first. (The ESM entry has no such protection; the runtime injects the bundle.)

## Reference

[REFERENCE.md](REFERENCE.md) lists every global the adapter provides, how each one maps to `migo.*`, which canvas is shown on screen, the values of the window properties, and how the source is laid out.

## What this adapter is NOT

- **A full DOM**. We provide a base `Node`/`Element`/`HTMLElement` tree deep enough for what engines and their pages do with one -- `appendChild`, `parentNode` / `parentElement`, `firstChild` / `nextSibling` and their element-only kin (`firstElementChild`, `nextElementSibling`, `childElementCount`, ...), `setAttribute`, the lookups by tag, class, id, name and selector (Selectors Level 4 as a static page answers it: every combinator, the tree-structural and logical pseudo-classes with `:has()` and `:nth-child(An+B of S)`, `:scope`, `:checked` / `:disabled` / `:enabled` / `:focus` / `:hover` / `:active`, attribute flags; a pseudo-class that needs state the adapter does not track, such as `:focus-visible`, `:valid` or `:lang()`, is a SyntaxError that says so), HTML fragments through `insertAdjacentHTML` and whole documents through `DOMParser`, without the HTML Standard's error recovery. The layout behind it (`src/layout.js`) is there to place canvases: it lays a canvas out inside its ancestors (block flow, flex, a grid's one item, positioning, transforms), and gives another element the size its style says, or its text's where the box shrinks to it. It does not lay out a page's text or what stands beside a canvas in a block, and no element but a canvas is drawn.
- **A full browser networking stack**. `XMLHttpRequest`, `fetch` and `WebSocket` cover the common engine code paths. There is no CORS check, and no request carries cookies: `document.cookie` only reads back what the page's scripts set.
- **A full WebAudio**. `new Audio(src)` is bridged to `migo.createInnerAudioContext`. The `AudioContext` graph (oscillators, filters, etc.) is provided by the migo runtime directly under `globalThis.AudioContext`, not by this adapter.
- **`Blob` streaming in `FileReader`**. A `Blob`'s bytes are in memory, so a read is one task with one `progress`; what is read must be a `Blob` or a `File`, as in a browser.

If you need any of the above, extend the adapter — the source is ESM and dependency-free.

## Running tests

```sh
node tests/adapter.test.mjs   # one of them
# or every tests/*.test.mjs, each in its own process (scripts/run-tests.mjs) —
# `npm test` also rebuilds dist/migo-web-adapter.bundle.js first via the `pretest` script
npm test
```

`adapter.test.mjs` stubs `globalThis.migo` with a fake runtime, imports the
adapter, and asserts BOM/DOM/event/network behavior end-to-end; the other ESM
tests each drive one behavior area (gamepad, pointer/mouse compatibility,
keyboard, selectors, layout, style sheets, ...) the same way. `bundle.test.mjs`
re-runs a focused subset against `dist/migo-web-adapter.bundle.js` inside a
`vm.Context` to confirm the IIFE injects the same surface.

## License

MIT
