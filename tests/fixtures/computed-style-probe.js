// What a page finds in getComputedStyle, asked the same way of Chromium and of the adapter: `probe(window, document)`, of an
// empty 720 x 1280 page in no-quirks mode without scrollbars. computed-style.test.mjs compares the two.
const CASES = [
  ["color", "red"],
  ["color", "#abc"],
  ["color", "rgba(1,2,3,.5)"],
  ["color", "hsl(120 50% 50%)"],
  ["color", "transparent"],
  ["color", "currentcolor"],
  ["color", "RebeccaPurple"],
  ["color", "rgb(10% 20% 30%)"],
  ["color", "#12345678"],
  ["color", "notacolor"],
  ["backgroundColor", "red"],
  ["backgroundColor", "#fff"],
  ["backgroundColor", "currentcolor"],
  ["backgroundColor", "transparent"],
  ["borderTopColor", "blue"],
  ["borderTopColor", "currentcolor"],
  ["caretColor", "auto"],
  ["caretColor", "red"],
  ["fill", "none"],
  ["fill", "red"],
  ["fill", "currentcolor"],
  ["textIndent", "2em"],
  ["textIndent", "10%"],
  ["textIndent", "1in"],
  ["letterSpacing", "normal"],
  ["letterSpacing", "2em"],
  ["letterSpacing", "0"],
  ["letterSpacing", "1px"],
  ["wordSpacing", "1em"],
  ["wordSpacing", "normal"],
  ["textAlign", "center"],
  ["textAlign", "start"],
  ["whiteSpace", "pre"],
  ["whiteSpace", "nowrap"],
  ["whiteSpace", "normal"],
  ["whiteSpace", "pre-wrap"],
  ["textTransform", "uppercase"],
  ["cursor", "pointer"],
  ["cursor", "url(https://x.test/a.png), auto"],
  ["zIndex", "5"],
  ["zIndex", "auto"],
  ["opacity", ".5"],
  ["opacity", "50%"],
  ["opacity", "2"],
  ["opacity", "-1"],
  ["top", "10px"],
  ["top", "50%"],
  ["top", "auto"],
  ["top", "2em"],
  ["left", "1rem"],
  ["left", "10vw"],
  ["pointerEvents", "none"],
  ["userSelect", "none"],
  ["touchAction", "none"],
  ["touchAction", "pan-x pan-y"],
  ["overflow", "hidden"],
  ["overflow", "hidden scroll"],
  ["overflow", "auto"],
  ["overflowX", "hidden"],
  ["overflowX", "scroll"],
  ["borderRadius", "5px"],
  ["borderRadius", "50%"],
  ["borderRadius", "1em"],
  ["borderRadius", "1px 2px"],
  ["borderTopLeftRadius", "3px"],
  ["borderTopLeftRadius", "50%"],
  ["transform", "none"],
  ["transform", "translate(10px,20px)"],
  ["transform", "rotate(90deg)"],
  ["transform", "scale(2)"],
  ["transform", "translate(-50%,-50%)"],
  ["transform", "matrix(1,0,0,1,5,6)"],
  ["transform", "translate3d(1px,2px,3px)"],
  ["transformOrigin", "0 0"],
  ["transformOrigin", "center"],
  ["transformOrigin", "left top"],
  ["transformOrigin", "25% 10px"],
  ["transitionDuration", "1s"],
  ["transitionDuration", "200ms"],
  ["transitionDuration", ".3s, 1s"],
  ["transitionProperty", "opacity"],
  ["transitionProperty", "none"],
  ["animationName", "foo"],
  ["animationName", "none"],
  ["animationDuration", "500ms"],
  ["animation", "foo 1s linear infinite"],
  ["transition", "opacity .3s ease-in 1s"],
  ["transition", "all 1s"],
  ["boxShadow", "0 0 5px red"],
  ["boxShadow", "none"],
  ["textShadow", "1px 1px red"],
  ["filter", "blur(2px)"],
  ["filter", "none"],
  ["filter", "grayscale(1)"],
  ["display", "flex"],
  ["display", "none"],
  ["visibility", "hidden"],
  ["minWidth", "10em"],
  ["minWidth", "50%"],
  ["maxWidth", "100px"],
  ["maxWidth", "none"],
  ["maxWidth", "50%"],
  ["gap", "10px"],
  ["gap", "1em 2em"],
  ["columnGap", "10px"],
  ["flex", "1"],
  ["flex", "1 2 30px"],
  ["flexGrow", "2"],
  ["flexDirection", "column"],
  ["justifyContent", "center"],
  ["alignItems", "center"],
  ["backgroundImage", "none"],
  ["backgroundImage", "linear-gradient(red,blue)"],
  ["backgroundSize", "cover"],
  ["backgroundSize", "10px 20px"],
  ["backgroundPosition", "center"],
  ["backgroundPosition", "10px 20px"],
  ["backgroundRepeat", "no-repeat"],
  ["background", "red"],
  ["background", "none"],
  ["lineHeight", "2"],
  ["fontSize", "2em"],
  ["width", "50%"],
  ["height", "3em"],
  ["imageRendering", "pixelated"],
  ["zoom", "2"],
  ["zoom", "50%"],
  ["content", "\"x\""],
  ["outline", "1px solid red"],
  ["outline", "none"],
  ["outlineWidth", "3px"],
  ["objectFit", "cover"],
  ["direction", "rtl"],
  ["verticalAlign", "middle"],
  ["verticalAlign", "2em"],
  ["position", "fixed"],
  ["float", "left"],
  ["clear", "both"],
  ["aspectRatio", "16/9"],
  ["aspectRatio", "1"],
  ["gridTemplateColumns", "1fr 1fr"],
  ["gridTemplateColumns", "none"],
  ["borderCollapse", "collapse"],
  ["listStyleType", "none"],
  ["mixBlendMode", "screen"],
  ["willChange", "transform"],
  ["appearance", "none"],
  ["WebkitAppearance", "none"],
  ["scrollBehavior", "smooth"],
  ["wordBreak", "break-all"],
  ["textDecoration", "underline"],
  ["textDecoration", "none"],
  ["borderTopWidth", "3px"],
  ["border", "2px solid red"],
  ["borderColor", "red blue"],
  ["margin", "1em"],
  ["inset", "0"],
  ["accentColor", "red"],
  ["rotate", "45deg"],
  ["scale", "2"],
  ["translate", "10px 20px"],
  ["perspective", "100px"],
  ["webkitTextStrokeColor", "red"],
  ["webkitTapHighlightColor", "transparent"],
  ["tabSize", "4"],
  ["strokeWidth", "2"],
  ["fontVariant", "small-caps"],
];
const PAGES = [
  "#w{position:relative;width:400px;height:300px;padding:10px;border:3px solid}#t{position:absolute;left:10%;top:2em;width:50px;height:40px;margin:5px}",
  "#w{position:relative;width:400px;height:300px;padding:10px;border:3px solid}#t{position:absolute;right:7px;bottom:9px;width:50px;height:40px}",
  "#w{position:relative;width:400px;height:300px}#t{position:absolute;inset:0;margin:auto;width:50px;height:40px}",
  "#w{position:relative;width:400px;height:300px}#t{position:absolute;left:50%;top:50%;width:50px;height:40px;transform:translate(-50%,-50%)}",
  "#w{width:400px;height:300px}#t{position:fixed;left:5px;top:6px;width:50px;height:40px}",
  "#w{width:400px;height:300px;padding:10px}#t{position:relative;left:10%;top:5px;width:50px;height:40px}",
  "#w{width:400px;height:300px}#t{position:relative;right:10px;width:50px;height:40px}",
  "#w{width:400px;height:300px}#t{position:relative;left:3px;right:10px;width:50px;height:40px}",
  "#w{width:400px;height:300px}#t{position:static;left:10%;top:3em;width:50px;height:40px}",
  "#w{width:400px;height:300px}#t{position:sticky;top:10px;width:50px;height:40px}",
  "#w{width:400px;height:300px}#t{display:none;position:absolute;top:10%;left:2em;width:50px;height:40px}",
  "#w{width:400px;height:300px;color:teal;font-size:20px}#t{border:1px solid;outline:2px dotted;text-decoration:underline wavy;width:50px;height:40px;background:url(https://x.test/a.png) no-repeat center / cover, #123}",
  "#w{width:400px;height:300px;--c:#0f0;--n:2}#t{color:var(--c);opacity:calc(var(--n) / 4);border-color:var(--c);width:calc(10px * var(--n));height:40px;transition:transform .2s cubic-bezier(.1,.2,.3,.4),opacity 1s 2s}",
  "#w{width:400px;height:300px}#t{animation:spin 2s ease-in-out .5s infinite alternate both paused;width:50px;height:40px;flex:none;overflow:hidden auto}",
  "#w{width:400px;height:300px}#t{border:2px dashed red;border-left:4px solid blue;border-top-color:lime;border-radius:1px 2px 3px / 4px;width:50px;height:40px}",
  "#w{width:400px;height:300px;white-space:nowrap;user-select:none;touch-action:none;cursor:grab}#t{width:50px;height:40px;transform:rotate(30deg) scale(1.5);transform-origin:right bottom;list-style:square inside}",
  "#w{width:400px;height:300px}#t{color:hsla(200,100%,40%,.3);background-color:hwb(120 10% 20%);width:50px;height:40px;margin:-3px 0 0 -10%;text-shadow:0 0 .5em currentColor, 1px 2px #abc8;box-shadow:inset 1px 2px 3px 4px rgba(0,0,0,.25)}",
  "#w{width:400px;height:300px}#t{COLOR:RED;Display:BLOCK;width:50px;height:40px;TEXT-ALIGN:Center;z-index:007;filter:drop-shadow(0 0 4px red) brightness(50%);background-image:linear-gradient(to right, red 10%, rgba(0,0,0,.5))}",
  "#w{width:400px;height:300px;color:teal}#t{color:currentcolor;background-color:hsl(20 80% 70%);width:50px;height:40px;transform:translate(10px) rotate(30deg) rotateY(10deg)}",
  "#w{width:400px;height:300px;color:teal}#t{color:var(--none);background-color:var(--none);z-index:var(--none, 3);width:50px;height:40px;transform:translate(10px,20px) rotate(30deg) skewX(10deg)}",
];
const KEYS = ("top right bottom left inset width height margin padding color backgroundColor backgroundImage backgroundPosition backgroundSize backgroundRepeat background border borderTopColor borderLeft borderLeftWidth borderColor borderRadius borderStyle " +
  "outline outlineColor outlineStyle outlineWidth textDecoration textDecorationLine textDecorationStyle opacity transition transitionDuration transitionDelay transitionProperty transitionTimingFunction animation animationName animationDuration animationDelay animationIterationCount animationDirection animationFillMode animationPlayState animationTimingFunction " +
  "flex flexGrow flexBasis overflow overflowX overflowY transform transformOrigin webkitTransform listStyle listStyleType whiteSpace userSelect webkitUserSelect touchAction cursor textShadow boxShadow filter zIndex textAlign display fontSize position minWidth maxWidth float visibility pointerEvents").split(" ");
function probe(w, d) {
  const out = { shape: {}, cases: [], pages: [], initial: {} };
  const t = (n, f) => { try { out.shape[n] = f(); } catch (e) { out.shape[n] = "threw " + e.name; } };
  const a = d.createElement("div"); d.body.appendChild(a);
  const s = w.getComputedStyle(a);
  t("tag", () => Object.prototype.toString.call(s));
  t("instance", () => s instanceof w.CSSStyleDeclaration);
  t("same", () => w.getComputedStyle(a) === s);
  t("keysIndex", () => Object.keys(s).filter((k) => /^\d+$/.test(k)).length === s.length);
  t("keysNamed", () => Object.keys(s).filter((k) => !/^\d+$/.test(k)).length > 100);
  t("ownColor", () => Object.prototype.hasOwnProperty.call(s, "color"));
  t("own0", () => Object.prototype.hasOwnProperty.call(s, "0"));
  t("inColor", () => "color" in s);
  t("forIn", () => { let n = 0; for (const k in s) if (k === "color" || k === "0" || k === "backgroundColor") n++; return n; });
  t("sorted", () => [...s].slice(0, 5));
  t("item", () => [s.item(0), s[0], s.item(9999), s.item(9999) === "" , s[9999] === undefined]);
  t("cssText", () => s.cssText);
  t("set", () => { s.color = "red"; return s.color; });
  t("setProperty", () => { s.setProperty("color", "red"); return s.color; });
  t("removeProperty", () => { s.removeProperty("color"); return s.color; });
  t("setCssText", () => { s.cssText = "color:red"; return s.color; });
  t("live", () => { a.style.color = "red"; const one = s.color; a.style.color = "blue"; return [one, s.color, s.getPropertyValue("color")]; });
  t("liveWidth", () => { a.style.width = "10px"; const one = s.width; a.style.width = "20px"; return [one, s.width]; });
  t("custom", () => { a.style.setProperty("--x", " 1px "); return [s.getPropertyValue("--x"), s["--x"] === undefined, s.getPropertyValue("--none"), [...s].includes("--x")]; });
  t("customInherits", () => { const k = d.createElement("i"); a.appendChild(k); return w.getComputedStyle(k).getPropertyValue("--x"); });
  t("case", () => [s.getPropertyValue("COLOR"), s.getPropertyValue("backgroundColor"), s.getPropertyValue("cssFloat"), s.getPropertyValue("float"), s.cssFloat, s.float]);
  t("unknown", () => [s.getPropertyValue("nope"), s.nope === undefined]);
  t("prefixed", () => [s.webkitTransform, s.WebkitTransform, s["-webkit-transform"], s.MozTransform === undefined, s.getPropertyValue("-webkit-transform"), s.getPropertyValue("-moz-transform")]);
  t("priority", () => { a.style.setProperty("color", "red", "important"); return s.getPropertyPriority("color"); });
  t("detached", () => { const k = d.createElement("div"); k.style.color = "red"; const c = w.getComputedStyle(k); return [c.length, c.color, c.display, c.getPropertyValue("color")]; });
  t("removed", () => { a.remove(); return [s.length, s.color]; });
  t("body", () => { const c = w.getComputedStyle(d.body); return [c.marginTop, c.color, c.backgroundColor, c.display]; });
  t("html", () => { const c = w.getComputedStyle(d.documentElement); return [c.display, c.color, c.backgroundColor, c.position]; });
  t("canvas", () => { const k = d.createElement("canvas"); d.body.appendChild(k); const c = w.getComputedStyle(k); const r = [c.color, c.touchAction, c.cursor, c.backgroundColor, c.overflow, c.overflowX, c.verticalAlign, c.imageRendering, c.borderTopColor]; k.remove(); return r; });
  t("noArg", () => w.getComputedStyle());
  t("null", () => w.getComputedStyle(null));
  t("text", () => w.getComputedStyle(d.createTextNode("x")));
  t("document", () => w.getComputedStyle(d));
  t("pseudo", () => { const c = w.getComputedStyle(d.body, "::before"); return [c.content, c.display]; });
  t("wide", () => { const p = d.createElement("div"), q = d.createElement("div"); d.body.appendChild(p); p.appendChild(q); p.style.cssText = "top:5px;position:absolute;color:green;cursor:pointer"; const r = []; for (const v of ["inherit", "initial", "unset", "revert"]) { q.style.cssText = `top:${v};color:${v};cursor:${v};position:${v}`; const c = w.getComputedStyle(q); r.push([c.top, c.color, c.cursor, c.position]); } p.remove(); return r; });
  for (const [key, value] of CASES) {
    const p = d.createElement("div"), q = d.createElement("div"), r = d.createElement("div");
    p.style.cssText = "width:400px;height:300px;font-size:20px"; q.style.cssText = r.style.cssText = "width:200px;height:100px"; d.body.appendChild(p); p.appendChild(q); q.appendChild(r);
    q.style[key] = value;
    const c = w.getComputedStyle(q)[key], below = w.getComputedStyle(r)[key];
    out.cases.push([key, value, c === undefined ? null : c, below === undefined ? null : below]);
    p.remove();
  }
  for (const css of PAGES) {
    const style = d.createElement("style"); style.textContent = "body{margin:0}" + css; d.head.appendChild(style);
    const p = d.createElement("div"), q = d.createElement("div"); p.id = "w"; q.id = "t"; d.body.appendChild(p); p.appendChild(q);
    const c = w.getComputedStyle(q), values = {}; for (const k of KEYS) values[k] = c[k] === undefined ? null : c[k];
    values.sizes = [q.offsetWidth, q.offsetHeight, q.clientWidth, q.clientHeight];
    out.pages.push(values); p.remove(); style.remove();
  }
  // Every property there is, of an element that says nothing but its size.
  const plain = d.createElement("div"); plain.style.cssText = "width:200px;height:100px"; d.body.appendChild(plain);
  const c = w.getComputedStyle(plain); for (const k in c) if (typeof c[k] === "string" && !/^\d+$/.test(k)) out.initial[k] = c[k];
  plain.remove();
  return out;
}
