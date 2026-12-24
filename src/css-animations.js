// CSS animations and transitions (CSS Animations 1, CSS Transitions 1): what an element's `animation` and `transition` start
// when its style changes. A page waits for them as often as it shows them -- a splash screen that goes at its
// `animationend`, a menu whose `transitionend` begins the game -- and there they never came.
//
// The styles have changed as of the end of a frame, or when a script reads one or a size in between (`flush`). What was
// before is then what was at the last such moment, so what a script sets and sets again in one go starts nothing. Every
// change of an element's class or style is told of as it is made (animated-values.js), and the cascade's version moves with
// the tree, the other attributes and the sheets: with none of these there is nothing to look at, and a page whose sheets and
// styles say nothing of animations is never looked at.
//
// Not done: the animations of pseudo-elements, which the adapter does not draw; a transition an ancestor's class starts on an
// element no rule gave a transition before; `transition-behavior`, `@starting-style`.
import { watchStyles, withClass } from "./animated-values.js";
import { animationText, computedValue, transformOf } from "./computed-style.js";
import { INHERITED, INITIAL_VALUES } from "./computed-properties.js";
import { easingOf } from "./css-easing.js";
import { interpolation } from "./css-interpolate.js";
import { keyOf, withDeclarations } from "./css-style.js";
import { splitTopLevel } from "./cssom.js";
import { keysOf } from "./query.js";
import { flatParent, shadowRoots } from "./shadow-tree.js";
import { allAnimations, animatedStylesChanged, animationsOf, cancelStyleAnimation, CSSAnimation, CSSTransition, keyframesFrom, valueOf } from "./web-animations.js";
import { cascadeOf, cascadeVersion, keyframesNamed, keysAnimated, sheetsStamp, withBaseStyles } from "./style-sheets.js";

const SAYS = /^(?:webkit)?(?:animation|transition)/i;

const owners = new WeakMap();        // an element's CSSStyleDeclaration -> the element
const animated = new WeakSet();      // the elements whose own style has said something of animations
/// Tells whose style `style` is.
export function ownStyle(element, style) { owners.set(style, element); }

const tracked = new Map();           // element -> { lineage, rendered, values, animations, transitions }
const touched = new Map();           // element -> { styles: Map(key -> old), klass } since the last look
let known = new WeakSet();           // the elements that were in the document at the last look that walked it
let watching = false;                // the page animates something
let wide = false;                    // a change that others than its element may see
let classes = false;
let seen = { version: -1, width: 0, height: 0, sheets: "" }; // the cascade's version and the window at the last look
let keys = new Set();
let keysAt = -1;
let wake = () => {};
/// `request()` has a frame come, for a change to be looked at in.
export function setStyleWake(request) { wake = request; }

const moved = () => seen.version !== cascadeVersion() || seen.width !== globalThis.innerWidth || seen.height !== globalThis.innerHeight;
const asSeen = () => ({ version: cascadeVersion(), width: globalThis.innerWidth, height: globalThis.innerHeight });

function touch(element) {
  let was = touched.get(element);
  if (was === undefined) {
    if (touched.size === 0) wake();
    touched.set(element, (was = { styles: new Map(), klass: null }));
  }
  return was;
}

watchStyles({
  style(style, key, old) {
    const says = SAYS.test(key);
    if (!watching && !says) return;
    const element = owners.get(style);
    if (element === undefined) return;
    if (says && !animated.has(element)) {
      animated.add(element);
      if (!watching) { watching = true; look(true); }
    }
    const { styles } = touch(element);
    if (!styles.has(key)) styles.set(key, old);
    if (key === "display" || key.startsWith("--") || INHERITED.has(key)) wide = true;
  },
  klass(element, old) {
    if (!watching) return;
    const was = touch(element);
    if (was.klass === null) was.klass = old;
    classes = true;
  },
  flush,
});

let looking = false;
function flush() {
  if (looking || (touched.size === 0 && !moved())) return;
  look(false);
}

// Every element of the document, its shadow trees' among them, that a rule or its own style may animate.
function candidates() {
  const found = [];
  const inDocument = new WeakSet();
  const walk = (node) => {
    for (const child of node.childNodes ?? []) {
      if (child.nodeType !== 1) continue;
      inDocument.add(child);
      if (animated.has(child) || keys.has("*") || (keys.size > 0 && keysOf(child).some((key) => keys.has(key)))) found.push(child);
      walk(child);
    }
  };
  const root = globalThis.document?.documentElement;
  if (root) walk({ childNodes: [root] });
  for (const shadow of shadowRoots()) if (shadow.host?.isConnected) walk(shadow);
  return { found, inDocument };
}

// Looks at what has changed. `first`: only at which elements there are, before the first thing is said of an animation.
function look(first) {
  looking = true;
  try {
    const now = asSeen();
    const everywhere = moved();
    if (keysAt !== cascadeVersion()) {
      keysAt = cascadeVersion();
      keys = keysAnimated();
      if (keys.size > 0) watching = true;
    }
    if (!watching) { seen = { ...now, sheets: "" }; touched.clear(); return; }
    animatedStylesChanged();
    let elements;
    const before = known;
    if (everywhere || classes) {
      const { found, inDocument } = candidates();
      elements = new Set([...found, ...tracked.keys()]);
      known = inDocument;
    } else {
      elements = new Set(wide ? tracked.keys() : []);
      for (const element of touched.keys()) if (tracked.has(element) || animated.has(element)) elements.add(element);
    }
    if (first) return;
    // Without a word on an element, its animations stand while its cascade, and that of all it is in, is what it was.
    const sheets = everywhere ? sheetsStamp() : seen.sheets;
    const all = wide || sheets !== seen.sheets || seen.width !== now.width || seen.height !== now.height;
    const work = [];
    withBaseStyles(() => {
      for (const element of elements) {
        const state = tracked.get(element);
        const was = touched.get(element);
        if (state !== undefined && was === undefined && !all && element.isConnected && lineage(element).every((cascade, i) => cascade === state.lineage[i])) continue;
        work.push([element, state, was, styleOf(element)]);
      }
    });
    for (const [element, state, was, next] of work) {
      if (next === null) {
        if (state !== undefined) { end(state); tracked.delete(element); }
        continue;
      }
      const started = state ?? { lineage: [], rendered: false, values: null, animations: [], transitions: new Map() };
      if (state === undefined && was !== undefined && before.has(element)) {
        started.values = valuesBefore(element, was, next);
        started.rendered = started.values !== null;
      }
      runTransitions(element, started, next);
      runAnimations(element, started, next);
      Object.assign(started, { lineage: next.lineage, rendered: next.rendered, values: next.values });
      tracked.set(element, started);
    }
    seen = { ...now, sheets };
  } finally {
    if (!first) { touched.clear(); wide = classes = false; }
    looking = false;
  }
}

function end(state) {
  for (const animation of state.animations) cancelStyleAnimation(animation);
  for (const { animation } of state.transitions.values()) cancelStyleAnimation(animation);
  state.animations = [];
  state.transitions.clear();
}

// ---- what an element's style says -------------------------------------------------------------------------------------------

const list = (text) => splitTopLevel(text, ",").map((part) => part.trim());
const said = (element, prefix, names) => {
  const lists = names.map((name) => list(computedValue(element, `${prefix}${name}`)));
  return (i) => lists.map((values) => values[i % values.length]);
};
const ms = (seconds) => parseFloat(seconds) * 1000; // as every time computes

const SIDES = ["Top", "Right", "Bottom", "Left"];
const sides = (prefix, suffix = "") => SIDES.map((side) => `${prefix}${side}${suffix}`);
// The longhands of the shorthands a transition is given.
const PARTS = {
  margin: sides("margin"), padding: sides("padding"), inset: ["top", "right", "bottom", "left"],
  border: [...sides("border", "Width"), ...sides("border", "Color")],
  borderWidth: sides("border", "Width"), borderColor: sides("border", "Color"),
  borderRadius: ["borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius"],
  background: ["backgroundColor", "backgroundPosition", "backgroundSize"],
  outline: ["outlineColor", "outlineWidth"], flex: ["flexGrow", "flexShrink", "flexBasis"], gap: ["rowGap", "columnGap"],
  font: ["fontSize", "fontWeight", "lineHeight"], textDecoration: ["textDecorationColor"],
};
for (const side of SIDES) PARTS[`border${side}`] = [`border${side}Width`, `border${side}Color`];
const longhandsOf = (key) => PARTS[key] ?? [key];
const unprefixed = (name) => keyOf(name.trim().replace(/^-(?:webkit|moz|ms|o)-/i, ""));

/// What the style of an element, its animations aside, has it do: `animations` [{ name, ...timing }], `transitions` property ->
/// its timing, and `values`, each property's that a transition is of. null where it has nothing to do with either.
function styleOf(element) {
  if (!element.isConnected) return null;
  const cascade = cascadeOf(element);
  const names = list(computedValue(element, "animationName"));
  const properties = list(computedValue(element, "transitionProperty"));
  const timing = said(element, "transition", ["Duration", "Delay", "TimingFunction"]);
  const transitions = new Map();
  const values = new Map();
  const everything = () => {
    const said = new Set([...cascade.normal.keys(), ...cascade.important.keys(), ...Object.keys(element.style ?? {}), ...(tracked.get(element)?.values?.keys() ?? [])]);
    return new Set([...said].filter((key) => !SAYS.test(key) && !key.startsWith("--")).flatMap(longhandsOf));
  };
  properties.forEach((property, i) => {
    const [duration, delay, easing] = timing(i);
    const length = { duration: Math.max(0, ms(duration)), delay: ms(delay), easing };
    if (property.toLowerCase() === "none") return;
    for (const key of property.toLowerCase() === "all" ? everything() : longhandsOf(unprefixed(property))) transitions.set(key, length);
  });
  const lasts = [...transitions.values()].some(({ duration, delay }) => duration + delay > 0);
  if (names.every((name) => name.toLowerCase() === "none") && !lasts && !tracked.has(element)) return null;
  const rendered = isRendered(element);
  if (lasts && rendered) for (const key of transitions.keys()) values.set(key, animationText(element, key, null));
  const animations = [];
  if (rendered) {
    const each = said(element, "animation", ["Duration", "Delay", "TimingFunction", "IterationCount", "Direction", "FillMode", "PlayState"]);
    names.forEach((quoted, i) => {
      const name = quoted.replace(/^(["'])(.*)\1$/, "$2");
      const rule = name === quoted && name.toLowerCase() === "none" ? null : keyframesNamed(element, name);
      if (rule === null) return;
      const [duration, delay, easing, count, direction, fill, state] = each(i);
      animations.push({
        name, rule, text: rule.cssText, easing, paused: state.toLowerCase() === "paused", place: i,
        timing: { duration: /^auto$/i.test(duration) ? 0 : Math.max(0, ms(duration)), delay: ms(delay), iterations: /^infinite$/i.test(count) ? Infinity : Math.max(0, Number(count)), direction: direction.toLowerCase(), fill: fill.toLowerCase() },
      });
    });
  }
  return { lineage: lineage(element), rendered, animations, transitions, values };
}

// The cascade of an element and of each it is in.
function lineage(element) {
  const cascades = [];
  for (let node = element; node && node.nodeType === 1; node = flatParent(node)) cascades.push(cascadeOf(node));
  return cascades;
}

function isRendered(element) {
  for (let node = element; node && node.nodeType === 1; node = flatParent(node)) if (computedValue(node, "display") === "none") return false;
  return true;
}

/// The values of what `next` has transitions of, as they were before the changes `was`; null where it was not rendered.
function valuesBefore(element, was, next) {
  const read = () => withBaseStyles(() => (isRendered(element)
    ? new Map([...next.transitions.keys()].map((key) => [key, animationText(element, key, null)])) : null));
  const styled = was.styles.size > 0 ? () => withDeclarations(element.style, was.styles, read) : read;
  return was.klass === null ? styled() : withClass(element, was.klass, styled);
}

// ---- transitions (CSS Transitions 1, 3) ------------------------------------------------------------------------------------

function runTransitions(element, state, next) {
  const { transitions } = state;
  for (const [key, { animation, to }] of transitions) {
    // Over: its element has what it led to.
    if (animation.playState === "finished" || animation.playState === "idle") { if (next.values.get(key) !== to || !next.transitions.has(key)) transitions.delete(key); continue; }
    if (!next.rendered || !next.transitions.has(key)) { cancelStyleAnimation(animation); transitions.delete(key); }
  }
  if (!next.rendered || !state.rendered || state.values === null) return;
  for (const [key, timing] of next.transitions) {
    const to = next.values.get(key);
    if (to === undefined) continue;
    const lasts = timing.duration + timing.delay > 0;
    const running = transitions.get(key);
    const live = running !== undefined && running.animation.playState !== "finished" && running.animation.playState !== "idle";
    if (live) {
      if (running.to === to) continue;
      const from = valueOf(running.animation, key) ?? running.from;
      const come = easingOf(running.easing)(running.animation.effect.getComputedTiming().progress ?? 0);
      cancelStyleAnimation(running.animation);
      transitions.delete(key);
      if (!lasts || from === to || !changes(element, key, from, to)) continue;
      if (running.reversing === to) {
        // Turned back: it takes of its time what it had come of the way.
        const part = Math.min(1, Math.abs(come * running.part + 1 - running.part));
        start(element, state, key, from, to, { ...timing, duration: timing.duration * part, delay: timing.delay < 0 ? timing.delay * part : timing.delay }, running.to, part);
      } else start(element, state, key, from, to, timing, from, 1);
      continue;
    }
    const from = state.values.has(key) ? state.values.get(key) : unsaid(element, key);
    if (!lasts || from === to || !changes(element, key, from, to)) continue;
    if (state.animations.some((animation) => [...animation.effect._properties].includes(key))) continue;
    start(element, state, key, from, to, timing, from, 1);
  }
}

// The value of a property nothing said anything of.
function unsaid(element, key) {
  const parent = flatParent(element);
  if (INHERITED.has(key) && parent && parent.nodeType === 1) return withBaseStyles(() => animationText(parent, key, null));
  return INITIAL_VALUES.get(key) ?? "";
}

const changes = (element, key, from, to) => interpolation(key, from, to, (transform) => withBaseStyles(() => transformOf(element, transform))) !== null;

// `reversing` is the value that would turn it back, and `part` the part of its time it was given for the way it had to go.
function start(element, state, key, from, to, timing, reversing, part) {
  const animation = new CSSTransition(element, key, from, to, timing);
  state.transitions.set(key, { animation, from, to, reversing, part, easing: timing.easing });
  animation.play();
}

// ---- animations (CSS Animations 1, 3) --------------------------------------------------------------------------------------

function runAnimations(element, state, next) {
  // Those it had, by name from the last: one that is still named goes on, with what is now said of it.
  const had = [...state.animations];
  const now = [];
  for (const wanted of [...next.animations].reverse()) {
    const at = had.findLastIndex((animation) => animation.animationName === wanted.name);
    let animation = null;
    if (at >= 0) {
      [animation] = had.splice(at, 1);
      const told = JSON.stringify([wanted.timing, wanted.easing, wanted.text, wanted.timing.iterations === Infinity]);
      if (animation._said !== told) {
        animation.effect.updateTiming(wanted.timing);
        animation.effect.setKeyframes(keyframesFrom(wanted.rule, wanted.easing));
        animation._said = told;
      }
      if (animation._paused !== wanted.paused) {
        animation._paused = wanted.paused;
        if (wanted.paused) animation.pause(); else if (animation.playState === "paused") animation.play();
      }
      animation._order = wanted.place;
    } else {
      animation = new CSSAnimation(element, wanted.name, null, wanted.timing, wanted.place);
      animation.effect.setKeyframes(keyframesFrom(wanted.rule, wanted.easing));
      Object.defineProperties(animation, {
        _said: { value: JSON.stringify([wanted.timing, wanted.easing, wanted.text, wanted.timing.iterations === Infinity]), writable: true },
        _paused: { value: wanted.paused, writable: true },
      });
      if (wanted.paused) animation.pause(); else animation.play();
    }
    now.unshift(animation);
  }
  for (const animation of had) cancelStyleAnimation(animation);
  state.animations = now;
}

// ---- what a script asks ------------------------------------------------------------------------------------------------------

/// `element.getAnimations(options)`.
export function elementAnimations(element, { subtree = false } = {}) {
  flush();
  if (!subtree) return animationsOf(element);
  return allAnimations().filter(({ effect: { target } }) => element === target || element.contains(target));
}

/// `document.getAnimations()`.
export function documentAnimations() {
  flush();
  return allAnimations();
}
