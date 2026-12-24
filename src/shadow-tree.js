// Shadow trees (DOM 4.2.2, 4.8): which element has one, which slot each of an element's children is shown in, and the
// tree a page is shown as -- the flat tree (CSS Scoping 3.5) -- in which an element with a shadow tree holds that tree's
// nodes, and a slot the nodes assigned to it.
//
// A node in a shadow tree has the ShadowRoot at the top of its ancestors, whose `parentNode` is null: what is asked of
// the page (is it connected, is it displayed, where is it laid out, what does it inherit) goes on through the host, and
// what is asked of the tree (contains, a selector, getElementById) stops at the root. WASM-4 draws in a canvas its
// <wasm4-app> keeps in a shadow tree, as Lit's components all do; there was no `attachShadow`, and the game never began.
//
// A page with no shadow tree, which is nearly every one, pays a comparison: `anyShadow()` is false until the first.

import { attributeValue } from "./own-attributes.js";

const shadows = new WeakMap();    // host -> its ShadowRoot
const hosts = new WeakMap();      // ShadowRoot -> its host
let live = [];                    // WeakRefs of the roots
let made = false;

/// Whether an element has been given a shadow tree.
export const anyShadow = () => made;

export function registerShadow(host, root) {
  shadows.set(host, root);
  hosts.set(root, host);
  live.push(new WeakRef(root));
  made = true;
  changed(root);
}

/// The ShadowRoot of `element`, open or closed, or null.
export const shadowOf = (element) => (made && shadows.get(element)) || null;
/// The host of `node` when it is a ShadowRoot, else null.
export const hostOf = (node) => (made && hosts.get(node)) || null;

/// Every ShadowRoot there is.
export function shadowRoots() {
  if (!made) return [];
  const roots = [];
  live = live.filter((reference) => {
    const root = reference.deref();
    if (root !== undefined) roots.push(root);
    return root !== undefined;
  });
  return roots;
}

/// The node above `node`, a shadow tree's root having its host above it ("shadow-including").
export const parentThroughShadow = (node) => node.parentNode || (made && hosts.get(node)) || null;

/// The root of the tree `node` is in.
export function rootOf(node) {
  while (node.parentNode) node = node.parentNode;
  return node;
}

/// The ShadowRoot of the tree `node` is in, or null when it is in none.
export function containingShadow(node) {
  if (!made || !node) return null;
  const root = rootOf(node);
  return hosts.has(root) ? root : null;
}

// ---- slots ----------------------------------------------------------------------------------------------------------

const manual = new WeakMap();        // slot -> the nodes `assign()` gave it
const assignments = new WeakMap();   // ShadowRoot -> { at, slots: Map(slot -> [node]), of: Map(node -> slot) }
let treeVersion = 0;

const isSlottable = (node) => !!node && (node.nodeType === 1 || node.nodeType === 3);
const attribute = (node, name) => (node.nodeType === 1 && attributeValue(node, name)) || "";

export function slotsIn(root) {
  const slots = [];
  const visit = (node) => {
    for (const child of node.childNodes || []) {
      if (child.nodeType !== 1) continue;
      if (child.tagName === "SLOT") slots.push(child);
      visit(child);
    }
  };
  visit(root);
  return slots;
}

function assignmentOf(root) {
  const known = assignments.get(root);
  if (known !== undefined && known.at === treeVersion) return known;
  const slots = new Map(slotsIn(root).map((slot) => [slot, []]));
  const of = new Map();
  const children = hosts.get(root).childNodes || [];
  if (root.slotAssignment === "manual") {
    for (const slot of slots.keys()) {
      for (const node of manual.get(slot) || []) {
        if (!children.includes(node) || of.has(node)) continue;
        slots.get(slot).push(node);
        of.set(node, slot);
      }
    }
  } else {
    // The first slot of a name, in tree order, takes the children that ask for it.
    const byName = new Map();
    for (const slot of slots.keys()) if (!byName.has(attribute(slot, "name"))) byName.set(attribute(slot, "name"), slot);
    for (const node of children) {
      if (!isSlottable(node)) continue;
      const slot = byName.get(attribute(node, "slot"));
      if (slot === undefined) continue;
      slots.get(slot).push(node);
      of.set(node, slot);
    }
  }
  const assignment = { at: treeVersion, slots, of };
  assignments.set(root, assignment);
  return assignment;
}

/// The slot `node`, a child of an element with a shadow tree, is shown in, or null.
export function slotOf(node) {
  if (!made || !node.parentNode) return null;
  const root = shadows.get(node.parentNode);
  return root === undefined ? null : assignmentOf(root).of.get(node) || null;
}

/// The nodes assigned to `slot`: none when it is in no shadow tree.
export function assignedTo(slot) {
  const root = containingShadow(slot);
  return root === null ? [] : (assignmentOf(root).slots.get(slot) || []).slice();
}

/// What `slot` shows with the slots in it opened up (DOM 4.2.2.3, "find flattened slottables"): what is assigned to it,
/// else what it holds.
export function flattened(slot) {
  if (containingShadow(slot) === null) return [];
  const assigned = assignedTo(slot);
  const nodes = assigned.length > 0 ? assigned : (slot.childNodes || []).filter(isSlottable);
  return nodes.flatMap((node) => (node.tagName === "SLOT" && containingShadow(node) !== null ? flattened(node) : [node]));
}

/// `slot.assign(...nodes)`: what a slot of a tree with `slotAssignment: "manual"` shows. A node is in one slot at most.
export function assignTo(slot, nodes) {
  for (const root of shadowRoots()) {
    for (const other of slotsIn(root)) {
      const held = manual.get(other);
      if (held !== undefined && other !== slot) manual.set(other, held.filter((node) => !nodes.includes(node)));
    }
  }
  manual.set(slot, [...new Set(nodes)]);
  const root = containingShadow(slot);
  if (root !== null) changed(root);
}

// ---- slotchange -----------------------------------------------------------------------------------------------------

const told = new WeakMap();      // slot -> the nodes it was last known to be assigned
let waiting = null;              // the roots whose slots may have changed, until the microtask that looks
let sendSlotChange = () => {};
/// How a slot is told that what is assigned to it changed (element.js).
export const onSlotChange = (send) => { sendSlotChange = send; };

function changed(root) {
  treeVersion++;
  if (waiting === null) {
    waiting = new Set();
    queueMicrotask(tellSlots);
  }
  waiting.add(root);
}

function tellSlots() {
  const roots = waiting;
  waiting = null;
  const slots = [];
  for (const root of roots) {
    for (const [slot, nodes] of assignmentOf(root).slots) {
      const before = told.get(slot) || [];
      if (before.length === nodes.length && nodes.every((node, i) => node === before[i])) continue;
      told.set(slot, nodes);
      slots.push(slot);
    }
  }
  for (const slot of slots) sendSlotChange(slot);
}

/// The children of `parent` changed.
export function noteShadowChildren(parent) {
  if (!made) return;
  const root = shadows.get(parent);
  if (root !== undefined) changed(root);
  const inside = containingShadow(parent);
  if (inside !== null) changed(inside);
}

/// The attribute `name` of `element` changed.
export function noteShadowAttribute(element, name) {
  if (!made || (name !== "slot" && name !== "name")) return;
  const root = name === "slot" ? element.parentNode && shadows.get(element.parentNode) : element.tagName === "SLOT" && containingShadow(element);
  if (root) changed(root);
}

// ---- the flat tree --------------------------------------------------------------------------------------------------

/// The node `node` is shown in: for a child of an element with a shadow tree the slot it is assigned to, and null when it
/// is assigned to none (it is not shown); for what is at the top of a shadow tree, the host.
export function flatParent(node) {
  const parent = node.parentNode || null;
  if (!made) return parent;
  if (parent === null) return hosts.get(node) || null;
  if (shadows.has(parent)) return slotOf(node);
  return hosts.get(parent) || parent;
}

/// The nodes `node` shows.
export function flatChildren(node) {
  if (made && node.nodeType === 1) {
    const root = shadows.get(node);
    if (root !== undefined) return root.childNodes;
    if (node.tagName === "SLOT") {
      const assigned = assignedTo(node);
      if (assigned.length > 0) return assigned;
    }
  }
  return node.childNodes || [];
}

/// Whether `node` is shown at all: no ancestor has a shadow tree that leaves out what `node` is in.
export function isSlotted(node) {
  if (!made) return true;
  for (let at = node; at; at = parentThroughShadow(at)) if (at.parentNode && shadows.has(at.parentNode) && slotOf(at) === null) return false;
  return true;
}

// ---- retargeting ----------------------------------------------------------------------------------------------------

/// What `node` is to `other` (DOM 4.8, "retarget"): itself, or the host of the outermost shadow tree that holds it and not
/// `other`.
export function retarget(node, other) {
  if (!made || node === null || typeof node !== "object" || typeof node.nodeType !== "number") return node;
  for (let at = node; ;) {
    const root = containingShadow(at);
    if (root === null || holds(root, other)) return at;
    at = hosts.get(root);
  }
}

// Whether `other` is in the tree of `root` or in a shadow tree under it.
function holds(root, other) {
  if (!other || typeof other.nodeType !== "number") return false;
  for (let at = other; at; at = parentThroughShadow(at)) if (at === root) return true;
  return false;
}

/// `path` as a listener on `current` may see it: without what is in a closed shadow tree `current` is not in.
export function openPath(path, current) {
  if (!made) return path;
  return path.filter((node) => {
    for (let root = containingShadow(node); root !== null; root = containingShadow(hosts.get(root))) {
      if (root.mode === "closed" && !holds(root, current)) return false;
    }
    return true;
  });
}
