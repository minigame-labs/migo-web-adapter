// What the rules of a style sheet do -- conditions, cascade layers, nesting, registered properties -- and how a script sees
// them, asked the same way of Chromium and of the adapter: `probe(window, document)`, of an empty page in no-quirks mode.
// css-rules.test.mjs compares the two.
const PAGE = '<div id="a" class="x y"><p id="b" class="label"><i id="c" class="deep"></i></p></div><div id="d" class="y"></div>';
// [name, css]: `z-index` is read of each element.
const CASES = [
  ["supports", "@supports (display:grid){#a{z-index:1}} @supports not (display:grid){#a{z-index:2}} @supports (display:nonsense){#b{z-index:3}}"],
  ["supports-and-or", "@supports (display:grid) and (not (display:nope)){#a{z-index:1}} @supports (display:nope) or (color:red){#b{z-index:2}} @supports ((display:nope) or (color:red)) and (width:1px){#d{z-index:3}}"],
  ["supports-mixed-without-parentheses", "@supports (display:grid) and (color:red) or (color:blue){#a{z-index:1}}"],
  ["supports-vendor", "@supports (-moz-appearance:none){#a{z-index:1}} @supports not (-moz-appearance:none){#b{z-index:2}} @supports (-webkit-appearance:none){#d{z-index:3}}"],
  ["supports-selector", "@supports selector(a > b){#a{z-index:1}} @supports selector(:has(a)){#b{z-index:2}} @supports selector(:-moz-focusring){#d{z-index:3}}"],
  ["supports-custom", "@supports (--x:red){#a{z-index:1}} @supports (nope:1){#b{z-index:2}} @supports (width:100dvh){#d{z-index:3}}"],
  ["supports-in-media", "@media all{@supports (color:red){#a{z-index:1}}} @supports (color:red){@media (max-width:1px){#b{z-index:1}}}"],
  ["supports-garbage", "@supports {#a{z-index:1}} @supports color:red {#b{z-index:1}} @supports (color:red) {#d{z-index:1}}"],
  ["layer-below-unlayered", "#a{z-index:1} @layer base{#a.x.y{z-index:2}}"],
  ["layer-order", "@layer one,two; @layer two{#a{z-index:2}} @layer one{#a.x.y{z-index:1}}"],
  ["layer-order-by-first-use", "@layer b{#a{z-index:2}} @layer a{#a{z-index:1}}"],
  ["layer-important", "@layer one,two; @layer two{#a{z-index:2 !important}} @layer one{#a{z-index:1 !important}} #a{z-index:3 !important}"],
  ["layer-nested", "@layer one{#a{z-index:1} @layer in{#a.x{z-index:2}}} "],
  ["layer-dotted", "@layer one.in{#a{z-index:2}} @layer one{@layer in{#a{z-index:3}}}"],
  ["layer-dotted-order", "@layer one.b, one.a; @layer one{@layer a{#a{z-index:1}} @layer b{#a.x{z-index:2}}}"],
  ["layer-anonymous", "@layer{#a{z-index:1}} @layer{#a{z-index:2}} @layer named{#b{z-index:3}}"],
  ["layer-in-media-that-does-not-hold", "@media (max-width:1px){@layer two{}} @layer one{#a{z-index:1}} @layer two{#a{z-index:2}}"],
  ["layer-same-name-later", "@layer one{#a{z-index:1}} @layer two{#a{z-index:2}} @layer one{#a{z-index:3}}"],
  ["nest-ampersand", ".x{z-index:1; &.y{z-index:2}}"],
  ["nest-descendant", ".x{.label{z-index:4} i{z-index:5}}"],
  ["nest-explicit-descendant", ".x{& .label{z-index:4} & > p > i{z-index:5}}"],
  ["nest-combinator", ".x{> .label{z-index:4} + .y{z-index:6}}"],
  ["nest-list", ".x, #d{&.y{z-index:2}}"],
  ["nest-specificity", "#a, .y{&{z-index:9}} #d.y{z-index:1} .y.y.y{z-index:2}"],
  ["nest-parent-after", "p{#a &{z-index:7}} i{.nope &{z-index:8}}"],
  ["nest-type", ".label{&p{z-index:3}} .y{p&{z-index:4}}"],
  ["nest-deep", ".x{.label{z-index:1; .deep{z-index:2; &.deep{z-index:3}}}}"],
  ["nest-declarations-after", ".x{z-index:1; .label{z-index:2} z-index:3}"],
  ["nest-media", ".x{@media all{z-index:5; .label{z-index:6}} @media (max-width:1px){z-index:7}}"],
  ["nest-supports-layer", ".x{@supports (color:red){z-index:5} @layer low{.label{z-index:6}}} .label{z-index:1}"],
  ["nest-hover", ".x{&:hover{z-index:9} &:not(.nope){z-index:3}}"],
  ["nest-attribute-with-ampersand", ".x{&[class*='&']{z-index:9} &[class]{z-index:3}}"],
  ["nest-invalid", ".x{:::bad{z-index:1} .label{z-index:2}}"],
  ["top-level-ampersand", "& #a{z-index:1} &{z-index:2}"],
  ["nest-custom-property-block", ".x{--b:{a:b}; z-index:4}"],
  ["property-initial", "@property --z{syntax:'<integer>';inherits:false;initial-value:4} #a{z-index:var(--z)} #b{z-index:var(--z, 7)}"],
  ["property-does-not-inherit", "@property --z{syntax:'*';inherits:false;initial-value:4} #a{--z:9;z-index:var(--z)} #b{z-index:var(--z)}"],
  ["property-inherits", "@property --z{syntax:'*';inherits:true;initial-value:4} #a{--z:9} #b{z-index:var(--z)} #d{z-index:var(--z)}"],
  ["property-without-initial", "@property --z{syntax:'*';inherits:false} #a{--z:9} #b{z-index:var(--z, 3)}"],
  ["keyframes-are-not-rules", "@keyframes k{from{z-index:1}} #a{z-index:2}"],
  ["import-after-a-rule", "#a{z-index:1} @import url(nope.css); #b{z-index:2}"],
  ["unknown-at-rule", "@nope{#a{z-index:1}} #a{z-index:2}"],
];
const CONDITIONS = ["(display:grid)", "display:grid", "not (display:grid)", "(display:grid) and (color:red)", "(display:nope) or (color:red)", "((display:grid))", "selector(a)",
  "(nope:1)", "", "()", "(display:grid) and", "not", "(--a:b)", "(color:red) and (display:grid) or (width:1px)", "(-webkit-appearance:none)", "(-moz-appearance:none)", "(position:-webkit-sticky)", "(position:sticky)", "(display:-webkit-box)"];
const PAIRS = [["display", "grid"], ["display", "nope"], ["position", "sticky"], ["width", ""], ["nope", "1"], ["-webkit-transform", "none"], ["-moz-transform", "none"], ["--x", "1"], ["DISPLAY", "FLEX"], ["display", "inherit"]];

function probe(w, d) {
  const out = { cases: {}, conditions: {}, pairs: {}, rules: {} };
  const root = d.createElement("div");
  root.innerHTML = PAGE;
  d.body.appendChild(root);
  const style = d.createElement("style");
  d.head.appendChild(style);
  for (const [name, css] of CASES) {
    style.textContent = `div,p,i{position:relative} ${css}`;
    out.cases[name] = ["a", "b", "c", "d"].map((id) => w.getComputedStyle(d.getElementById(id)).zIndex).join(" ");
  }
  for (const condition of CONDITIONS) out.conditions[condition] = w.CSS.supports(condition);
  for (const [property, value] of PAIRS) out.pairs[`${property}: ${value}`] = w.CSS.supports(property, value);
  const shape = (rule) => {
    const r = { is: rule.constructor.name, type: rule.type, text: rule.cssText };
    for (const key of ["selectorText", "conditionText", "name", "syntax", "inherits", "initialValue", "href", "layerName", "supportsText"]) if (key in rule) r[key] = rule[key];
    if (rule.nameList) r.nameList = [...rule.nameList];
    if (rule.media) r.media = rule.media.mediaText;
    if (rule.cssRules) r.rules = [...rule.cssRules].map(shape);
    if ("parentRule" in rule) r.inside = rule.parentRule === null ? null : rule.parentRule.constructor.name;
    return r;
  };
  style.textContent = "@layer a, b.c; @import url(\"none.css\") layer(x) supports(display: grid) screen; @layer d { .p { color: red } } @layer { .q { color: red } }"
    + "@supports (display: grid) { .r { color: red } } @media screen { .s { color: red } }"
    + ".t { color: red; &:hover { color: blue } > .u { color: green } width: 3px; @media screen { height: 4px; .v { color: lime } } }"
    + "@property --z { syntax: \"<length>\"; inherits: true; initial-value: 3px }";
  out.rules.sheet = [...style.sheet.cssRules].map(shape);
  const t = (name, ask) => { try { out.rules[name] = ask(); } catch (e) { out.rules[name] = `threw ${e.name}`; } };
  const nested = () => [...style.sheet.cssRules].find((rule) => rule.selectorText === ".t");
  t("insertNested", () => { nested().insertRule("&.new { z-index: 8 }", 0); return nested().cssRules[0].cssText; });
  t("insertNestedImplicit", () => { nested().insertRule(".new { z-index: 8 }", 0); return nested().cssRules[0].selectorText; });
  t("deleteNested", () => { const n = nested().cssRules.length; nested().deleteRule(0); return n - nested().cssRules.length; });
  t("changeParent", () => {
    style.textContent = ".none { &.y { z-index: 5 } }";
    const before = w.getComputedStyle(d.getElementById("a")).zIndex;
    style.sheet.cssRules[0].selectorText = ".x";
    return [before, w.getComputedStyle(d.getElementById("a")).zIndex];
  });
  t("changeCondition", () => { style.textContent = "@supports (display: grid) { #a { z-index: 5 } }"; style.sheet.cssRules[0].cssRules[0].style.zIndex = "6"; return w.getComputedStyle(d.getElementById("a")).zIndex; });
  t("register", () => { w.CSS.registerProperty({ name: "--reg", syntax: "*", inherits: false, initialValue: "11" }); style.textContent = "#a{z-index:var(--reg)}"; return w.getComputedStyle(d.getElementById("a")).zIndex; });
  t("registerTwice", () => w.CSS.registerProperty({ name: "--reg", syntax: "*", inherits: false }));
  t("registerBadName", () => w.CSS.registerProperty({ name: "reg", syntax: "*", inherits: false }));
  style.remove();
  root.remove();
  return out;
}
