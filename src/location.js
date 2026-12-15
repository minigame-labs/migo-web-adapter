// The page's location and history. A Migo game has no URL of its own; it sits at the game's origin (origin.js), and its page is
// the package's game.js there. Like a browser's, href is absolute: content resolves URLs against it (a Unity build's loader
// joins its StreamingAssets path onto document.URL), and "game.js" as a base is no URL at all -- `new URL(x, "game.js")`
// throws. The address changes the way a page's does when it does not load another document: with the fragment, and with
// `history.pushState` and `replaceState` (history.js).

import { ORIGIN } from "./origin.js";
import { getWindowTarget } from "./event-target.js";
import { createNavigation } from "./history.js";

const { location, history } = createNavigation({
  href: ORIGIN + "/game.js",
  fire(event) {
    const target = getWindowTarget();
    if (target) target.dispatchEvent(event);
  },
});

export { history };
export default location;
