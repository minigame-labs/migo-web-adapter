async function probe(window, document) {
  const out = {};
  for (const [name, css] of Object.entries({ plain: "", absolute: "position:absolute;", relative: "position:relative;", zoomed: "position:absolute;zoom:1.5;", "in vw": "position:absolute;--u:1.13vw;" })) {
    const e = document.createElement("canvas"); const u = name === "in vw" ? "1.13vw" : "10.3px";
    e.style.cssText = `${css}margin:${u};padding:${u};border:1.7px solid;left:${u};top:${u};width:100.3px;height:50.3px`; document.body.appendChild(e);
    const c = getComputedStyle(e); out[name] = [c.marginLeft, c.marginTop, c.paddingLeft, c.borderLeftWidth, c.left, c.top, c.right, c.width, c.height]; e.remove();
  }
  const b = document.createElement("div"); b.style.cssText = "width:333px;position:relative"; const e = document.createElement("canvas"); e.style.cssText = "position:absolute;margin:3.3%;padding:3.3%;left:3.3%;width:33.3%"; b.appendChild(e); document.body.appendChild(b);
  const c = getComputedStyle(e); out.percent = [c.marginLeft, c.marginTop, c.paddingLeft, c.left, c.top, c.width];
  return out;
}
