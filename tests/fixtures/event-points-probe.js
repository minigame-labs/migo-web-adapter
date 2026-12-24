async function probe(window, document) {
  const out = {}; const e = document.createElement("canvas"); e.style.cssText = "position:absolute;left:10.3px;top:10.7px;width:200px;height:100px"; document.body.appendChild(e);
  let got; const read = (x) => { got = [x.offsetX, x.offsetY, x.clientX, x.clientY, x.pageX, x.x, x.screenX, x.layerX]; };
  for (const [type, C] of [["mousedown", MouseEvent], ["click", MouseEvent], ["click", PointerEvent], ["pointerdown", PointerEvent], ["wheel", WheelEvent]]) {
    e.addEventListener(type, read);
    for (const [x, y] of [[20, 20], [20.4, 20.4], [20.9, 20.9], [5.5, 3.2]]) { e.dispatchEvent(new C(type, { clientX: x, clientY: y, screenX: x, screenY: y })); out[`${C.name} ${type} ${x},${y}`] = got; }
    e.removeEventListener(type, read);
  }
  for (const w of ["0.4px", "0.6px", "1px", "1.7px", "2.99px", "thin", "0"]) { e.style.border = `${w} solid`; out["border " + w] = [getComputedStyle(e).borderLeftWidth, e.clientLeft, e.offsetWidth, e.getBoundingClientRect().width]; }
  return out;
}
