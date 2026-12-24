async function probe(window, document) {
  const out = {};
  for (const name of ["navigator", "document", "history", "location", "screen", "localStorage", "sessionStorage", "performance", "crypto", "indexedDB", "caches", "customElements", "window", "self", "top", "parent", "frames", "opener", "length", "closed", "name", "status", "origin", "event", "external", "visualViewport", "speechSynthesis", "devicePixelRatio", "innerWidth", "innerHeight", "outerWidth", "screenX", "scrollX", "pageXOffset", "isSecureContext", "clientInformation", "styleMedia", "scheduler", "trustedTypes", "navigation", "cookieStore", "frameElement", "menubar", "crossOriginIsolated"]) {
    const d = Object.getOwnPropertyDescriptor(window, name) ?? null; if (d === null) { out[name] = null; continue; }
    out[name] = { own: "value" in d ? "value" : "accessor", writable: d.writable ?? null, set: d.set !== undefined, enumerable: d.enumerable, configurable: d.configurable };
  }
  const f = document.createElement("iframe"); document.body.appendChild(f); const w = f.contentWindow;
  for (const name of Object.keys(out)) { if (out[name] === null || ["location", "top", "window", "document", "name", "status", "opener"].includes(name)) continue; try { const before = w[name]; const mine = { mine: 1 }; w[name] = mine; out[name].replaced = w[name] === mine; void before; } catch (e) { out[name].replaced = e.name; } }
  f.remove();
  return out;
}
