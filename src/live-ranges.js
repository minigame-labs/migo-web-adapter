// The ranges there are, and what keeps them where they were while the tree changes under them (DOM 4.2.3, 4.10, 4.11: the
// "live range" steps of inserting, removing, replacing data, splitting and normalizing). mutation-observer.js and
// character-data.js tell every change here; with no range it costs one check. A range a page has dropped leaves with the next
// change.

const ranges = new Set();

/// `range` follows the tree from now on. It has `_boundaries()`, its two `[node, offset]`, and `_moved()`, told after a change.
export function followTree(range) {
  ranges.add(new WeakRef(range));
}

function each(move) {
  for (const ref of ranges) {
    const range = ref.deref();
    if (!range) { ranges.delete(ref); continue; }
    let moved = false;
    for (const boundary of range._boundaries()) moved = move(boundary) || moved;
    if (moved) range._moved();
  }
}

const within = (node, ancestor) => {
  for (let n = node; n; n = n.parentNode) if (n === ancestor) return true;
  return false;
};
const indexAfter = (parent, previous) => (previous ? Array.prototype.indexOf.call(parent.childNodes, previous) + 1 : 0);

/// `parent` lost `removed`, then gained `added`, after `previous`.
export function childrenChanged(parent, added, removed, previous) {
  if (ranges.size === 0) return;
  let index = -1;
  const place = () => (index < 0 ? (index = indexAfter(parent, previous)) : index);
  each((boundary) => {
    let moved = false;
    if (removed.length > 0) {
      if (removed.some((node) => within(boundary[0], node))) {
        boundary[0] = parent;
        boundary[1] = place();
        moved = true;
      } else if (boundary[0] === parent && boundary[1] > place()) {
        boundary[1] = Math.max(index, boundary[1] - removed.length);
        moved = true;
      }
    }
    if (added.length > 0 && boundary[0] === parent && boundary[1] > place()) {
      boundary[1] += added.length;
      moved = true;
    }
    return moved;
  });
}

/// `count` code units at `offset` of `node`'s data became `length` others.
export function dataReplaced(node, offset, count, length) {
  if (ranges.size === 0) return;
  each((boundary) => {
    if (boundary[0] !== node || boundary[1] <= offset) return false;
    boundary[1] = boundary[1] <= offset + count ? offset : boundary[1] + length - count;
    return true;
  });
}

/// The data of `node` from `offset` on is now that of `rest`, a node of its own after it.
export function textSplit(node, offset, rest) {
  if (ranges.size === 0) return;
  const parent = node.parentNode;
  const index = parent ? indexAfter(parent, node) : -1;
  each((boundary) => {
    if (boundary[0] === node && boundary[1] > offset) {
      boundary[0] = rest;
      boundary[1] -= offset;
      return true;
    }
    if (parent && boundary[0] === parent && boundary[1] === index) {
      boundary[1]++;
      return true;
    }
    return false;
  });
}

/// The data of `next` is going to the end of `node`, which had `length` of its own, and `next` out of the tree (normalize).
export function textJoined(node, length, next) {
  if (ranges.size === 0) return;
  const parent = next.parentNode;
  const index = Array.prototype.indexOf.call(parent.childNodes, next);
  each((boundary) => {
    if (boundary[0] === next) boundary[1] += length;
    else if (boundary[0] === parent && boundary[1] === index) boundary[1] = length;
    else return false;
    boundary[0] = node;
    return true;
  });
}
