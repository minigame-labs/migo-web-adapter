// What the page's document has beside its tree and its lookups: the properties of its markup (`compatMode`, `characterSet`,
// `contentType`, `doctype`, `referrer`, `domain`, `lastModified`, `dir`, `designMode`), `cookie`, the live collections of its
// scripts, forms, images and links, `scrollingElement`, the Fullscreen API's side of it, and the editing commands it does not
// have. A loader that finds its own <script> in `document.scripts`, a consent library that reads `document.cookie`, a game
// that asks `document.fullscreenElement`: each read a name the document did not have, and stopped.

import { Node } from "./element.js";
import { htmlCollection } from "./html-collection.js";
import { queryAllStatic } from "./query.js";
import { readCookies, writeCookie } from "./cookie.js";
import { exitFullscreen, fullscreenElement } from "./fullscreen.js";

// DocumentType (DOM 4.6): `<!DOCTYPE html>`.
export class DocumentType extends Node {
  constructor(name = "html", publicId = "", systemId = "") {
    super();
    Object.defineProperty(this, "name", { value: name, enumerable: true });
    Object.defineProperty(this, "publicId", { value: publicId, enumerable: true });
    Object.defineProperty(this, "systemId", { value: systemId, enumerable: true });
  }
  get nodeType() { return 10; }
  get nodeName() { return this.name; }
  get nodeValue() { return null; }
  get textContent() { return null; }
}

const pad = (n) => String(n).padStart(2, "0");

/// The descriptors of the members, for the document whose tree is `tree` and whose root element is `root`.
export function documentMembers(tree, root) {
  const doctype = new DocumentType();
  const collection = (selector) => htmlCollection(() => queryAllStatic(tree, selector, null));
  const forms = collection("form");
  const images = collection("img");
  const scripts = collection("script");
  const links = collection("a[href], area[href]");
  const anchors = collection("a[name]");
  const embeds = collection("embed");
  const loaded = new Date();
  let designMode = "off";
  const own = (descriptor) => ({ configurable: true, enumerable: true, ...descriptor });
  return {
    compatMode: own({ get() { return "CSS1Compat"; } }),
    characterSet: own({ get() { return "UTF-8"; } }),
    charset: own({ get() { return "UTF-8"; } }),
    inputEncoding: own({ get() { return "UTF-8"; } }),
    contentType: own({ get() { return "text/html"; } }),
    doctype: own({ get() { return doctype; } }),
    referrer: own({ get() { return ""; } }),
    // The host of the page's origin; a script may lower it to a parent domain, which a page of one host has none of.
    domain: own({ get() { return globalThis.location.hostname; }, set(value) { void value; } }),
    cookie: own({ get() { return readCookies(); }, set(value) { writeCookie(value); } }),
    lastModified: own({
      get() {
        return `${pad(loaded.getMonth() + 1)}/${pad(loaded.getDate())}/${loaded.getFullYear()} ${pad(loaded.getHours())}:${pad(loaded.getMinutes())}:${pad(loaded.getSeconds())}`;
      },
    }),
    dir: own({ get() { return root.dir; }, set(value) { root.dir = value; } }),
    designMode: own({
      get() { return designMode; },
      set(value) { const mode = String(value).toLowerCase(); if (mode === "on" || mode === "off") designMode = mode; },
    }),
    scrollingElement: own({ get() { return root; } }),
    forms: own({ get() { return forms; } }),
    images: own({ get() { return images; } }),
    
    scripts: own({ get() { return scripts; } }),
    links: own({ get() { return links; } }),
    anchors: own({ get() { return anchors; } }),
    embeds: own({ get() { return embeds; } }),
    plugins: own({ get() { return embeds; } }),
    fullscreenEnabled: own({ get() { return true; } }),
    fullscreenElement: own({ get() { return fullscreenElement(); } }),
    fullscreen: own({ get() { return fullscreenElement() !== null; } }),
    exitFullscreen: own({ value: exitFullscreen, writable: true }),
    // The editing commands (HTML 6.9.2): nothing here is editable, so none is supported and none runs.
    execCommand: own({ value() { return false; }, writable: true }),
    queryCommandSupported: own({ value() { return false; }, writable: true }),
    queryCommandEnabled: own({ value() { return false; }, writable: true }),
    queryCommandState: own({ value() { return false; }, writable: true }),
    queryCommandIndeterm: own({ value() { return false; }, writable: true }),
    queryCommandValue: own({ value() { return ""; }, writable: true }),
  };
}
