async function probe(window, document) {
  const out = {}; const p = document.createElement("div"); p.style.cssText = "zoom:2;width:100px;height:50px;padding:3px"; const c = document.createElement("canvas"); c.width = 40; c.height = 20; c.style.border = "1px solid"; p.appendChild(c); document.body.appendChild(p);
  await new Promise((done) => { const o = new ResizeObserver((entries) => { for (const e of entries) out["observed " + e.target.localName] = [[e.contentRect.x, e.contentRect.y, e.contentRect.width, e.contentRect.height], e.contentBoxSize[0].inlineSize, e.borderBoxSize[0].inlineSize, e.devicePixelContentBoxSize[0].inlineSize]; o.disconnect(); done(); }); o.observe(p); o.observe(c); });
  await new Promise((done) => { const o = new IntersectionObserver((entries) => { for (const e of entries) { const b = e.boundingClientRect; out["intersects " + e.target.localName] = [b.x, b.y, b.width, b.height, e.intersectionRatio]; } o.disconnect(); done(); }); o.observe(p); o.observe(c); });
  const q = document.createElement("div"); document.body.appendChild(q);
  for (const v of ["1.5", "50%", "normal", "0", "0%", "-2", "abc", "calc(1 + 1)", "inherit", "2px", " 3 ", "1e1", ".5", "reset", "document"]) { q.style.zoom = ""; q.style.zoom = v; out["zoom " + v] = [q.style.zoom, getComputedStyle(q).zoom, q.currentCSSZoom]; }
  q.style.zoom = 2; q.style.display = "none"; out["not displayed"] = q.currentCSSZoom; q.remove(); q.style.display = ""; out["not in the document"] = q.currentCSSZoom;
  const s = document.createElement("span"); s.textContent = "A line of text"; s.style.cssText = "position:absolute;left:0;top:0;font:20px Arial"; document.body.appendChild(s); const a = [s.offsetWidth, s.getBoundingClientRect().width]; s.style.zoom = 2; out.text = [Math.round(s.getBoundingClientRect().width / a[1] * 10) / 10, s.offsetWidth === a[0]];
  p.style.display = "contents"; out["in contents"] = [c.currentCSSZoom, c.getBoundingClientRect().width, p.currentCSSZoom];
  const z = document.createElement("div"); z.style.cssText = "zoom:2"; const i = document.createElement("div"); i.style.cssText = "zoom:inherit;width:10px;height:10px"; z.appendChild(i); document.body.appendChild(z); out.inherit = [i.currentCSSZoom, getComputedStyle(i).zoom, i.getBoundingClientRect().width];
  out.where = ["currentCSSZoom" in Element.prototype, "zoom" in document.body.style];
  return out;
}
