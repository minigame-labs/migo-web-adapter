// What a style declaration reads back (src/css-value.js): every expected value is Chrome 155's own answer to the same write.

import assert from "node:assert/strict";

globalThis.migo = {
  createCanvas: () => ({ width: 0, height: 0, getContext: () => ({}), toDataURL: () => "data:," }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667, pixelRatio: 2, platform: "devtools", system: "test" }),
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 667, pixelRatio: 2 }),
  onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
};
await import("../src/index.js");

const CHROME = {
  opacity: { ".5": "0.5", "50%": "0.5", "1.50": "1.5", "+.5": "0.5", "1e-1": "0.1", "2": "2", "-1": "-1", "0.123456789": "0.123457", "  .5  ": "0.5",
    "0.30000000000000004": "0.3", "1000000": "1e+06", "100%": "1", "0%": "0" },
  zIndex: { "+5": "5", "-3": "-3", "2147483647": "2147483647", "1000000": "1000000", "10000000000": "2147483647" },
  lineHeight: { ".9": "0.9", "1.50em": "1.5em", "normal": "normal", "0": "0" },
  left: { ".5px": "0.5px", "1.50PX": "1.5px", "0": "0px", "-0": "0px", "-0px": "0px", "0.0px": "0px", "-0.5px": "-0.5px", "-.5px": "-0.5px", "12.3456789px": "12.3457px", "1234567.891px": "1.23457e+06px",
    "0.0000001px": "1e-07px", "1e2px": "100px", "calc(50% - .5px)": "calc(50% - 0.5px)", "999999px": "999999px", "123456.7px": "123457px", "99999.95px": "99999.9px",
    "0.00001px": "1e-05px", "33.333333%": "33.3333%" },
  margin: { "0": "0px", "0 auto": "0px auto", ".5em 1.0px": "0.5em 1px" },
  transform: { "scale(.5)": "scale(0.5)", "scaleX(0.0)": "scaleX(0)", "translate(.5px, 1.50px)": "translate(0.5px, 1.5px)", "translate(0,0)": "translate(0px, 0px)",
    "translate( 5px , 6px )": "translate(5px, 6px)", "rotate(.50turn)": "rotate(0.5turn)", "rotate(0)": "rotate(0deg)", "rotate(-0deg)": "rotate(0deg)", "translate(12.5px, 0px) scale(1.25)": "translate(12.5px, 0px) scale(1.25)", "matrix(1,0,0,1,0.5,0)": "matrix(1, 0, 0, 1, 0.5, 0)",
    "rotate3d(0, 0, 1, 0)": "rotate3d(0, 0, 1, 0deg)", "rotateX(0) skew(0, 0)": "rotateX(0deg) skew(0deg, 0deg)", "translateZ(0) scale(0)": "translateZ(0px) scale(0)" },
  transitionDuration: { ".3s": "0.3s" },
  filter: { "blur(.5px)": "blur(0.5px)", "brightness(50%)": "brightness(50%)" },
  backgroundImage: { "url(a1.50.png)": "url(\"a1.50.png\")", "url('b.png')": "url(\"b.png\")", "url(data:image/png;base64,AA==)": "url(\"data:image/png;base64,AA==\")",
    "linear-gradient(0deg, red .5%, blue)": "linear-gradient(0deg, red 0.5%, blue)" },
  color: { "#FFF": "rgb(255, 255, 255)", "rgba(1,2,3,.5)": "rgba(1, 2, 3, 0.5)" },
  fontFamily: { "\"F .5\", serif": "\"F .5\", serif" },
  content: { "\"0.50\"": "\"0.50\"" },
};
const wrong = [];
for (const [property, cases] of Object.entries(CHROME)) {
  for (const [written, expected] of Object.entries(cases)) {
    const style = document.createElement("div").style;
    style[property] = written;
    if (style[property] !== expected) wrong.push(`${property}: ${written} -> ${style[property]}, not ${expected}`);
  }
}
assert.deepEqual(wrong, []);

// Every write is one of CSS text, the second to a property as the first.
const style = document.createElement("div").style;
style.lineHeight = "1.5";
style.lineHeight = 1.2;
assert.equal(style.lineHeight, "1.2", "a number is its digits");
style.opacity = 0.5;
style.opacity = 0.25;
assert.equal(style.cssText, "line-height: 1.2; opacity: 0.25;");
style.opacity = undefined;
assert.equal(style.opacity, "0.25", "no value of the property's: the declaration stands");
style.opacity = null;
style.lineHeight = "";
assert.equal(style.cssText, "");
assert.equal(style.length, 0);
assert.deepEqual(Object.keys(style), []);
style.left = "1px"; style.top = "2px"; style.left = "3px";
assert.equal(style.cssText, "left: 3px; top: 2px;", "a declaration set again keeps its place");
style.setProperty("color", "red", "important");
style.color = "blue";
assert.equal(style.getPropertyPriority("color"), "", "a plain write is not important");
style.setProperty("--x", " .5 ");
assert.equal(style.getPropertyValue("--x").trim(), ".5", "a custom property is the page's text");

// GSAP 1.x's test for opacity.
const box = document.createElement("div");
box.innerHTML = "<a style='top:1px;opacity:.55;'>a</a>";
assert.ok(/^0.55/.test(box.getElementsByTagName("a")[0].style.opacity));

console.log("CSS VALUE TEST PASSED");
