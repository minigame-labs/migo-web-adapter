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
export function installPrefixedAliases(target, elementPrototype) {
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
}
