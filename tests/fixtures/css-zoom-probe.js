async function probe(window, document) {
  const cases = {
    "parent 1.5, canvas by its attributes": ["<div id=p style='zoom:1.5'><canvas id=c width=100 height=60></canvas></div>"],
    "canvas itself 2": ["<canvas id=c width=100 height=60 style='zoom:2'></canvas>"],
    "canvas itself 50%": ["<canvas id=c width=100 height=60 style='zoom:50%'></canvas>"],
    "canvas px sizes": ["<div id=p style='zoom:2'><canvas id=c width=100 height=60 style='width:80px;height:40px'></canvas></div>"],
    "canvas percent sizes in a sized box": ["<div style='width:300px;height:200px'><div id=p style='zoom:2;width:50%;height:50%'><canvas id=c width=100 height=60 style='width:100%;height:100%'></canvas></div></div>"],
    "canvas percent of a px box, both zoomed": ["<div id=p style='zoom:2;width:120px;height:50px'><canvas id=c width=100 height=60 style='width:100%;height:100%'></canvas></div>"],
    "vw and vh": ["<div id=p style='zoom:2'><canvas id=c width=100 height=60 style='width:10vw;height:10vh'></canvas></div>"],
    "em": ["<div id=p style='zoom:2;font-size:20px'><canvas id=c width=100 height=60 style='width:5em;height:2em'></canvas></div>"],
    "rem": ["<div id=p style='zoom:2'><canvas id=c width=100 height=60 style='width:5rem;height:2rem'></canvas></div>"],
    "nested": ["<div style='zoom:2'><div id=p style='zoom:1.5'><canvas id=c width=100 height=60></canvas></div></div>"],
    "zoom out of a box": ["<div style='zoom:2'><div id=p style='zoom:0.5'><canvas id=c width=100 height=60></canvas></div></div>"],
    "margins, padding, border": ["<div id=p style='zoom:2;margin:10px;padding:5px;border:3px solid'><canvas id=c width=100 height=60 style='margin:7px;border:1px solid;padding:2px'></canvas></div>"],
    "absolute": ["<div style='position:relative;width:400px;height:300px'><canvas id=c width=100 height=60 style='position:absolute;left:20px;top:30px;zoom:2'></canvas></div>"],
    "absolute right and bottom": ["<div style='position:relative;width:400px;height:300px'><canvas id=c width=100 height=60 style='position:absolute;right:20px;bottom:30px;zoom:2'></canvas></div>"],
    "absolute centred": ["<div style='position:relative;width:400px;height:300px'><canvas id=c width=100 height=60 style='position:absolute;left:50%;top:50%;margin:-30px 0 0 -50px;zoom:2'></canvas></div>"],
    "absolute in a zoomed box": ["<div id=p style='position:relative;width:400px;height:300px;zoom:0.5'><canvas id=c width=100 height=60 style='position:absolute;left:20px;top:30px'></canvas></div>"],
    "transform": ["<canvas id=c width=100 height=60 style='zoom:2;transform:translate(10px,20px) scale(2);transform-origin:0 0'></canvas>"],
    "translate percent": ["<div style='position:relative;width:400px;height:300px'><canvas id=c width=100 height=60 style='position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);zoom:2'></canvas></div>"],
    "flex centred": ["<div id=p style='display:flex;justify-content:center;align-items:center;width:300px;height:200px;zoom:1.5'><canvas id=c width=100 height=60></canvas></div>"],
    "flex gap and sibling": ["<div id=p style='display:flex;gap:10px;width:300px;height:200px;zoom:1.5'><div style='width:40px'></div><canvas id=c width=100 height=60 style='flex:none'></canvas></div>"],
    "max-width": ["<div style='width:150px'><canvas id=c width=100 height=60 style='zoom:2;max-width:100%'></canvas></div>"],
    "max-width px": ["<canvas id=c width=100 height=60 style='zoom:2;max-width:70px'></canvas>"],
    "calc": ["<div style='width:300px'><canvas id=c width=100 height=60 style='zoom:2;width:calc(100% - 20px)'></canvas></div>"],
    "zero": ["<canvas id=c width=100 height=60 style='zoom:0'></canvas>"],
    "negative": ["<canvas id=c width=100 height=60 style='zoom:-2'></canvas>"],
    "normal": ["<div style='zoom:2'><canvas id=c width=100 height=60 style='zoom:normal'></canvas></div>"],
    "body 2": ["<canvas id=c width=100 height=60></canvas>", "body"],
    "body 2, canvas 100%": ["<canvas id=c width=100 height=60 style='width:100%;height:100%'></canvas>", "body"],
    "body 2, canvas 100vw": ["<canvas id=c width=100 height=60 style='width:100vw;height:100vh'></canvas>", "body"],
    "html 2": ["<canvas id=c width=100 height=60></canvas>", "html"],
    "html 2, canvas 100%": ["<canvas id=c width=100 height=60 style='width:100%;height:100%'></canvas>", "html"],
    "scaled about its middle": ["<canvas id=c width=100 height=60 style='position:absolute;left:100px;top:100px;transform:scale(2)'></canvas>"],
    "turned": ["<canvas id=c width=100 height=60 style='position:absolute;left:100px;top:100px;transform:rotate(90deg)'></canvas>"],
    "mirrored, with a border": ["<canvas id=c width=100 height=60 style='position:absolute;left:100px;top:100px;border:5px solid;padding:3px;transform:scaleX(-1)'></canvas>"],
    "in a scaled box": ["<div id=p style='transform:scale(0.5);transform-origin:0 0;width:400px;height:300px'><canvas id=c width=100 height=60 style='position:absolute;left:40px;top:20px;border:4px solid'></canvas></div>"],
    "a matrix under zoom": ["<canvas id=c width=100 height=60 style='zoom:2;transform:matrix(1,0,0,1,15,25)'></canvas>"],
    "border keyword under zoom": ["<canvas id=c width=100 height=60 style='zoom:2;border:medium solid'></canvas>"],
    "zoom in a box with none of its own": ["<div style='zoom:2;display:contents'><canvas id=c width=100 height=60></canvas></div>"],
    "inherit": ["<div style='zoom:2'><canvas id=c width=100 height=60 style='zoom:inherit'></canvas></div>"],
    "middle of a line": ["<div style='zoom:2;font-size:0'><canvas id=c width=100 height=60 style='vertical-align:middle'></canvas></div>"],
    "a gap in vw": ["<div id=p style='display:flex;gap:1vw;width:300px;height:200px;zoom:1.5;align-items:start'><div style='width:40px;flex:none'></div><canvas id=c width=100 height=60 style='flex:0 0 50px'></canvas></div>"],
    "a zoomed item before": ["<div id=p style='display:flex;width:400px;height:200px;align-items:start'><div style='width:40px;flex:none;zoom:2'></div><canvas id=c width=100 height=60 style='flex:none'></canvas></div>"],
    "a flex basis": ["<div id=p style='display:flex;width:300px;height:200px;zoom:1.5;align-items:start'><canvas id=c width=100 height=60 style='flex:0 0 130px'></canvas></div>"],
    "a zoomed item before, by its basis": ["<div id=p style='display:flex;width:400px;height:200px;align-items:start'><div style='flex:0 0 40px;zoom:2'></div><canvas id=c width=100 height=60 style='flex:none'></canvas></div>"],
    "lower than its line": ["<div style='zoom:2'><canvas id=c width=10 height=4></canvas></div>"],
    "relative": ["<div style='width:400px;height:300px;zoom:0.5'><canvas id=c width=100 height=60 style='position:relative;left:10%;top:20%;zoom:3'></canvas></div>"],
    "64ths of a px, of what is drawn": ["<canvas id=c width=100 height=60 style='position:absolute;zoom:1.5;left:20.3px;margin-left:10.3px'></canvas>"],
    "fixed": ["<div style='zoom:2'><canvas id=c width=100 height=60 style='position:fixed;left:10px;top:20px'></canvas></div>"],
    "fixed to the edges": ["<div style='zoom:2'><canvas id=c width=100 height=60 style='position:fixed;right:10px;bottom:20px'></canvas></div>"],
  };
  const out = {};
  const r = (n) => Math.round(n * 1000) / 1000;
  const f = document.createElement("iframe"); f.style.cssText = "width:800px;height:600px;border:0"; document.body.appendChild(f);
  for (const [name, [html, on]] of Object.entries(cases)) {
    const d = f.contentDocument; d.open(); d.write("<!DOCTYPE html><html style='height:100%'><body style='margin:0;height:100%'>" + html + "</body></html>"); d.close();
    if (on === "body") d.body.style.zoom = 2; if (on === "html") d.documentElement.style.zoom = 2;
    const c = d.getElementById("c"), p = d.getElementById("p"), w = f.contentWindow, cs = w.getComputedStyle(c);
    const box = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(r); };
    let e = null; c.addEventListener("mousedown", (x) => { e = [x.offsetX, x.offsetY, x.clientX, x.clientY, x.pageX, x.pageY, x.x].map(r); });
    const b = c.getBoundingClientRect(); c.dispatchEvent(new w.MouseEvent("mousedown", { clientX: Math.round(b.left + 20), clientY: Math.round(b.top + 10), bubbles: true }));
    const er = d.elementFromPoint(b.left + b.width - 2, b.top + b.height - 2) === c;
    out[name] = { html, on: on ?? null, canvas: box(c), offset: [c.offsetLeft, c.offsetTop, c.offsetWidth, c.offsetHeight], client: [c.clientLeft, c.clientTop, c.clientWidth, c.clientHeight], attributes: [c.width, c.height], computed: [cs.width, cs.height, cs.zoom, cs.left, cs.top, cs.marginLeft, cs.borderTopWidth, cs.transform], currentCSSZoom: c.currentCSSZoom,
      parent: p && { box: box(p), offset: [p.offsetLeft, p.offsetTop, p.offsetWidth, p.offsetHeight], client: [p.clientWidth, p.clientHeight], computed: [w.getComputedStyle(p).width, w.getComputedStyle(p).height] }, event: e, last: er, inner: [w.innerWidth, d.documentElement.clientWidth, d.body.clientWidth, d.body.offsetWidth, d.body.scrollWidth, d.documentElement.scrollHeight] };
  }
  f.remove();
  return out;
}
