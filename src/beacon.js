// `navigator.sendBeacon(url, data)` (Beacon): a POST nobody waits for the answer of. Analytics sends its last numbers with it
// when a page is hidden, mostly without asking whether it is there.
import { fetch, Request } from "./fetch.js";

// What a page may have on its way at once (Fetch 4.5, "keepalive"): 64 KiB.
const MOST = 65536;
let under = 0;

export function sendBeacon(url, data = null) {
  if (arguments.length < 1) throw new TypeError("Failed to execute 'sendBeacon' on 'Navigator': 1 argument required, but only 0 present.");
  let address;
  try { address = new URL(String(url), globalThis.document.baseURI); } catch {
    throw new TypeError(`Failed to execute 'sendBeacon' on 'Navigator': The URL argument is ill-formed or unsupported.`);
  }
  if (!/^https?:$/.test(address.protocol)) throw new TypeError("Failed to execute 'sendBeacon' on 'Navigator': Beacons are only supported over HTTP(S).");
  const request = new Request(address.href, { method: "POST", body: data === undefined ? null : data });
  const size = data === null || data === undefined ? 0 : typeof data === "string" ? data.length : data.byteLength ?? data.size ?? String(data).length;
  if (under + size > MOST) return false;
  under += size;
  const done = () => { under -= size; };
  fetch(request).then((response) => response.arrayBuffer()).then(done, done);
  return true;
}
