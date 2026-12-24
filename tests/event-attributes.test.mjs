// The attributes of the event interfaces are accessors on their prototypes (WebIDL 3.7.6), not fields of each event.
// `"key" in KeyboardEvent.prototype` is how a page finds out whether a browser has one; a polyfill for one that has not
// defines a read-only accessor there, and an event whose constructor assigned a field then threw.
// Run with `node tests/event-attributes.test.mjs`.

import assert from "node:assert/strict";
import {
  Event, UIEvent, MouseEvent, PointerEvent, WheelEvent, KeyboardEvent, TouchEvent, ProgressEvent, CustomEvent, ErrorEvent,
  CloseEvent, FocusEvent, InputEvent, CompositionEvent,
} from "../src/events.js";
import { MessageEvent } from "../src/message-channel.js";
import { PopStateEvent, HashChangeEvent } from "../src/history.js";

let failures = 0;
function test(name, fn) {
  try { fn(); console.log("ok -", name); } catch (error) { failures++; console.error("FAIL -", name, "\n   ", error.message); }
}

const ATTRIBUTES = [
  [Event, "type target currentTarget bubbles cancelable composed timeStamp defaultPrevented"],
  [UIEvent, "view detail which"],
  [MouseEvent, "clientX clientY pageX pageY screenX screenY x y offsetX offsetY layerX layerY button buttons movementX movementY relatedTarget ctrlKey shiftKey altKey metaKey fromElement toElement"],
  [PointerEvent, "pointerId width height pressure tangentialPressure tiltX tiltY twist pointerType isPrimary"],
  [WheelEvent, "deltaX deltaY deltaZ deltaMode wheelDelta wheelDeltaX wheelDeltaY"],
  [KeyboardEvent, "key code location repeat isComposing charCode keyCode ctrlKey shiftKey altKey metaKey"],
  [TouchEvent, "touches targetTouches changedTouches ctrlKey shiftKey altKey metaKey"],
  [ProgressEvent, "lengthComputable loaded total"],
  [CustomEvent, "detail"], [ErrorEvent, "message filename lineno colno error"], [CloseEvent, "wasClean code reason"],
  [FocusEvent, "relatedTarget"], [InputEvent, "data inputType isComposing"], [CompositionEvent, "data"],
  [MessageEvent, "data origin lastEventId source ports"], [PopStateEvent, "state"], [HashChangeEvent, "oldURL newURL"],
];

test("each attribute is an accessor on its interface's prototype, and an event has none of its own", () => {
  for (const [Interface, names] of ATTRIBUTES) {
    const event = new Interface("x", {});
    for (const name of names.split(" ")) {
      const own = Object.getOwnPropertyDescriptor(Interface.prototype, name);
      assert.ok(own && own.get, `${Interface.name}.prototype.${name}`);
      assert.equal(Object.hasOwn(event, name), false, `${Interface.name}'s own ${name}`);
    }
  }
});

test("a page's read-only accessor on the prototype does not stop an event from being made", () => {
  // keyboardevent-key-polyfill, for a browser without `key`.
  if (!("key" in KeyboardEvent.prototype)) Object.defineProperty(KeyboardEvent.prototype, "key", { get() { return "polyfilled"; } });
  assert.equal(new KeyboardEvent("keydown", { key: "a" }).key, "a");
});

test("two events keep their values apart", () => {
  const a = new MouseEvent("mousemove", { clientX: 1 });
  const b = new MouseEvent("mousemove", { clientX: 2 });
  assert.deepEqual([a.clientX, b.clientX, a.pageX, b.x], [1, 2, 1, 2]);
});

test("which: the button of a press, the button held in a move, a key's keyCode", () => {
  assert.deepEqual([0, 1, 2].map((button) => new MouseEvent("mousedown", { button }).which), [1, 2, 3]);
  assert.deepEqual([0, 1, 2, 4].map((buttons) => new MouseEvent("mousemove", { buttons }).which), [0, 1, 3, 2]);
  assert.equal(new KeyboardEvent("keydown", { keyCode: 65 }).which, 65);
});

test("offsetX and offsetY are measured from inside the target's border", () => {
  const target = { getBoundingClientRect: () => ({ left: 100, top: 50 }), clientLeft: 2, clientTop: 3 };
  const event = new MouseEvent("mousedown", { clientX: 130, clientY: 90 });
  assert.deepEqual([event.offsetX, event.offsetY], [130, 90], "without a target, from the page's origin");
  event.target = target;
  assert.deepEqual([event.offsetX, event.offsetY], [28, 37]);
});

test("the wheel's old deltas are the new ones turned round, and the constants are on both", () => {
  const event = new WheelEvent("wheel", { deltaY: 100 });
  assert.deepEqual([event.wheelDelta, event.wheelDeltaY, event.wheelDeltaX], [-100, -100, 0]);
  assert.equal(new WheelEvent("wheel", { deltaY: 100, wheelDeltaY: -120 }).wheelDelta, -120);
  assert.deepEqual([WheelEvent.DOM_DELTA_LINE, WheelEvent.prototype.DOM_DELTA_LINE], [1, 1]);
  assert.deepEqual([KeyboardEvent.DOM_KEY_LOCATION_NUMPAD, KeyboardEvent.prototype.DOM_KEY_LOCATION_NUMPAD], [3, 3]);
});

if (failures > 0) { console.error(`\n${failures} failing`); process.exit(1); }
console.log("\nevent-attributes: ok");
