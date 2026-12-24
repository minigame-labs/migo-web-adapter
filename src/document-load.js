// How far the page's document has come, and what holds it there (HTML, "the end" of parsing).
//
// A browser parses the page, runs its deferred scripts and its modules, tells of DOMContentLoaded, and tells of `load` once
// every script and image the page asked for has come. The adapter told of both one task after the page began. The classic
// scripts have run by then, but the runtime reads a module's files in tasks of its own: a page whose module sets
// `window.onload` -- the usual entry of a game written without a bundler, and of many Vite builds -- set it after `load` had
// passed whenever the files took longer than that task, and nothing of the game ran.
//
// The steps:
//   "loading"      the adapter and the page's scripts are running;
//   "interactive"  the elements are there (readyState "interactive"): what a module or a deferred script runs in;
//   "content"      those have run: DOMContentLoaded;
//   "complete"     nothing the page asked for is still loading: `load`.
const STEPS = ["loading", "interactive", "content", "complete"];
let step = 0;
let steps = null; // what index.js does at each
let scheduled = false;
let scripts = 0; // that the page's elements asked for before DOMContentLoaded, and have not run
let resources = 0; // the scripts asked for since
let images = []; // the page has made since it began
let modules = []; // what waits for "interactive"
const waiting = new WeakSet(); // the images asked to say when they have loaded

function schedule() {
  if (scheduled || steps === null || step === STEPS.length - 1) return;
  scheduled = true;
  setTimeout(advance, 0);
}

// An image that has loaded, or has nothing to load, is `complete`.
function imagesLoading() {
  images = images.filter((image) => image.complete === false);
  for (const image of images) {
    if (waiting.has(image)) continue;
    waiting.add(image);
    for (const type of ["load", "error"]) image.addEventListener(type, schedule);
  }
  return images.length > 0;
}

function advance() {
  scheduled = false;
  while (step < STEPS.length - 1) {
    const next = STEPS[step + 1];
    if (next === "content" && scripts > 0) return;
    if (next === "complete" && (resources > 0 || imagesLoading())) return;
    step++;
    steps[next]();
    for (const run of modules.splice(0)) run();
  }
  images = [];
}

/// The document's walk, begun once the page's first task is over: `actions` has what is done at "interactive", "content" and
/// "complete".
export function walkDocument(actions) {
  steps = actions;
  schedule();
}

/// Runs `run` once the page's elements are there: now, or at "interactive". Where a module begins.
export function whenParsed(run) {
  if (steps !== null && step === 0) modules.push(run);
  else run();
}

/// A script the page asked for: the document waits for it, for DOMContentLoaded while the page is being put together -- the
/// scripts a page's bundle inserts then are the ones the parser would have run -- and for `load` after. Answers what says
/// it has run, or could not.
export function holdDocument() {
  if (step === STEPS.length - 1) return () => {};
  const early = step < STEPS.indexOf("content");
  if (early) scripts++;
  else resources++;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (early) scripts--;
    else resources--;
    schedule();
  };
}

/// An image the page made: `load` waits for the ones that are loading when it is due.
export function noteImage(image) {
  if (step < STEPS.length - 1) images.push(image);
}
