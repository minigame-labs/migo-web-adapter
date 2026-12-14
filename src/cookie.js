// document.cookie (RFC 6265bis, HTML 3.1.6): the cookies a page set, kept in the page, as `name=value` pairs joined with "; ".
// Assigning one cookie string sets, replaces or -- with an expiry in the past, a `max-age` of 0 or less -- removes the cookie of
// that name. A game has no server to send them to and none sets any for it, so what a script reads back is what it wrote:
// the cookies of the analytics, consent and language libraries, whose `document.cookie.split(";")` threw on `undefined`.
// The attributes that decide where a cookie is sent (`domain`, `path`, `secure`, `samesite`) have nothing to decide here, and
// `HttpOnly` -- a cookie a script may not touch -- is refused, as a browser refuses it.

const jar = new Map();

const now = () => Date.now();

function purge() {
  const at = now();
  for (const [name, cookie] of jar) if (cookie.expires !== null && cookie.expires <= at) jar.delete(name);
}

/// The document's cookie string: the cookies not yet expired, in the order they were first set.
export function readCookies() {
  purge();
  const out = [];
  for (const [name, cookie] of jar) out.push(name === "" ? cookie.value : `${name}=${cookie.value}`);
  return out.join("; ");
}

/// Sets the cookie `text` describes.
export function writeCookie(text) {
  const [pair, ...attributes] = String(text).split(";");
  const eq = pair.indexOf("=");
  const name = eq === -1 ? "" : pair.slice(0, eq).trim();
  const value = (eq === -1 ? pair : pair.slice(eq + 1)).trim();
  if (name === "" && value === "") return;
  let expires = null;
  let maxAge = null;
  for (const attribute of attributes) {
    const at = attribute.indexOf("=");
    const key = (at === -1 ? attribute : attribute.slice(0, at)).trim().toLowerCase();
    const setting = at === -1 ? "" : attribute.slice(at + 1).trim();
    if (key === "httponly") return;
    if (key === "expires") {
      const time = Date.parse(setting);
      if (!Number.isNaN(time)) expires = time;
    } else if (key === "max-age" && /^-?[0-9]+$/.test(setting)) {
      maxAge = Number(setting);
    }
  }
  if (maxAge !== null) expires = maxAge <= 0 ? 0 : now() + maxAge * 1000;
  if (expires !== null && expires <= now()) {
    jar.delete(name);
    return;
  }
  jar.set(name, { value, expires });
}
