// The `webkit`-prefixed names a browser still has beside the standard ones. Chrome keeps them, and a page written for a
// browser of that time reaches for them: Space Journey makes its audio with
// `new (window.audioContext || window.webkitAudioContext)`, whose first name is a typo of the second, so the only constructor
// that line finds is the prefixed one -- it threw "is not a constructor" in the first line of the game.
//
// The interfaces' names are WebIDL's [LegacyWindowAlias]es -- `webkitAudioContext === AudioContext` in Chrome -- so each is the
// standard object itself; the animation-frame ones are the standard functions. A name is aliased only where the page has
// the standard one and not already the prefixed one.

const ALIASES = [
  ["webkitAudioContext", "AudioContext"],
  ["webkitOfflineAudioContext", "OfflineAudioContext"],
  ["webkitURL", "URL"],
  ["webkitRequestAnimationFrame", "requestAnimationFrame"],
  ["webkitCancelAnimationFrame", "cancelAnimationFrame"],
  ["webkitCancelRequestAnimationFrame", "cancelAnimationFrame"],
];

// Install the aliases on `target` (the window) and `Element.prototype`'s `webkitMatchesSelector`.
export function installPrefixedAliases(target, elementPrototype, document) {
  for (const [prefixed, standard] of ALIASES) {
    if (typeof target[prefixed] !== "undefined" || typeof target[standard] === "undefined") continue;
    try {
      Object.defineProperty(target, prefixed, { value: target[standard], writable: true, enumerable: false, configurable: true });
    } catch {
      // a host that forbids it keeps what it has
    }
  }
  if (elementPrototype && typeof elementPrototype.matches === "function" && typeof elementPrototype.webkitMatchesSelector === "undefined") {
    Object.defineProperty(elementPrototype, "webkitMatchesSelector", {
      value: function webkitMatchesSelector(selector) {
        return this.matches(selector);
      },
      writable: true,
      enumerable: false,
      configurable: true,
    });
  }
  // The Fullscreen API's and the Page Visibility API's old names (a browser keeps them): the methods are the standard
  // functions, the state is read through the standard accessors.
  if (elementPrototype && typeof elementPrototype.requestFullscreen === "function") {
    for (const prefixed of ["webkitRequestFullscreen", "webkitRequestFullScreen"]) {
      if (typeof elementPrototype[prefixed] === "undefined") {
        Object.defineProperty(elementPrototype, prefixed, { value: elementPrototype.requestFullscreen, writable: true, enumerable: false, configurable: true });
      }
    }
  }
  if (document) {
    for (const [prefixed, standard] of [["webkitExitFullscreen", "exitFullscreen"], ["webkitCancelFullScreen", "exitFullscreen"]]) {
      if (typeof document[prefixed] === "undefined" && typeof document[standard] === "function") {
        Object.defineProperty(document, prefixed, { value: document[standard], writable: true, enumerable: false, configurable: true });
      }
    }
    for (const [prefixed, standard] of [["webkitFullscreenElement", "fullscreenElement"], ["webkitCurrentFullScreenElement", "fullscreenElement"], ["webkitFullscreenEnabled", "fullscreenEnabled"], ["webkitIsFullScreen", "fullscreen"], ["webkitHidden", "hidden"], ["webkitVisibilityState", "visibilityState"]]) {
      if (typeof document[prefixed] === "undefined" && typeof document[standard] !== "undefined") {
        Object.defineProperty(document, prefixed, { get() { return document[standard]; }, enumerable: false, configurable: true });
      }
    }
  }
}
