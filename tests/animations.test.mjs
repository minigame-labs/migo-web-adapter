// CSS animations and transitions, and the Web Animations a script makes, do what Chromium 155 has them do: each property's
// value part of the way, the events and their order, what `getAnimations()` and `element.animate()` answer.
// fixtures/animations-probe.js asks both. Of 525 web games, 45 wait for a `transitionend` and 43 for an `animationend`, which
// never came: the splash screens that go at the end of their animation stayed.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const FRAME = 8;
const hostTimeout = setTimeout;
let asked = 0;   // the frames asked for
globalThis.requestAnimationFrame = (callback) => { asked++; return hostTimeout(() => callback(performance.now()), FRAME); };
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 720, windowHeight: 1280, screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  getSystemInfoSync: () => ({ platform: "windows", system: "Windows 10", language: "en", version: "1.0.0", screenWidth: 720, screenHeight: 1280, pixelRatio: 1 }),
  onWindowResize: () => {}, createImage: () => ({}),
  createCanvas: () => ({ width: 300, height: 150, toDataURL: () => "data:,", getContext() { return null; } }),
  onTouchStart: () => {}, onTouchMove: () => {}, onTouchEnd: () => {}, onTouchCancel: () => {},
};
await import("../src/index.js");

const file = (name) => fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const probe = new Function(`${file("animations-probe.js")}; return probe;`)();
document.body.style.margin = "8px";
const ours = JSON.parse(JSON.stringify(await probe(globalThis, document)));
document.body.style.margin = "";
const theirs = JSON.parse(file("animations-chromium.json"));
for (const part of ["held", "events", "transitions", "script"]) test(part, () => assert.deepEqual(ours[part], theirs[part]));

const settle = (ms) => new Promise((done) => setTimeout(done, ms));
const styled = (css) => { const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style); return style; };

test("a page that asks for no frames is told of its animations, and none is asked for by one that shows on no canvas", async () => {
  const style = styled("@keyframes k { to { opacity: 0 } } .splash { animation: k 60ms } .spin { animation: k 10s infinite }");
  const splash = document.createElement("div");
  const spin = document.createElement("div");
  document.body.append(splash, spin);
  let ended = 0;
  splash.addEventListener("animationend", () => { ended++; splash.remove(); });
  await settle(40);
  splash.className = "splash";
  await settle(160);
  assert.equal(ended, 1);
  assert.equal(splash.isConnected, false);
  spin.className = "spin";
  await settle(60);
  const before = asked;
  await settle(200);
  assert.ok(asked - before <= 1, `${asked - before} frames were asked for`);
  // Yet its value moves for who asks.
  const [then] = [getComputedStyle(spin).opacity];
  await settle(120);
  assert.notEqual(getComputedStyle(spin).opacity, then);
  spin.remove();
  style.remove();
});

test("a canvas goes where the animation of what it is in has it, a frame at a time, and stays where it ends", async () => {
  const style = styled("@keyframes in { from { transform: translateX(-100px) } } .wrap { position: absolute; left: 0; top: 0 } .wrap.on { animation: in 120ms linear } canvas { width: 50px; height: 50px; display: block }");
  const wrap = document.createElement("div");
  wrap.className = "wrap";
  const canvas = document.createElement("canvas");
  wrap.appendChild(canvas);
  document.body.appendChild(wrap);
  await settle(30);
  assert.equal(canvas.getBoundingClientRect().left, 0);
  const before = asked;
  wrap.classList.add("on");
  assert.equal(canvas.getBoundingClientRect().left, -100);
  await settle(60);
  const midway = canvas.getBoundingClientRect().left;
  assert.ok(midway > -100 && midway < 0, `${midway}`);
  await settle(120);
  assert.equal(canvas.getBoundingClientRect().left, 0);
  assert.ok(asked - before >= 5, `${asked - before} frames were asked for`);
  wrap.remove();
  style.remove();
});

test("className is the class attribute to who observes it", async () => {
  const div = document.createElement("div");
  const seen = [];
  const observer = new MutationObserver((records) => seen.push(...records.map((r) => [r.attributeName, r.oldValue])));
  observer.observe(div, { attributes: true, attributeOldValue: true });
  div.className = "a";
  div.classList.add("b");
  div.setAttribute("class", "c");
  await settle(0);
  observer.disconnect();
  assert.deepEqual(seen, [["class", null], ["class", "a"], ["class", "a b"]]);
});

test("a data attribute no selector asks for changes no style; one that is asked for does", () => {
  const style = styled("[data-on] { z-index: 4 } :not([data-off]) > i { z-index: 5 }");
  const div = document.createElement("div");
  const i = document.createElement("i");
  div.appendChild(i);
  document.body.appendChild(div);
  assert.equal(getComputedStyle(div).zIndex, "auto");
  div.setAttribute("data-score", "1");
  div.setAttribute("data-on", "");
  assert.equal(getComputedStyle(div).zIndex, "4");
  assert.equal(getComputedStyle(i).zIndex, "5");
  div.setAttribute("data-off", "");
  assert.equal(getComputedStyle(i).zIndex, "auto");
  div.removeAttribute("data-on");
  assert.equal(getComputedStyle(div).zIndex, "auto");
  div.remove();
  style.remove();
});
