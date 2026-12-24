// migo-web-adapter entry point. Layers a browser-style BOM/DOM surface on top of
// the migo runtime so that engines built for browser-like environments
// (Cocos Creator, Egret, Laya, Pixi, raw WebGL) can run unchanged.
//
// Usage (game side, before the engine boots):
//
//   import "@minigame-labs/migo-web-adapter";          // ESM
//   // or, in CommonJS / require-style:
//   require("@minigame-labs/migo-web-adapter");
//
// One-shot: idempotent on re-entry.

import { walkDocument } from "./document-load.js";
import * as bom from "./bom.js";
import { getComputedStyle } from "./computed-style.js";
import navigator, { Navigator } from "./navigator.js";
import { noteActivation, UserActivation } from "./user-activation.js";
import { MediaDevices } from "./media-devices.js";
import { Clipboard } from "./clipboard.js";
import { SpeechSynthesis, SpeechSynthesisErrorEvent, SpeechSynthesisEvent, SpeechSynthesisUtterance, speechSynthesis } from "./speech-synthesis.js";
import { installWindowEvent, installWindowOrientation } from "./window-attributes.js";
import { installDeviceMotion } from "./device-motion.js";
import location, { history } from "./location.js";
import { windowMembers } from "./window-members.js";
import { htmlInterfaces } from "./html-interfaces.js";
import { HashChangeEvent, History, PopStateEvent } from "./history.js";
import document, { DOMImplementation, Document, HTMLDocument, setDocumentVisibility } from "./document.js";
import { CDATASection, DocumentType, ProcessingInstruction, XMLDocument } from "./xml-interfaces.js";
import HTMLElement, { Node, Element, DocumentFragment, ShadowRoot, HTMLImageElement, HTMLCanvasElement,
                       HTMLMediaElement, HTMLVideoElement, HTMLStyleElement, HTMLLinkElement,
                       HTMLScriptElement, HTMLTemplateElement } from "./element.js";
import { CustomElementRegistry, customElements } from "./custom-elements.js";
import { SVGElement, SVGTextContentElement } from "./svg.js";
import { CharacterData, Comment, Text } from "./character-data.js";
import { HTMLFormElement, HTMLInputElement, HTMLTextAreaElement } from "./text-control.js";
import EventTarget, { runEventHandler, setWindowTarget } from "./event-target.js";
import { markTrusted } from "./event-state.js";
import { AnimationEvent, AnimationPlaybackEvent, TransitionEvent, ToggleEvent, Event, UIEvent, TouchEvent, MouseEvent, PointerEvent, WheelEvent, KeyboardEvent, CompositionEvent, DeviceMotionEvent, DeviceOrientationEvent, ProgressEvent, CustomEvent, ErrorEvent, CloseEvent, FocusEvent, InputEvent, SubmitEvent, keyCharCode, placeEventsWith } from "./events.js";
import { pointIn } from "./offsets.js";
import { MessageChannel, MessagePort, MessageEvent } from "./message-channel.js";
import { OffscreenCanvas } from "./offscreen-canvas.js";
import { GamepadEvent, connectGamepadEvents } from "./gamepad.js";
import { PromiseRejectionEvent, connectUnhandledRejections } from "./promise-rejection.js";
import { reportException } from "./report.js";
import { connectUncaughtErrors } from "./uncaught-errors.js";
import Image, { joinHostImages } from "./image.js";
import Canvas from "./canvas.js";
import Audio, { HTMLAudioElement } from "./audio.js";
import { Storage, localStorage, sendLocalStorage, sessionStorage } from "./local-storage.js";
import { windowEventHandlers } from "./event-handlers.js";
import { installNamedProperties } from "./named-properties.js";
import "./frames.js";
import { installPointerLock, lockedElement } from "./pointer-lock.js";
import { HTMLCollection } from "./html-collection.js";
import { NodeList } from "./node-list.js";
import { DOMRectList } from "./dom-rect.js";
import { installPrefixedAliases } from "./prefixed-aliases.js";
import XMLHttpRequest, { XMLHttpRequestEventTarget, XMLHttpRequestUpload } from "./xhr.js";
import WebSocket from "./websocket.js";
import EventSource from "./event-source.js";
import FileReader from "./file-reader.js";
import Intl from "./intl.js";
import DOMException from "./dom-exception.js";
import { DOMParser, XMLSerializer } from "./dom-parser.js";
import { AbstractRange, Range, StaticRange } from "./range.js";
import { Selection, getSelection } from "./selection.js";
import { BroadcastChannel } from "./broadcast-channel.js";
import { PermissionStatus, Permissions } from "./permissions.js";
import { StorageManager } from "./storage-manager.js";
import { WakeLock, WakeLockSentinel } from "./wake-lock.js";
import { MimeTypeArray, PluginArray } from "./plugins.js";
import { installPopover } from "./popover.js";
import { NodeFilter, NodeIterator, TreeWalker } from "./node-iterator.js";
import { ScreenOrientation } from "./screen-orientation.js";
import { Window, adoptWindowPrototype } from "./window.js";
import { ResizeObserver, ResizeObserverEntry, ResizeObserverSize, requestResizeCheck } from "./resize-observer.js";
import { IntersectionObserver, IntersectionObserverEntry, requestIntersectionCheck } from "./intersection-observer.js";
import { MutationObserver, MutationRecord } from "./mutation-observer.js";
import {
  createIndexedDB, fileStorage, IDBFactory, IDBDatabase, IDBTransaction, IDBObjectStore, IDBIndex, IDBCursor,
  IDBCursorWithValue, IDBKeyRange, IDBRequest, IDBOpenDBRequest, IDBVersionChangeEvent, DOMStringList,
} from "./idb/api.js";
import { atob, btoa } from "./base64.js";
import { TextEncoder, TextDecoder } from "./text-codec.js";
import { Blob, File } from "./blob.js";
import { FormData } from "./form-data.js";
import { AbortController, AbortSignal } from "./abort.js";
import { Headers, Request, Response, fetch } from "./fetch.js";
import Worker, { settlePlatformNames } from "./worker.js";
import { FontFace, FontFaceSet, FontFaceSetLoadEvent } from "./font-face.js";
import { ReadableStream, ReadableStreamDefaultReader, WritableStream, WritableStreamDefaultWriter, TransformStream } from "./streams.js";
import { CompressionStream, DecompressionStream } from "./compression.js";
import { MediaQueryList, createMatchMedia } from "./match-media.js";
import { installDisplay, screenBox, shownCanvases, boxOf } from "./display.js";
import { pageView } from "./layout.js";
import { membersOnInterface, setMember } from "./interface-members.js";
import { computedValue } from "./computed-style.js";
import { installObjectURLs } from "./blob-url.js";
import { installAudioWorklet } from "./audio-worklet.js";
import { installCrypto } from "./crypto.js";
import { CSSStyleDeclaration } from "./css-style.js";
import { Attr, NamedNodeMap } from "./attributes.js";
import { PerformanceNavigation, PerformanceTiming, installNavigationTiming, noteDocumentMoment } from "./navigation-timing.js";
import { Animation, AnimationEffect, AnimationTimeline, CSSAnimation, CSSTransition, DocumentTimeline, KeyframeEffect } from "./web-animations.js";
import { CSSConditionRule, CSSFontFaceRule, CSSGroupingRule, CSSImportRule, CSSKeyframeRule, CSSKeyframesRule, CSSLayerBlockRule, CSSLayerStatementRule, CSSMediaRule, CSSNestedDeclarations, CSSPropertyRule, CSSRule, CSSRuleList, CSSStyleRule, CSSStyleSheet, CSSSupportsRule, MediaList, StyleSheet, StyleSheetList } from "./cssom.js";
import { wrapCreateImageBitmap } from "./image.js";
import { Touch, touchList } from "./touch.js";
import { TOUCH_ID_BASE, createPointerBridge, installPointerCapture, pointerCaptureMethods } from "./pointer.js";
import { buttonBit, clickTarget, createClickCounter, createMouseBoundary, sendClick, wheelDeltas } from "./mouse.js";
import { activated, setActivated, setHovered } from "./pointer-state.js";
import { focusForPress, focusGeneration } from "./focus.js";
import { setScreen } from "./screen.js";
import { ORIGIN } from "./origin.js";
import { windowPostMessage } from "./window-post-message.js";
import { exposeInterfaces } from "./interfaces.js";
import { retarget } from "./shadow-tree.js";
import { focusedElement } from "./focused.js";

if (!globalThis.__migoWebAdapterInjected) {
  globalThis.__migoWebAdapterInjected = true;

  // 1. Global on-screen canvas. Engines do `document.getElementById('GameCanvas')`
  //    or grab `window.canvas`. Create once, reuse. The adapter itself reaches it through screen.js: the global is
  //    the page's to replace.
  const canvas = new Canvas();
  canvas.id = "GameCanvas";
  setScreen(canvas);
  placeEventsWith(pointIn);
  joinHostImages();
  // Published as `window.canvas` for the engines that look for it there -- and it is the page's to name or replace, as a
  // browser's is: an element with id "canvas" is the bare identifier `canvas` (HTML, named access on the Window object), so a
  // page that writes `canvas.width` over its `<canvas id="canvas">` means that element, not the screen. The Khronos suite's
  // rendering/canvas-alpha-bug sized a 128 x 128 canvas's texture by `canvas.width` and got the screen's 720: a texture that
  // is not a power of two, which WebGL 1 samples as black. An assignment (`var canvas = ...`, `window.canvas = x`) replaces
  // it, as it does in a browser.
  Object.defineProperty(globalThis, "canvas", {
    configurable: true,
    enumerable: true,
    get() {
      const page = globalThis.document;
      const named = page && typeof page.getElementById === "function" ? page.getElementById("canvas") : null;
      return named && String(named.tagName).toUpperCase() === "CANVAS" ? named : canvas;
    },
    set(value) {
      Object.defineProperty(globalThis, "canvas", { value, writable: true, configurable: true, enumerable: true });
    },
  });

  // 2. Forward host touch events to the canvas + document + window.
  //    Browsers fire touch events on the target element AND they bubble to
  //    document AND window, so games listen on any of the three. Migo's
  //    globalThis has no native EventTarget, so back `window` with our own.
  const _winTarget = new EventTarget();
  // The window's device motion events (device-motion.js), told when its listeners change; installed with the globals.
  let motion = { listenersChanged() {} };
  // It stands for the global object in a dispatch: the target, the current target and the `this` of a listener are the window.
  _winTarget._eventSelf = globalThis;
  // Its `on<type>` properties run with its listeners (event-target.js).
  _winTarget._runHandler = (event) => runEventHandler(globalThis, event);
  setWindowTarget(_winTarget);

  // Dispatch a real (cancelable) Event to canvas + document + window + the
  // `on<type>` sinks engines sometimes set directly. Returns whether a listener
  // called preventDefault() -- real Event objects are required so that call
  // works at all (the previous plain-object spread had no preventDefault, so a
  // touchstart handler calling it threw and was swallowed).
  // What the window shows at (x, y), in CSS pixels, which is where a browser sends an event: the screen when it is the
  // page's own canvas or the page has none; otherwise -- the screen showing the document's canvases by compositing them
  // (display.js) -- the topmost of those canvases whose box holds the point, in the boxes the composite draws them in,
  // and <body> where none does. Godot listens on its own <canvas id="canvas"> and nowhere else: sent to the screen,
  // every tap missed it and its Start button never started anything. A screen shown in a box of the window is hit in it
  // alone, as a browser's canvas is.
  // The host's points are the window's; the page's events are at the page's, which a page shown smaller has more of (layout.js).
  // `source` with its point there: a copy, the host's object being the game's other listeners' too.
  const _view = () => pageView(canvas, globalThis.innerWidth || canvas.width, globalThis.innerHeight || canvas.height);
  const _inPage = (source, view, pairs) => {
    if (!view || !source) return source;
    const placed = { ...source };
    for (const [x, y] of pairs) {
      if (Number.isFinite(source[x])) placed[x] = source[x] / view.zoom + view.left;
      if (Number.isFinite(source[y])) placed[y] = source[y] / view.zoom + view.top;
    }
    return placed;
  };
  const _touchInPage = (e) => {
    const view = _view();
    if (!view) return e;
    const list = (touches) => touches && Array.from(touches, (touch) => _inPage(touch, view, [["clientX", "clientY"], ["pageX", "pageY"]]));
    return { ...e, touches: list(e.touches), changedTouches: list(e.changedTouches), timeStamp: e.timeStamp };
  };
  const _mouseInPage = (e) => {
    const view = _view();
    const placed = _inPage(e, view, [["x", "y"]]);
    if (view) for (const moved of ["movementX", "movementY"]) if (Number.isFinite(e[moved])) placed[moved] = e[moved] / view.zoom;
    return placed;
  };
  const _elementAt = (x, y) => {
    // While the pointer is locked every mouse event goes to the element that holds the lock (pointer-lock.js).
    if (lockedElement()) return lockedElement();
    return _hit(x, y);
  };
  const _hit = (x, y) => {
    const root = document.documentElement;
    if (!root) return canvas;
    const shown = shownCanvases(root);
    const innerWidth = globalThis.innerWidth || canvas.width;
    const innerHeight = globalThis.innerHeight || canvas.height;
    const inside = (box) => x >= box.left && x < box.left + box.width && y >= box.top && y < box.top + box.height;
    if (shown.length === 0) return canvas;
    if (typeof x !== "number" || typeof y !== "number") return shown.includes(canvas) ? canvas : document.body || canvas;
    // The topmost there, whichever it is: an interface on a canvas over the game's hears its own clicks. One that lets them
    // through says so (`pointer-events: none`).
    for (let i = shown.length - 1; i >= 0; i--) {
      const candidate = shown[i];
      if (candidate === canvas) {
        if (screenBox(canvas, innerWidth, innerHeight) && !inside(boxOf(canvas, innerWidth, innerHeight))) continue;
      } else if (!(candidate.width > 0 && candidate.height > 0) || !inside(boxOf(candidate, innerWidth, innerHeight))) continue;
      if (computedValue(candidate, "pointerEvents") !== "none") return candidate;
    }
    return document.body || canvas;
  };
  // `document.elementFromPoint(x, y)` and `elementsFromPoint`: what the window shows there, as an event at the point would
  // find it, and what holds it up to <html>; null where the point is outside the window (CSSOM View 6.1).
  const _inside = (x, y) => {
    const { left, top, zoom } = _view() ?? { left: 0, top: 0, zoom: 1 };
    return Number.isFinite(x) && Number.isFinite(y) && x >= left && y >= top && (x - left) * zoom < (globalThis.innerWidth || canvas.width) && (y - top) * zoom < (globalThis.innerHeight || canvas.height);
  };
  Object.defineProperties(document, {
    elementFromPoint: { configurable: true, enumerable: true, writable: true, value: (x, y) => (_inside(Number(x), Number(y)) ? retarget(_hit(Number(x), Number(y)), document) : null) },
    elementsFromPoint: {
      configurable: true, enumerable: true, writable: true,
      value: (x, y) => {
        if (!_inside(Number(x), Number(y))) return [];
        const hit = retarget(_hit(Number(x), Number(y)), document);
        return [...new Set([hit, document.body, document.documentElement])];
      },
    },
  });
  // What a shadow tree shows there: the element in it, or what holds it for a point outside the tree.
  Object.defineProperty(ShadowRoot.prototype, "elementFromPoint", {
    configurable: true, enumerable: true, writable: true,
    value(x, y) { return _inside(Number(x), Number(y)) ? retarget(_hit(Number(x), Number(y)), this) : null; },
  });
  // A touch's events go to the element it began on, as do a touch pointer's (it is captured implicitly); each mouse
  // event goes to the element under it. Keyed "t<identifier>" for touches, "p<pointerId>" for touch pointers.
  const _contactTargets = new Map();

  const _emit = (ev, target = canvas) => {
    markTrusted(ev);
    // An activation-triggering input event activates the page before it is dispatched (user-activation.js).
    noteActivation(ev);
    // The target, then its ancestors -- for a screen no one attached, <body> and <html>, where the page's hit test lands --
    // then the document and the window, as a browser's dispatch walks them: the events that bubble reach all of them.
    target.dispatchEvent && target.dispatchEvent(ev);
    return ev.defaultPrevented;
  };

  // Pointer events for every contact, ahead of the touch or mouse events of the same contact (pointer.js).
  installPointerCapture(canvas);
  const _pointerTarget = (ev) => {
    if (ev.pointerType !== "touch") return _elementAt(ev.clientX, ev.clientY);
    const key = "p" + ev.pointerId;
    let target = _contactTargets.get(key);
    if (target === undefined) {
      target = _elementAt(ev.clientX, ev.clientY);
      _contactTargets.set(key, target);
    }
    if (ev.type === "pointerleave" || ev.type === "pointercancel") _contactTargets.delete(key);
    return target;
  };
  // `:hover` and `:active` follow the mouse (pointer-state.js), set before its event is dispatched, as Chromium has them
  // when a listener asks.
  const _notePointer = (ev, target) => {
    if (ev.pointerType !== "mouse") return;
    setHovered(target);
    if (ev.type === "pointerdown" && !activated()) setActivated(target);
    else if (ev.type === "pointerup" && !ev.buttons) setActivated(null);
  };
  const _pointers = createPointerBridge((ev) => {
    for (const name of Object.keys(_modifiers)) ev[name] = _modifiers[name];
    const target = _pointerTarget(ev);
    _notePointer(ev, target);
    return _emit(ev, target);
  }, canvas);
  // A touch that is a tap leaves its element hovered once it lifts (pointer-state.js): one whose touchstart no listener
  // cancelled and that never went further from where it went down than Chromium's max_touch_move_in_pixels_for_click.
  // It moves focus too (focus.js), as the mousedown Chromium makes of a tap does -- unless its pointerdown was cancelled,
  // which stops that mousedown, or the host reports the press as a mouse too, whose mousedown moves it.
  const TAP_SLOP = 15;
  const _taps = new Map();

  // ---- Touch -> DOM touch events, and the mouse events that go with them. ----
  // A desktop host reports a click twice: as the mouse it is and as one finger (the mini-game platforms' rule, so
  // content written for touch can be played with a mouse). A page is shown what a touch-screen browser shows it: the
  // touch events, then the compatibility mouse events of the same contact -- none of them when the touchstart was
  // cancelled, which is how a game that handles the touch says it must not get the mouse as well. The two reports are
  // separate host commands, each run in a turn of its own and in the host's order, so the order they arrive in decides
  // nothing; they are paired by contact instead -- a mouse press and a touchstart at the same point:
  //
  //  - A first mouse press waits for its touch. The touch decides: cancelled, the press's mousedown, moves, mouseup and
  //    click are dropped; not, they are dispatched after it. A host that does not report clicks as touches (no touch
  //    within PAIRING_WAIT_MS) has the press dispatched as it is, and its later presses at once.
  //  - A mouse press made while its touch is already down (a host that reports the finger first) follows that touch.
  //  - Once a press's mousedown has been dispatched, its mouseup and click are too: a page never sees a button go down
  //    that does not come up. (With the decision taken from the touchstart alone, a mousedown that arrived before its
  //    touchstart went out undecided and the mouseup after it was dropped: Unity, which cancels the touchstart and
  //    listens for mouseup on the window, was left with its button held.)
  //
  // A pointerdown that is cancelled stops its press's mousedown, moves and mouseup too, but not its click (UI Events,
  // "Mouse events and pointer events").
  const PAIRING_WAIT_MS = 100;
  const SAME_POINT = 1; // CSS px: the two reports of one click carry the same point
  const _near = (a, x, y) => Math.abs(a.x - x) <= SAME_POINT && Math.abs(a.y - y) <= SAME_POINT;
  let _hostPairs = null; // null: not yet known; true: this host's clicks come with a touch; false: they do not
  let _press = null; // the mouse press whose buttons are down
  let _undecided = null; // the latest press still waiting for its touch (it may already have been released)
  let _touchDown = null; // the latest touch contact still down: { x, y, cancelled, paired }
  // One click is one pointer, as a browser makes it: the stream that reports it first gives its pointer events and the
  // other's are not made. The touch contacts whose mouse press already made pointer events (a host that reports the
  // mouse first -- the desktop hosts), by identifier; a press whose touch already made them carries `touchPointers`.
  // Pixi and Babylon, which listen to pointer events only, saw two pointerdowns for every click on such a host.
  const _mousePointered = new Set();

  const _decide = (press, decision) => {
    if (press.decision !== undefined) return;
    press.decision = decision;
    clearTimeout(press.timer);
    if (_undecided === press) _undecided = null;
    // After the touch events of this turn: a host that reports a whole tap at once has its touchend here too.
    queueMicrotask(() => { for (const item of press.held.splice(0)) _deliverMouse(item); });
  };
  // The modifier keys held, from the keyboard's last event: the host's mouse and wheel do not say.
  const _modifiers = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
  const _countClicks = createClickCounter();
  const _sendAt = (timeStamp) => (ev, target) => {
    ev.timeStamp = timeStamp;
    return _emit(ev, target);
  };
  const _boundary = { send: null };
  const _mouseOver = createMouseBoundary((ev, target) => _boundary.send(ev, target));
  const _movedOver = (target, init, send) => {
    _boundary.send = send;
    _mouseOver(target, init);
  };
  const _MOUSE_POINTER = { pointerId: 1, pointerType: "mouse" };
  const _deliverMouse = (item) => {
    const { type, src, extra, press, buttons, modifiers } = item;
    if (press && press.decision === "suppressed") return;
    const button = type === "mousemove" ? 0 : src.button || 0;
    if (type === "mousedown") press.counts[button] = _countClicks(button, src.x, src.y, Number.isFinite(src.timeStamp) ? src.timeStamp : performance.now());
    const init = {
      clientX: src.x, clientY: src.y, button, buttons, ...modifiers,
      detail: type === "mousemove" ? 0 : (press && press.counts[button]) || 1,
    };
    const send = _sendAt(src.timeStamp);
    const target = _elementAt(src.x, src.y);
    if (!(press && press.pointerPrevented)) {
      _movedOver(target, init, send);
      const ev = new MouseEvent(type, { ...init, bubbles: true, cancelable: true, composed: true, ...extra });
      // A mousedown's default action moves focus (focus.js); a listener that cancels it keeps focus where it was. A
      // mouse press's mousedown can go out well after its pointerdown -- the press waits to learn whether a touch comes
      // with it -- and a focus() made in between (in pointerup, in the next frame: LayaAir focuses its text field from
      // its frame loop) came, in a browser, after the mousedown's move, so it stands.
      const late = type === "mousedown" && press.decision === "mouse" && focusGeneration() !== press.focusMark;
      if (!send(ev, target) && type === "mousedown" && !late) focusForPress(target);
    }
    if (type === "mousedown") press.targets[button] = target;
    if (type === "mouseup" && press) {
      // DOM fires `click` after `mouseup`, as part of the same press.
      const clicked = clickTarget(press.targets[button], target);
      if (clicked) sendClick(send, clicked, init, _MOUSE_POINTER);
    }
  };

  // A tap of a finger makes a click, and before it the mouse events a page written for the mouse listens for, as
  // Chromium makes them once the finger lifts: a page that hears `click` and nothing else did nothing on a phone. The
  // mouse events are not made when the tap's pointerdown was cancelled; the click is. A tap is one finger's: another one
  // down with it, or a press held long enough to be a long press, makes none.
  //
  // A desktop host's tap comes with the mouse press it was, which makes these. Until a tap has been seen to come alone,
  // it waits for that press as a press waits for its tap.
  const LONG_PRESS_MS = 500;
  let _touchAlone = false;
  let _waitingTap = null; // { x, y, timer }
  const _deliverTap = (tap) => {
    const send = _sendAt(tap.timeStamp);
    const target = _elementAt(tap.x, tap.y);
    const init = { clientX: tap.x, clientY: tap.y, button: 0, buttons: 0, ..._modifiers };
    if (!tap.pointerPrevented) {
      _movedOver(target, init, send);
      send(new MouseEvent("mousemove", { ...init, detail: 0, bubbles: true, cancelable: true, composed: true }), target);
      const down = new MouseEvent("mousedown", { ...init, buttons: 1, detail: 1, bubbles: true, cancelable: true, composed: true });
      if (!send(down, target) && focusGeneration() === tap.focusMark) focusForPress(target);
      send(new MouseEvent("mouseup", { ...init, detail: 1, bubbles: true, cancelable: true, composed: true }), target);
    }
    sendClick(send, target, { ...init, detail: 1 }, { pointerId: tap.pointerId, pointerType: "touch" });
  };
  const _tapped = (tap) => {
    if (_hostPairs === false || _touchAlone) return _deliverTap(tap);
    const waiting = { x: tap.x, y: tap.y, timer: 0 };
    waiting.timer = setTimeout(() => {
      if (_waitingTap === waiting) _waitingTap = null;
      _touchAlone = true;
      _deliverTap(tap);
    }, PAIRING_WAIT_MS);
    _waitingTap = waiting;
  };

  const _forwardTouch = (type) => (reported) => {
    const e = _touchInPage(reported);
    const sources = e.changedTouches || e.touches;
    if (type === "touchstart" && sources) {
      for (let i = 0; i < sources.length; i++) {
        _contactTargets.set("t" + sources[i].identifier, _elementAt(sources[i].clientX, sources[i].clientY));
      }
    }
    const targetOf = (source) => _contactTargets.get("t" + source.identifier) || canvas;
    const changed = touchList(targetOf, sources);
    if (type === "touchstart" && changed.length > 0) {
      // The mouse press this finger reports again, if it already made its pointer events.
      const first = changed[0];
      const press = _undecided || _press;
      if (press && !press.touchPointers && _near(press, first.clientX, first.clientY)) _mousePointered.add(first.identifier);
    }
    // A cancelled pointerdown stops this contact's compatibility mouse events, like a cancelled touchstart.
    const own = Array.prototype.filter.call(changed, (t) => !_mousePointered.has(t.identifier));
    const pointerPrevented = _pointers.touch(type, own, e.timeStamp);
    const touches = touchList(targetOf, e.touches);
    const ev = new TouchEvent(type, {
      bubbles: true,
      cancelable: true,
      touches,
      // Every point is on the one canvas the app owns, so each one is also a target touch.
      targetTouches: touches,
      changedTouches: changed,
    });
    ev.timeStamp = e.timeStamp;
    const prevented = _emit(ev, changed.length > 0 ? changed[0].target : canvas);
    for (let i = 0; i < changed.length; i++) {
      const t = changed[i];
      if (type === "touchstart") {
        _taps.set(t.identifier, { x: t.clientX, y: t.clientY, target: t.target, cancelled: !!prevented, pointerPrevented: !!pointerPrevented, timeStamp: e.timeStamp, alone: true });
        if (_taps.size > 1) for (const other of _taps.values()) other.alone = false;
        continue;
      }
      const tap = _taps.get(t.identifier);
      if (!tap) continue;
      if (Math.abs(tap.x - t.clientX) > TAP_SLOP || Math.abs(tap.y - t.clientY) > TAP_SLOP) tap.cancelled = true;
      if (type === "touchmove") continue;
      _taps.delete(t.identifier);
      if (type !== "touchend" || tap.cancelled) continue;
      setHovered(tap.target);
      if ((_touchDown && _touchDown.paired) || _mousePointered.has(t.identifier)) continue;
      if (prevented || !tap.alone) continue;
      if (e.timeStamp - tap.timeStamp >= LONG_PRESS_MS) {
        if (!tap.pointerPrevented) focusForPress(tap.target);
        continue;
      }
      _tapped({ x: t.clientX, y: t.clientY, pointerId: TOUCH_ID_BASE + (t.identifier | 0), pointerPrevented: tap.pointerPrevented, timeStamp: e.timeStamp, focusMark: focusGeneration() });
    }
    if (type === "touchend" || type === "touchcancel") {
      for (let i = 0; i < changed.length; i++) {
        _contactTargets.delete("t" + changed[i].identifier);
        _mousePointered.delete(changed[i].identifier);
      }
      if (!e.touches || e.touches.length === 0) _touchDown = null;
    }
    if (type === "touchstart" && changed.length > 0) {
      const point = { x: changed[0].clientX, y: changed[0].clientY };
      _touchDown = { ...point, cancelled: !!(prevented || pointerPrevented), paired: false };
      const press = _undecided;
      if (press && _near(press, point.x, point.y)) {
        _touchDown.paired = true;
        _hostPairs = true;
        _touchAlone = false;
        _decide(press, _touchDown.cancelled ? "suppressed" : "compat");
      } else if (_press && _press.decision === "mouse" && _near(_press, point.x, point.y)) {
        // The touch came after the press had gone out as a mouse: this host does pair. The press stays a mouse press.
        _touchDown.paired = true;
        _hostPairs = true;
        _touchAlone = false;
      }
    }
  };
  if (typeof migo.onTouchStart === "function") migo.onTouchStart(_forwardTouch("touchstart"));
  if (typeof migo.onTouchMove === "function") migo.onTouchMove(_forwardTouch("touchmove"));
  if (typeof migo.onTouchEnd === "function") migo.onTouchEnd(_forwardTouch("touchend"));
  if (typeof migo.onTouchCancel === "function") migo.onTouchCancel(_forwardTouch("touchcancel"));

  let _mouseAt = null; // the host's latest mouse event
  // ---- Mouse -> DOM mouse events (pointer events first, synchronously; pointer.js). ----
  const _forwardMouse = (type, extra) => (reported) => {
    const e = _mouseInPage(reported);
    // A press its finger reported first has that finger's pointer events already; it makes none of its own.
    const pairedFirst = type === "mousedown" && !_press && _touchDown && !_touchDown.paired && _near(_touchDown, e.x, e.y);
    const skipPointers = pairedFirst || (_press && _press.touchPointers && type !== "mousedown");
    const pointerPrevented = skipPointers ? false : _pointers.mouse(type, e);
    if (type === "mousedown" && !_press) {
      // A press that never got its touch had none: it goes as a mouse before this one.
      if (_undecided) _decide(_undecided, "mouse");
      // focusMark: focus as the pointerdown's listeners left it, which its mousedown moves (_deliverMouse).
      const press = { x: e.x, y: e.y, buttons: new Set(), pointerPrevented, touchPointers: pairedFirst, decision: undefined, held: [], timer: 0, focusMark: focusGeneration(), counts: {}, targets: {} };
      _press = press;
      if (_touchDown && !_touchDown.paired && _near(_touchDown, e.x, e.y)) {
        // The finger came first.
        _touchDown.paired = true;
        _hostPairs = true;
        _touchAlone = false;
        press.decision = _touchDown.cancelled ? "suppressed" : "compat";
      } else if (_waitingTap && _near(_waitingTap, e.x, e.y)) {
        // The finger came first, and has lifted: this press is its tap's.
        clearTimeout(_waitingTap.timer);
        _waitingTap = null;
        _hostPairs = true;
        _touchAlone = false;
        press.decision = "compat";
      } else if (_hostPairs === false) {
        press.decision = "mouse";
      } else {
        _undecided = press;
        // The latest observation wins: a press with no touch says this host does not pair, a touch that comes for a
        // press already sent as a mouse says it does.
        press.timer = setTimeout(() => {
          _hostPairs = false;
          _decide(press, "mouse");
        }, PAIRING_WAIT_MS);
      }
    }
    const press = _press;
    if (press && type === "mousedown") press.buttons.add(e.button);
    if (press && type === "mouseup") {
      press.buttons.delete(e.button);
      if (press.buttons.size === 0) _press = null;
    }
    let buttons = 0;
    for (const held of _press ? _press.buttons : []) buttons |= buttonBit(held);
    const item = { type, src: e, extra: extra && extra(e), press, buttons, modifiers: { ..._modifiers } };
    _mouseAt = e;
    // A move with no button down belongs to no press, but keeps its place behind a press still waiting.
    const waiting = press ? press.decision === undefined ? press : null : _undecided;
    if (waiting) {
      waiting.held.push(press ? item : { ...item, press: null });
      return;
    }
    // After the touch events of this turn (the touch of a host that reports both at once is drained on a microtask).
    Promise.resolve().then().then(() => _deliverMouse(item));
  };
  if (typeof migo.onMouseDown === "function") migo.onMouseDown(_forwardMouse("mousedown"));
  if (typeof migo.onMouseMove === "function") migo.onMouseMove(_forwardMouse("mousemove", (e) => ({ movementX: e.movementX, movementY: e.movementY })));
  if (typeof migo.onMouseUp === "function") migo.onMouseUp(_forwardMouse("mouseup"));

  // ---- Wheel -> DOM wheel event (no touch equivalent, no compat gating). ----
  // The host's wheel says no position: it is where the mouse was last.
  if (typeof migo.onWheel === "function") {
    migo.onWheel((reported) => {
      const e = _mouseInPage(reported);
      const { x, y } = Number.isFinite(e.x) && Number.isFinite(e.y) ? e : _mouseAt || {};
      let buttons = 0;
      for (const held of _press ? _press.buttons : []) buttons |= buttonBit(held);
      const ev = new WheelEvent("wheel", {
        bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, buttons, ..._modifiers,
        ...wheelDeltas(e, globalThis.innerWidth || canvas.width, globalThis.innerHeight || canvas.height),
      });
      ev.timeStamp = e.timeStamp;
      _emit(ev, _elementAt(x, y));
    });
  }

  // ---- Physical keyboard -> DOM keydown/keyup. ------------------------------
  // HTML5 games listen via `window`/`document` addEventListener (WASD, arrows).
  // migo.onKeyDown/onKeyUp already carry DOM `key`/`code`/modifiers.
  // A keydown that produces a character, and that no listener cancelled, is followed by a keypress, as a browser
  // fires one (Ctrl and Meta chords produce none): the event text input reads in engines older than `beforeinput` --
  // Emscripten's SDL2 and GLFW take their text-input events from it.
  // A key event goes where a browser sends it: to the focused element (`document.activeElement`, which an element's
  // focus() sets -- Ebitengine and Godot focus their canvas and listen for keys on it), else <body>, bubbling through
  // its ancestors to document and window. Sent to document and window alone, a canvas's own listeners never heard a
  // key: Ebitengine's 2048 did not move a tile.
  const _keyTarget = () => {
    const focused = focusedElement();
    if (focused && focused !== document && typeof focused.dispatchEvent === "function") return focused;
    return document.body || canvas;
  };
  const _forwardKey = (type) => (e) => {
    const init = {
      bubbles: true, cancelable: true, composed: true,
      key: e.key, code: e.code,
      ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
      repeat: e.repeat,
    };
    for (const name of Object.keys(_modifiers)) _modifiers[name] = !!e[name];
    const ev = new KeyboardEvent(type, init);
    ev.timeStamp = e.timeStamp;
    _emit(ev, _keyTarget());
    if (type !== "keydown" || ev.defaultPrevented || e.ctrlKey || e.metaKey || !keyCharCode(e.key)) return;
    const press = new KeyboardEvent("keypress", init);
    press.timeStamp = e.timeStamp;
    _emit(press, _keyTarget());
  };
  if (typeof migo.onKeyDown === "function") migo.onKeyDown(_forwardKey("keydown"));
  if (typeof migo.onKeyUp === "function") migo.onKeyUp(_forwardKey("keyup"));

  // ---- IME composition -> DOM compositionstart/update/end. ------------------
  // CJK text input reads `event.data` (the running preedit) on these events.
  // migo publishes onComposition* with `{type, data}`.
  const _forwardComposition = (type) => (e) => {
    // Like keys: to the focused element (an <input> a game focused for text entry), bubbling to document and window.
    _emit(new CompositionEvent(type, { bubbles: true, cancelable: true, data: e.data }), _keyTarget());
  };
  if (typeof migo.onCompositionStart === "function") migo.onCompositionStart(_forwardComposition("compositionstart"));
  if (typeof migo.onCompositionUpdate === "function") migo.onCompositionUpdate(_forwardComposition("compositionupdate"));
  if (typeof migo.onCompositionEnd === "function") migo.onCompositionEnd(_forwardComposition("compositionend"));

  // ---- App lifecycle -> DOM Page Visibility (document.hidden + change event). -
  // HTML5 games pause audio and their loop on `visibilitychange` and read
  // `document.hidden`. migo fires onShow/onHide; wire them to the visibility
  // state and event. The state is set BEFORE dispatch so a handler reading
  // `document.hidden` sees the new value, as the spec requires.
  const _setVisibility = (hidden) => {
    setDocumentVisibility(hidden ? "hidden" : "visible");
    const ev = new Event("visibilitychange", { bubbles: true, cancelable: false });
    ev.target = document;
    document.dispatchEvent(ev);
    // What a listener saved, too: a hidden game may not be given another turn.
    if (hidden) sendLocalStorage();
  };
  if (typeof migo.onHide === "function") {
    migo.onHide(() => {
      // The release of a key held as the game went away is never told.
      for (const name of Object.keys(_modifiers)) _modifiers[name] = false;
      _setVisibility(true);
    });
  }
  if (typeof migo.onShow === "function") migo.onShow(() => _setVisibility(false));

  // 2b. Gamepad connection events. Browsers fire these on window only -- not on
  //     document and not on the canvas -- so unlike touch above this routes to
  //     exactly one target.
  connectGamepadEvents((event) => {
    _winTarget.dispatchEvent(event);
  });

  // 2c. A promise rejected with no handler: `unhandledrejection` at the window, then its handler attribute
  //     (promise-rejection.js). What a handler throws is reported, as any listener's is.
  connectUnhandledRejections((event) => {
    event.target = globalThis;
    _winTarget.dispatchEvent(event);
  });

  // 2d. An exception nothing caught: `error` at the window, then its handler attribute, called as that one is --
  //     (message, filename, lineno, colno, error) -- and cancelling the event when it returns true (uncaught-errors.js).
  connectUncaughtErrors((event) => {
    event.target = globalThis;
    _winTarget.dispatchEvent(event);
  });

  // 3. Publish the BOM/DOM surface on globalThis. Properties go through
  //    Object.defineProperty so that subsequent assignment by engine code
  //    (e.g. `window.innerWidth = ...`) works (writable: true).
  const surface = {
    // BOM scalars (data values, snapshotted; bom.js refreshes on resize)
    innerWidth: bom.innerWidth, innerHeight: bom.innerHeight,
    outerWidth: bom.outerWidth, outerHeight: bom.outerHeight,
    screenWidth: bom.screenWidth, screenHeight: bom.screenHeight,
    devicePixelRatio: bom.devicePixelRatio,
    screen: bom.screen,
    // Nothing scrolls: the game is the viewport. Engines add these to a touch's page coordinates.
    pageXOffset: 0, pageYOffset: 0, scrollX: 0, scrollY: 0,
    // The page's origin is https://game (origin.js): a secure context, as an https page is. Not cross-origin isolated:
    // no host sends the headers that would make SharedArrayBuffer a page's to use.
    isSecureContext: true, crossOriginIsolated: false,
    scrollTo() {}, scroll() {}, scrollBy() {},
    // The game's window is the focused one while it is shown, so focusing it does nothing and so does blurring it
    // (Excalibur focuses the window when it starts).
    focus() {}, blur() {},
    getComputedStyle,
    // Every handler attribute a window has (event-handlers.js), `null` until the page sets one -- the touch ones too:
    // `'ontouchstart' in window` is how engines tell a touch screen from a mouse (navigator.maxTouchPoints is 5).
    ...windowEventHandlers(globalThis),
    // BOM stubs
    navigator, location,
    // DOM
    document,
    ...windowMembers(history),
    // Constructors / classes
    Navigator, Screen: bom.Screen, History,
    HTMLElement, Element, Node, DocumentFragment, ShadowRoot, Document, HTMLDocument, XMLDocument, DocumentType, DOMImplementation, CharacterData, Text, Comment, CDATASection, ProcessingInstruction,
    HTMLImageElement, HTMLCanvasElement, HTMLAudioElement,
    HTMLMediaElement, HTMLVideoElement, HTMLStyleElement, HTMLLinkElement, HTMLScriptElement, HTMLTemplateElement, HTMLInputElement, HTMLTextAreaElement,
    HTMLFormElement,
    CustomElementRegistry, customElements,
    ...htmlInterfaces(),
    SVGElement, SVGTextContentElement,
    EventTarget, Event, UIEvent, Touch, TouchEvent, MouseEvent, PointerEvent, WheelEvent, KeyboardEvent, CompositionEvent, DeviceMotionEvent, DeviceOrientationEvent, GamepadEvent,
    FocusEvent, InputEvent, SubmitEvent, PopStateEvent, HashChangeEvent,
    Image, Audio,
    UserActivation, MediaDevices, Clipboard, Permissions, PermissionStatus, StorageManager, WakeLock, WakeLockSentinel, PluginArray, MimeTypeArray,
    AbstractRange, Range, StaticRange, Selection, getSelection, BroadcastChannel, ToggleEvent,
    speechSynthesis, SpeechSynthesis, SpeechSynthesisUtterance, SpeechSynthesisEvent, SpeechSynthesisErrorEvent,
    XMLHttpRequest, XMLHttpRequestEventTarget, XMLHttpRequestUpload, WebSocket, EventSource, FileReader,
    Storage, localStorage, sessionStorage,
    // window EventTarget surface (touch/resize/etc.). Games commonly do
    // `window.addEventListener('touchstart', ...)`.
    addEventListener: (type, listener, opts) => { _winTarget.addEventListener(type, listener, opts); motion.listenersChanged(String(type)); },
    removeEventListener: (type, listener, opts) => { _winTarget.removeEventListener(type, listener, opts); motion.listenersChanged(String(type)); },
    dispatchEvent: (event) => _winTarget.dispatchEvent(event),
  };

  // `Intl` is absent under Migo's no-i18n V8; provide the polyfill, but never
  // clobber a real `Intl` (e.g. a future ICU-enabled build or a host browser).
  if (!globalThis.Intl) surface.Intl = Intl;

  // Standard globals a browser has and Migo's V8 does not. Published only when absent, so a host that has the real
  // ones (a browser, Node under test) keeps them.
  if (typeof globalThis.DOMException !== "function") surface.DOMException = DOMException;
  // window.postMessage: a message to the window, a task of its own (window-post-message.js). The engine's global of that name is
  // the open data context's `postMessage(message)`, which `migo.postMessage` keeps (a mini-game platform's name, not the web's):
  // over that one, not over any other a host has.
  if (typeof globalThis.postMessage !== "function" || (globalThis.migo && globalThis.migo.postMessage === globalThis.postMessage)) {
    surface.postMessage = windowPostMessage({
      window: globalThis,
      origin: ORIGIN,
      deliver(event) {
        _winTarget.dispatchEvent(event);
      },
    });
  }
  if (typeof globalThis.atob !== "function") surface.atob = atob;
  if (typeof globalThis.btoa !== "function") surface.btoa = btoa;
  // Loaders assume these: TextDecoder for JSON and glTF, Blob and fetch for assets, AbortController for cancelling them.
  // DOMParser and XMLSerializer: Egret builds a parser while its web platform loads; Cocos and Laya read .fnt/.tmx/.plist with them.
  // Worker: PixiJS v8 loads textures through one; three.js's and Babylon's decoders run in one (worker.js).
  // FontFace: PixiJS's web-font loader, and any game that loads a font the way a page does (font-face.js).
  // ReadableStream: a body read as it arrives, and a body made of one (Godot's loader, three.js's FileLoader; streams.js);
  // WritableStream, TransformStream, CompressionStream and DecompressionStream: a body inflated through a pipe
  // (PlayCanvas, melonJS), a save compressed (compression.js).
  // CustomEvent and ErrorEvent (events.js); MessageChannel, MessagePort, MessageEvent: a scheduler's task source and a
  // conversation's two ends (message-channel.js); OffscreenCanvas: a host canvas in no document (offscreen-canvas.js).
  // Attr and NamedNodeMap: what `element.attributes` holds (attributes.js). PerformanceTiming and PerformanceNavigation:
  // what `performance.timing` and `performance.navigation` are (navigation-timing.js).
  // The CSSOM's interfaces: a page adds a rule -- most often an @font-face -- through a <style>'s sheet (cssom.js).
  const standard = { Attr, NamedNodeMap, HTMLCollection, NodeList, DOMRectList, PerformanceTiming, PerformanceNavigation, CSSStyleDeclaration, StyleSheet, CSSStyleSheet, StyleSheetList, CSSRuleList, CSSRule, CSSStyleRule, CSSGroupingRule, CSSConditionRule, CSSMediaRule, CSSSupportsRule, CSSLayerBlockRule, CSSLayerStatementRule, CSSImportRule, CSSPropertyRule, CSSNestedDeclarations, CSSFontFaceRule, CSSKeyframesRule, CSSKeyframeRule, Animation, AnimationEffect, AnimationTimeline, DocumentTimeline, KeyframeEffect, CSSAnimation, CSSTransition, AnimationEvent, TransitionEvent, AnimationPlaybackEvent, MediaList, TextEncoder, TextDecoder, Blob, File, FormData, AbortController, AbortSignal, Headers, Request, Response, fetch, DOMParser, XMLSerializer, NodeFilter, NodeIterator, TreeWalker, Worker, FontFace, FontFaceSet, FontFaceSetLoadEvent, ReadableStream, ReadableStreamDefaultReader, WritableStream, WritableStreamDefaultWriter, TransformStream, CompressionStream, DecompressionStream, ProgressEvent, ScreenOrientation, ResizeObserver, ResizeObserverEntry, ResizeObserverSize, IntersectionObserver, IntersectionObserverEntry, MutationObserver, MutationRecord, CustomEvent, ErrorEvent, CloseEvent, PromiseRejectionEvent, MessageChannel, MessagePort, MessageEvent, OffscreenCanvas };
  for (const name of Object.keys(standard)) {
    if (typeof globalThis[name] === "undefined") surface[name] = standard[name];
  }
  // matchMedia: Defold's loader watches the pixel ratio through one, and engines size their UI by orientation and width
  // (match-media.js). Answered against this window's metrics.
  if (typeof globalThis.matchMedia !== "function") {
    surface.matchMedia = createMatchMedia(globalThis);
    surface.MediaQueryList = MediaQueryList;
  }
  // crypto.getRandomValues / randomUUID: content calls them synchronously (Emscripten's /dev/urandom and getentropy --
  // Godot's mbedTLS entropy -- uuid, nanoid); the platform's random source answers through a callback, so they come from
  // a ChaCha20 generator keyed from it (crypto.js).
  const random = installCrypto(globalThis);
  if (random) {
    surface.crypto = random.crypto;
    if (typeof globalThis.Crypto === "undefined") surface.Crypto = random.Crypto;
  }
  // AudioWorklet: the platform's WebAudioContext has none; Godot 4's web export loads a processor whatever its audio
  // driver. Run on the runtime's ScriptProcessorNode (audio-worklet.js); AudioWorkletNode is the window global.
  const worklet = installAudioWorklet(globalThis);
  if (worklet.AudioWorkletNode && typeof globalThis.AudioWorkletNode === "undefined") surface.AudioWorkletNode = worklet.AudioWorkletNode;
  // IndexedDB: a Unity build mounts its persistent data path on it (emscripten's IDBFS) and aborts without one; Godot,
  // Construct and localForage keep saves there. Kept in the game's user data (idb/api.js).
  if (typeof globalThis.indexedDB === "undefined") {
    surface.indexedDB = createIndexedDB(fileStorage(globalThis.migo));
    Object.assign(surface, {
      IDBFactory, IDBDatabase, IDBTransaction, IDBObjectStore, IDBIndex, IDBCursor, IDBCursorWithValue, IDBKeyRange,
      IDBRequest, IDBOpenDBRequest, IDBVersionChangeEvent, DOMStringList,
    });
  }
  // `URL.createObjectURL` throws in the runtime's URL; Phaser 3 loads all its images through it. And `createImageBitmap`
  // takes a Blob (Pixi: fetch -> blob -> createImageBitmap).
  installObjectURLs(globalThis.URL);
  if (typeof globalThis.createImageBitmap === "function" && !globalThis.createImageBitmap._migoBlobAware) {
    const wrapped = wrapCreateImageBitmap(globalThis.createImageBitmap);
    wrapped._migoBlobAware = true;
    surface.createImageBitmap = wrapped;
  }

  // Those a browser's window has with no way to set them, so that giving them something else does nothing: Cordova's script puts
  // an object of its own, made from the navigator, in its place, and its `userAgent` is an illegal invocation.
  const readOnly = new Set(["document", "navigator", "history", "localStorage", "sessionStorage", "crypto", "indexedDB", "customElements",
    "speechSynthesis", "styleMedia", "frameElement", "closed", "isSecureContext", "crossOriginIsolated"]);
  for (const key of Object.keys(surface)) {
    const value = surface[key];
    try {
      Object.defineProperty(globalThis, key, readOnly.has(key) ? { get: () => value, set: undefined, enumerable: true, configurable: true }
        : { value, writable: true, enumerable: true, configurable: true });
    } catch {
      // some host-defined globals may be non-configurable; skip them.
    }
  }

  // 4. Window self-references that engines depend on, and the global object a Window (window.js).
  if (typeof globalThis.Window !== "function") {
    globalThis.Window = Window;
    adoptWindowPrototype(globalThis);
  }
  // `Object.prototype.toString.call(window)` is "[object Window]", how Konva (`Konva.isBrowser`) tells a browser from a
  // server: answered "[object Object]", it built no DOM, and its layers' canvases never reached the document. Through
  // Window.prototype where the global took it, on the global itself where it could not.
  if (Object.prototype.toString.call(globalThis) !== "[object Window]") {
    try {
      Object.defineProperty(globalThis, Symbol.toStringTag, { value: "Window", configurable: true });
    } catch {
      // a host that forbids it keeps its own tag
    }
  }
  installPointerLock(document);
  // `window.event`, and `window.orientation` with its `orientationchange` (window-attributes.js).
  installWindowEvent(globalThis);
  installWindowOrientation(globalThis, bom.screen);
  installPopover(HTMLElement);
  // The device's motion: `devicemotion` from its accelerometer and gyroscope while the window listens (device-motion.js).
  motion = installDeviceMotion(globalThis, _winTarget);
  // An element with an id is a property of the window: `<canvas id=c1>` is the identifier `c1` (named-properties.js).
  // Not the screen while no page has it in its document: getElementById answers it as a convenience, not as a browser does.
  installNamedProperties(globalThis, (name) => {
    const element = document.getElementById(name);
    return element === canvas && !element.isConnected ? null : element;
  });
  if (!globalThis.window) globalThis.window = globalThis;
  if (!globalThis.self) globalThis.self = globalThis;
  if (!globalThis.parent) globalThis.parent = globalThis;
  if (!globalThis.top) globalThis.top = globalThis;

  // 5. addEventListener on the window: route to document.
  if (typeof globalThis.addEventListener !== "function") {
    globalThis.addEventListener = (t, l) => document.addEventListener(t, l);
    globalThis.removeEventListener = (t, l) => document.removeEventListener(t, l);
    globalThis.dispatchEvent = (e) => document.dispatchEvent(e);
  }

  // performance.timing / performance.navigation, the document's load as Navigation Timing Level 1 gives it
  // (navigation-timing.js); its moments start here, as the document is made.
  installNavigationTiming();

  // 6. What the window shows: the canvases in the document (display.js). The page's frame callbacks run here, so the
  //    screen can show a canvas the engine put in the document once they have drawn.
  installDisplay(globalThis, document);
  // The prefixed names a browser keeps beside the standard ones, over the functions installed by now (prefixed-aliases.js).
  installPrefixedAliases(globalThis, Element.prototype, document);
  // A resize of the window is a size an observed element may have changed with (resize-observer.js).
  globalThis.visualViewport.followWindow();
  globalThis.addEventListener("resize", requestResizeCheck);
  globalThis.addEventListener("resize", requestIntersectionCheck);

  // 7. The document's life: the readyState walk "loading" -> "interactive" -> "complete", DOMContentLoaded and `load`, each
  //    when what it waits for is there (document-load.js). Browser engines boot from them: Phaser's game entry is
  //    `window.addEventListener('load', () => new Phaser.Game(cfg))`. The adapter and the page's first script run in one
  //    turn, so the walk begins in the next task (step 8). Once: the whole block is guarded by `__migoWebAdapterInjected`.
  const _setReadyState = (state) => {
    setMember(document, "readyState", state);
    const ev = { type: "readystatechange", target: document, currentTarget: document };
    document.dispatchEvent(ev);
  };
  // Each step is a moment of `performance.timing` (navigation-timing.js).
  const _documentSteps = {
    interactive() {
      // The document is ready from here: canvases engines create now (Phaser boots on DOMContentLoaded, a module makes its
      // renderer as it runs) are display candidates; the ones made while the script loaded were feature probes (document.js).
      document._domReady = true;
      noteDocumentMoment("domInteractive");
      _setReadyState("interactive");
    },
    content() {
      const domReady = { type: "DOMContentLoaded", target: document, currentTarget: document };
      noteDocumentMoment("domContentLoadedEventStart");
      document.dispatchEvent(domReady);
      _winTarget.dispatchEvent(domReady); // some libs listen for it on window
      noteDocumentMoment("domContentLoadedEventEnd");
    },
    complete() {
      noteDocumentMoment("domComplete");
      _setReadyState("complete");
      const load = { type: "load", target: globalThis, currentTarget: globalThis };
      noteDocumentMoment("loadEventStart");
      _winTarget.dispatchEvent(load);     // window 'load' listeners
      document.dispatchEvent(load);        // and document, for engines that listen there
      noteDocumentMoment("loadEventEnd");
    },
  };
  // 7a. The members of the page's own objects on their interfaces, now that they are all there (interface-members.js).
  membersOnInterface(document, Document.prototype, ["location"]);
  membersOnInterface(navigator, Navigator.prototype);
  membersOnInterface(bom.screen, Screen.prototype);
  membersOnInterface(history, History.prototype);
  // 7b. The members of every interface the global scope holds, enumerable as WebIDL has them (interfaces.js).
  exposeInterfaces(globalThis, ["CSSStyleDeclaration"]);

  // 8. What a worker's global scope reads from this one (worker.js): the platform's names, which are all here now, and
  //    nothing the game defines from here on.
  settlePlatformNames();

  walkDocument(_documentSteps);
}

export default globalThis;
