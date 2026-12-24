// Whether the page's styles take a declaration, a selector or a condition of them (CSS Conditional 3): `CSS.supports` and
// what an `@supports` block applies by. A property is one they have by name; its value is not weighed but for the two
// properties whose keywords pages ask about, so a page deciding between two ways to write a style is told of the first.
import { CSS_PROPERTIES } from "./css-properties.js";

const known = new Set(CSS_PROPERTIES);
const camel = (name) => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
const KEYWORDS = {
  display: /^(?:none|contents|(?:block|inline|run-in|flow|flow-root|table|flex|grid|ruby|math|list-item|inline-(?:block|flex|grid|table)|table-[a-z-]+|-webkit-(?:inline-)?(?:box|flex))(?:\s+(?:block|inline|flow|flow-root|table|flex|grid|ruby|math|list-item))*)$/i,
  position: /^(?:static|relative|absolute|fixed|sticky)$/i,
};
const WIDE = /^(?:inherit|initial|unset|revert|revert-layer)$/i;

/// Whether `property: value` is a declaration a style takes.
export function supportsDeclaration(property, value) {
  const name = property.trim();
  const text = value.trim().replace(/\s*!\s*important$/i, "");
  if (name.startsWith("--")) return true;
  if (text === "") return false;
  const lower = name.toLowerCase();
  // Chromium keeps the `-webkit-` names beside the standard ones, and no other's.
  const key = known.has(camel(lower.replace(/^-(?=webkit-)/, ""))) ? camel(lower.replace(/^-(?=webkit-)/, "")) : camel(lower.replace(/^-webkit-/, ""));
  if (!known.has(key)) return false;
  return !(key in KEYWORDS) || WIDE.test(text) || text.includes("var(") || KEYWORDS[key].test(text);
}

/// Whether a condition -- `(display: grid) and (not (display: inline-grid))`, `selector(:has(a))` -- holds. One that does
/// not parse does not.
export function supportsCondition(text) {
  let at = 0;
  const space = () => { while (/\s/.test(text[at] ?? "")) at++; };
  const word = (name) => {
    space();
    if (text.slice(at, at + name.length).toLowerCase() !== name || /[\w-]/.test(text[at + name.length] ?? "")) return false;
    at += name.length;
    return true;
  };
  // What a parenthesis at `at` holds, up to the one that closes it.
  const inside = () => {
    let depth = 0;
    for (let i = at; i < text.length; i++) {
      if (text[i] === "\"" || text[i] === "'") { i = text.indexOf(text[i], i + 1); if (i < 0) throw 0; continue; }
      if (text[i] === "(") depth++;
      else if (text[i] === ")" && --depth === 0) { const held = text.slice(at + 1, i); at = i + 1; return held; }
    }
    throw 0;
  };
  const term = () => {
    space();
    const call = /^([-a-z]+)\(/i.exec(text.slice(at));
    if (call !== null) {
      at += call[1].length;
      const held = inside();
      const name = call[1].toLowerCase();
      if (name === "selector") return held.trim() !== "" && !/:-(?:moz|ms|o)-/i.test(held);
      return name === "font-tech" || name === "font-format" ? /^(?:opentype|truetype|woff2?|variations|features-opentype|color-colrv0)$/i.test(held.trim()) : false;
    }
    if (text[at] !== "(") throw 0;
    const held = inside();
    const declaration = /^\s*([-\w]+)\s*:([\s\S]*)$/.exec(held);
    return declaration !== null ? supportsDeclaration(declaration[1], declaration[2]) : supportsCondition(held);
  };
  try {
    if (word("not")) {
      const answer = !term();
      space();
      return at === text.length && answer;
    }
    let answer = term();
    for (const [joint, join] of [["and", (a, b) => a && b], ["or", (a, b) => a || b]]) {
      let any = false;
      while (word(joint)) { answer = join(answer, term()); any = true; }
      if (any) break;
    }
    space();
    return at === text.length && answer;
  } catch (_) {
    return false;
  }
}
