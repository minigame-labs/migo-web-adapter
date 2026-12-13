// window.postMessage (HTML): a message to a window, delivered as a task of its own. A page uses it to make a task
// that comes sooner than a timer -- David Baron's setZeroTimeout posts a message to its own window and runs the next
// function when "message" arrives with `event.source == window` (the Khronos WebGL conformance suite's dispatchPromise
// is built on it, and ~90 of its texture pages made no progress without it) -- and to talk to another window, here
// only to itself: the game's window is the one there is, its parent, its top and its opener's absence.
//
// The engine has a global of this name too: the open data context's `postMessage(message)`, installed with the mini-game platform's
// names, and kept as `migo.postMessage`. The adapter puts the web's over it (index.js); a page that means the open data context
// reaches it through `getOpenDataContext().postMessage` or `migo.postMessage`.
//
// `postMessage(message, targetOrigin, transfer)` and `postMessage(message, { targetOrigin, transfer })`: the message is
// a structured clone (the objects in `transfer` moved into it; what cannot be cloned is a DataCloneError, thrown now),
// `targetOrigin` is "*", "/" (the page's own origin, the default of the second form) or a URL whose origin must be the
// page's -- a message for another origin is dropped, as a browser drops it; a string that is no URL is a SyntaxError.
// The event is a MessageEvent at the window: `data` the clone, `origin` the page's, `source` the window, `ports` empty.
import DOMException from "./dom-exception.js";
import { MessageEvent, cloneMessage } from "./message-channel.js";
import { reportException } from "./report.js";

/// The origin `targetOrigin` names: the page's for "/", `null` for "*" (any), otherwise the serialization of the origin of
/// the URL it is -- "null" for one with an opaque origin, which no page has.
function targetOriginOf(targetOrigin, pageOrigin) {
  if (targetOrigin === "*") return null;
  if (targetOrigin === "/") return pageOrigin;
  let url;
  try {
    url = new URL(targetOrigin);
  } catch {
    throw new DOMException(`Failed to execute 'postMessage' on 'Window': Invalid target origin '${targetOrigin}' in a call to 'postMessage'.`, "SyntaxError");
  }
  return url.origin;
}

/// The `postMessage` of a window whose origin is `origin`. `window` is the global object (a message's source, and where it
/// is delivered); `deliver(event)` fires an event at the window's listeners and its `on<type>` handler.
export function windowPostMessage({ window, origin, deliver }) {
  return function postMessage(message, targetOriginOrOptions = undefined, transfer = undefined) {
    if (arguments.length < 1) {
      throw new TypeError("Failed to execute 'postMessage' on 'Window': 1 argument required, but only 0 present.");
    }
    let targetOrigin = "/";
    // The two forms are told apart as WebIDL tells overloads: a second argument that is an object, undefined or null
    // (or none) is the options dictionary, anything else is the targetOrigin string.
    const second = targetOriginOrOptions;
    if (second === undefined || second === null || typeof second === "object" || typeof second === "function") {
      if (second && second.targetOrigin !== undefined) targetOrigin = String(second.targetOrigin);
      transfer = second ? second.transfer : undefined;
    } else {
      targetOrigin = String(second);
    }
    const wanted = targetOriginOf(targetOrigin, origin);
    const data = cloneMessage(message, transfer);
    // A message for another origin goes nowhere, and says nothing of it.
    if (wanted !== null && wanted !== origin) return;
    setTimeout(() => {
      const event = new MessageEvent("message", { data, origin, source: window });
      event.target = window;
      event.currentTarget = window;
      try {
        deliver(event);
      } catch (error) {
        reportException(error);
      }
    }, 0);
  };
}
