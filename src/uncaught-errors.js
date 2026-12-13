// The window's `error` event (HTML 8.1.4.7, "report the exception"): an exception nothing caught -- thrown by a timer, a
// frame callback, an event listener, `reportError(e)` -- is told to the window as a cancelable ErrorEvent carrying the
// message, where it was thrown and the thrown value itself, then to `window.onerror`, which a page that wants to know
// of every failure sets (js13k games and error trackers do: `onerror = (message, file, line, column, error) => ...`).
// The runtime reports such an exception to `migo.onError` listeners as `{ message, error }`; this turns each into the
// event. A rejection's report has no `error` (the thrown value is what `unhandledrejection` carries instead): it is not
// an `error` event, and is left to promise-rejection.js.
//
// What the runtime did with the exception it has done already -- logged it, told the game's own listeners -- so a
// handler's `return true` (which a browser takes as "handled, do not log it") cancels the event and nothing more.
import { ErrorEvent } from "./events.js";

// An exception thrown by one of the handlers of this event is reported as any is, but is not told to the window again:
// a handler that throws every time would otherwise be called by its own failure without end.
let dispatching = false;

function describe(error) {
  try {
    if (error !== null && typeof error === "object" && typeof error.name === "string" && typeof error.message === "string") {
      return error.message === "" ? error.name : `${error.name}: ${error.message}`;
    }
    return String(error);
  } catch (_) {
    return "<a value whose message could not be read>";
  }
}

// Where it was thrown, from the first frame of a V8 stack ("    at name (file:line:column)" or "    at file:line:column").
function whereOf(error) {
  try {
    const stack = error !== null && typeof error === "object" ? error.stack : undefined;
    if (typeof stack !== "string") return { filename: "", lineno: 0, colno: 0 };
    const frame = /^\s*at\s.*?\(?([^()\s]+):(\d+):(\d+)\)?\s*$/m.exec(stack);
    return frame ? { filename: frame[1], lineno: Number(frame[2]), colno: Number(frame[3]) } : { filename: "", lineno: 0, colno: 0 };
  } catch (_) {
    return { filename: "", lineno: 0, colno: 0 };
  }
}

export function errorEventOf(error) {
  return new ErrorEvent("error", { cancelable: true, message: `Uncaught ${describe(error)}`, ...whereOf(error), error });
}

/// Each exception the runtime reports, to `dispatch` as an `error` event. Whether the runtime hands over the thrown
/// value (a runtime that gives `{ message }` alone has no event to make: the message is not an error).
export function connectUncaughtErrors(dispatch) {
  const runtime = globalThis.migo;
  if (!runtime || typeof runtime.onError !== "function") return false;
  runtime.onError((report) => {
    if (dispatching || report === null || typeof report !== "object" || !("error" in report)) return;
    dispatching = true;
    try {
      dispatch(errorEventOf(report.error));
    } finally {
      dispatching = false;
    }
  });
  return true;
}
