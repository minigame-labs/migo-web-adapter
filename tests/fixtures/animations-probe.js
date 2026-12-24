// CSS animations and transitions and the Web Animations a page makes, asked the same way of Chromium and of the adapter:
// `await probe(window, document)`, of an empty 720 x 1280 page in no-quirks mode. Values are read of animations held at a time;
// events are the order they come in. animations.test.mjs compares the two.
//
// [name, keyframes, the animation, the property read, the element's own style]
const HELD = [
  ["opacity", "from{opacity:0}to{opacity:1}", "1s linear -.3s paused", "opacity"],
  ["opacity-to-own", "from{opacity:0}", "1s linear -.5s paused", "opacity", "opacity:.8"],
  ["ease", "from{opacity:0}to{opacity:1}", "1s -.3s paused", "opacity"],
  ["ease-in", "from{opacity:0}to{opacity:1}", "1s ease-in -.3s paused", "opacity"],
  ["ease-out", "from{opacity:0}to{opacity:1}", "1s ease-out -.3s paused", "opacity"],
  ["ease-in-out", "from{opacity:0}to{opacity:1}", "1s ease-in-out -.3s paused", "opacity"],
  ["bezier-overshoot", "from{width:0}to{width:100px}", "1s cubic-bezier(.3,-1,.7,2) -.8s paused", "width"],
  ["steps", "from{width:0}to{width:100px}", "1s steps(4) -.3s paused", "width"],
  ["steps-start", "from{width:0}to{width:100px}", "1s steps(4,start) -.3s paused", "width"],
  ["steps-start-before", "from{width:0}to{width:100px}", "1s steps(4,start) 5s backwards paused", "width"],
  ["steps-end-reversed-after", "from{width:0}to{width:100px}", "1s steps(4,start) -3s reverse forwards paused", "width"],
  ["steps-both", "from{width:0}to{width:100px}", "1s steps(4,jump-both) -.3s paused", "width"],
  ["steps-none", "from{width:0}to{width:100px}", "1s steps(4,jump-none) -.3s paused", "width"],
  ["step-end", "from{width:0}to{width:100px}", "1s step-end -.9s paused", "width"],
  ["linear-points", "from{width:0}to{width:100px}", "1s linear(0, .8 25%, 1) -.5s paused", "width"],
  ["keyframe-easing", "0%{width:0;animation-timing-function:steps(2)}50%{width:50px}100%{width:100px}", "1s linear -.3s paused", "width"],
  ["percentages", "0%{width:0}25%,75%{width:40px}100%{width:100px}", "1s linear -.8s paused", "width"],
  ["unsorted", "100%{width:100px}0%{width:0}", "1s linear -.25s paused", "width"],
  ["split-properties", "0%{width:0}50%{height:10px}100%{width:100px;height:20px}", "1s linear -.75s paused", "height"],
  ["important-is-ignored", "from{width:0}to{width:100px !important}", "1s linear -.5s paused", "width", "width:60px"],
  ["own-important-wins", "from{width:0}to{width:100px}", "1s linear -.5s paused", "width", "width:60px !important"],
  ["colour", "from{color:red}to{color:blue}", "1s linear -.25s paused", "color"],
  ["colour-alpha", "from{background-color:transparent}to{background-color:#fff}", "1s linear -.5s paused", "backgroundColor"],
  ["em", "from{width:0}to{width:10em}", "1s linear -.5s paused", "width", "font-size:20px"],
  ["percent", "from{width:0}to{width:50%}", "1s linear -.5s paused", "width"],
  ["percent-and-px", "from{width:100px}to{width:50%}", "1s linear -.5s paused", "width"],
  ["auto-is-a-step", "from{margin-left:auto}to{margin-left:10px}", "1s linear -.6s paused", "marginLeft"],
  ["transform-same", "from{transform:translateX(0) scale(1)}to{transform:translateX(100px) scale(3)}", "1s linear -.5s paused", "transform"],
  ["transform-none", "from{transform:none}to{transform:rotate(90deg)}", "1s linear -.5s paused", "transform"],
  ["transform-turns", "to{transform:rotate(1turn)}", "1s linear -.25s paused", "transform"],
  ["transform-mixed", "from{transform:translateX(100px)}to{transform:rotate(90deg)}", "1s linear -.5s paused", "transform"],
  ["transform-longer", "from{transform:translateX(100px)}to{transform:translateX(200px) scale(2)}", "1s linear -.5s paused", "transform"],
  ["transform-kinds", "from{transform:translateX(100px)}to{transform:translateY(50px)}", "1s linear -.5s paused", "transform"],
  ["transform-percent", "from{transform:translate(-50%,0)}to{transform:translate(0,0)}", "1s linear -.5s paused", "transform"],
  ["shadow", "from{box-shadow:none}to{box-shadow:0 0 10px red}", "1s linear -.5s paused", "boxShadow"],
  ["filter", "from{filter:blur(0)}to{filter:blur(10px)}", "1s linear -.5s paused", "filter"],
  ["visibility", "from{visibility:hidden}to{visibility:visible}", "1s linear -.1s paused", "visibility"],
  ["display-is-a-step", "from{z-index:1}to{z-index:4}", "1s linear -.5s paused", "zIndex"],
  ["font-size", "from{font-size:10px}to{font-size:30px}", "1s linear -.5s paused", "fontSize"],
  ["delay-without-fill", "from{opacity:0}to{opacity:1}", "1s linear 5s paused", "opacity"],
  ["delay-backwards", "from{opacity:0}to{opacity:1}", "1s linear 5s backwards paused", "opacity"],
  ["over-without-fill", "from{opacity:0}to{opacity:.4}", "1s linear -2s paused", "opacity"],
  ["over-forwards", "from{opacity:0}to{opacity:.4}", "1s linear -2s forwards paused", "opacity"],
  ["reverse", "from{opacity:0}to{opacity:1}", "1s linear -.3s reverse paused", "opacity"],
  ["alternate", "from{opacity:0}to{opacity:1}", "1s linear -1.3s infinite alternate paused", "opacity"],
  ["alternate-reverse", "from{opacity:0}to{opacity:1}", "1s linear -1.3s infinite alternate-reverse paused", "opacity"],
  ["reverse-easing", "from{opacity:0}to{opacity:1}", "1s ease-in -.3s reverse paused", "opacity"],
  ["half-iterations", "from{opacity:0}to{opacity:1}", "1s linear -9s 1.5 forwards paused", "opacity"],
  ["no-iterations", "from{opacity:.2}to{opacity:1}", "1s linear 0 forwards paused", "opacity"],
  ["no-duration", "from{opacity:0}to{opacity:.3}", "0s linear forwards", "opacity"],
  ["var", "from{width:0}to{width:var(--w)}", "1s linear -.5s paused", "width", "--w:80px"],
  ["unknown-name", "", "1s linear -.5s paused nothing", "opacity"],
];

async function probe(w, d) {
  const out = { held: {}, events: {}, transitions: {}, script: {} };
  const style = d.createElement("style");
  d.head.appendChild(style);
  // A callback is before its own frame's style: what was there before it is what the second one finds.
  const frame = () => new Promise((done) => w.requestAnimationFrame(() => w.requestAnimationFrame(() => done())));
  const wait = (ms) => new Promise((done) => w.setTimeout(done, ms));
  const box = (css) => {
    const div = d.createElement("div");
    div.className = "t";
    div.style.cssText = `width:200px;height:100px;${css}`;
    d.body.appendChild(div);
    return div;
  };
  for (const [name, keyframes, animation, property, own = ""] of HELD) {
    style.textContent = `@keyframes k{${keyframes}} .t{animation:${/nothing/.test(animation) ? animation : `${animation} k`}}`;
    const div = box(own);
    await frame();
    out.held[name] = w.getComputedStyle(div)[property];
    div.remove();
  }
  const NAMES = ["animationstart", "animationiteration", "animationend", "animationcancel", "transitionrun", "transitionstart", "transitionend", "transitioncancel"];
  const logged = (div, log) => {
    for (const type of NAMES) div.addEventListener(type, (e) => log.push(`${type} ${e.animationName ?? e.propertyName} ${Math.round(e.elapsedTime * 1000) / 1000}`));
    return log;
  };
  const about = (e) => [e.constructor.name, e.type, e.bubbles, e.cancelable, e.isTrusted, e.composed, e.pseudoElement, e.eventPhase];

  // The events of an animation, and what one is.
  style.textContent = "@keyframes k{from{opacity:0}to{opacity:1}} @keyframes j{to{width:3px}} .go{animation:k 40ms linear 2} .two{animation:k 40ms linear 30ms, j 90ms} .never{animation:k 40ms infinite}";
  let div = box("");
  let log = logged(div, []);
  let seen = null;
  d.body.addEventListener("animationend", (e) => { seen = [about(e), e.target === div]; }, { once: true });
  div.classList.add("go");
  await wait(250);
  out.events.twice = log.slice();
  out.events.what = seen;
  log.length = 0;
  div.className = "two";
  await wait(250);
  out.events.two = log.slice();
  log.length = 0;
  div.className = "";
  await frame();
  await wait(50);
  out.events.takenAwayAfterItsEnd = log.slice();
  div.className = "never";
  await wait(60);
  const ran = log.length > 0;
  log.length = 0;
  div.className = "";
  await wait(60);
  out.events.cancelled = [ran, log.map((entry) => entry.split(" ").slice(0, 2).join(" ")).filter((entry) => !/iteration/.test(entry))];
  log.length = 0;
  div.className = "never";
  await wait(60);
  log.length = 0;
  div.style.display = "none";
  await wait(60);
  out.events.hidden = log.map((entry) => entry.split(" ").slice(0, 2).join(" ")).filter((entry) => !/iteration/.test(entry));
  div.remove();

  // What is not shown runs nothing, and starts again when it is.
  style.textContent = "@keyframes k{from{opacity:0}to{opacity:1}} .run{animation:k 40ms linear} .off{display:none}";
  const outer = box("");
  div = d.createElement("div");
  outer.appendChild(div);
  log = logged(div, []);
  div.className = "run";
  await wait(120);
  const turn = async (hide, show) => { log.length = 0; hide(); await wait(50); show(); await wait(120); return log.map((entry) => entry.split(" ")[0]); };
  out.events.parentHiddenByStyle = await turn(() => { outer.style.display = "none"; }, () => { outer.style.display = ""; });
  out.events.parentHiddenByClass = await turn(() => outer.classList.add("off"), () => outer.classList.remove("off"));
  outer.remove();

  // Told in the order they came to be, whichever began first.
  style.textContent = "@keyframes k{from{opacity:0}to{opacity:1}} .first{animation:k 60.5ms linear} .second{animation:k 60ms linear}";
  const ends = [];
  const pair = ["first", "second"].map((name) => { const el = box(""); el.addEventListener("animationend", () => ends.push(name)); el.className = name; return el; });
  await wait(200);
  out.events.inOrder = ends;
  for (const el of pair) el.remove();

  // A handler, an attribute's, and a prefixed listener, which is told only where nothing else is.
  div = box("");
  const order = [];
  div.onanimationend = () => order.push("handler");
  div.addEventListener("webkitAnimationEnd", (e) => order.push(`webkit ${e.type}`));
  div.className = "go";
  await wait(200);
  div.remove();
  div = box("");
  div.addEventListener("webkitAnimationEnd", (e) => order.push(`webkit alone ${e.type}`));
  div.className = "go";
  await wait(200);
  out.events.handlers = order;
  div.remove();

  // Transitions.
  const transition = async (name, css, change, read, held) => {
    style.textContent = css;
    const el = box("");
    const events = logged(el, []);
    await frame();
    change(el);
    const now = w.getComputedStyle(el)[read];
    const running = el.getAnimations ? el.getAnimations() : [];
    const answer = { now, running: running.map((a) => `${a.constructor.name} ${a.transitionProperty}`).sort() };
    if (held !== undefined && running.length > 0) {
      for (const a of running) { a.pause(); a.currentTime = held; }
      answer.held = w.getComputedStyle(el)[read];
      for (const a of running) a.finish();
    }
    await wait(held === undefined ? 160 : 60);
    answer.after = w.getComputedStyle(el)[read];
    if (held === undefined) answer.events = events.slice().sort();
    out.transitions[name] = answer;
    el.remove();
  };
  await transition("opacity", ".t{opacity:0;transition:opacity 50ms linear}.on{opacity:1}", (el) => el.classList.add("on"), "opacity");
  await transition("held", ".t{opacity:0;transition:opacity 1s linear}.on{opacity:1}", (el) => el.classList.add("on"), "opacity", 250);
  await transition("eased", ".t{opacity:0;transition:opacity 1s}.on{opacity:1}", (el) => el.classList.add("on"), "opacity", 250);
  await transition("by-style", ".t{transition:all 1s linear}", (el) => { el.style.transform = "translateX(100px)"; }, "transform", 500);
  await transition("shorthand", ".t{transition:margin 50ms}", (el) => { el.style.margin = "10px"; }, "marginTop");
  await transition("delayed", ".t{opacity:0;transition:opacity 40ms linear 40ms}.on{opacity:1}", (el) => el.classList.add("on"), "opacity");
  await transition("not-its-property", ".t{opacity:0;transition:width 50ms}.on{opacity:1}", (el) => el.classList.add("on"), "opacity");
  await transition("no-duration", ".t{opacity:0;transition:opacity 0s}.on{opacity:1}", (el) => el.classList.add("on"), "opacity");
  await transition("from-auto", ".t{transition:left 50ms;position:absolute}", (el) => { el.style.left = "10px"; }, "left");
  await transition("visibility", ".t{visibility:hidden;transition:visibility 1s linear}.on{visibility:visible}", (el) => el.classList.add("on"), "visibility", 100);
  await transition("two", ".t{opacity:0;transition:opacity 40ms, width 80ms}.on{opacity:1;width:10px}", (el) => el.classList.add("on"), "width");
  await transition("same-value", ".t{opacity:1;transition:opacity 50ms}.on{opacity:1}", (el) => el.classList.add("on"), "opacity");
  await transition("transition-on-the-new-style", ".t{opacity:0}.on{opacity:1;transition:opacity 1s linear}", (el) => el.classList.add("on"), "opacity", 500);
  await transition("reflowed", ".t{opacity:1}", (el) => { el.style.transition = "none"; el.style.opacity = "0"; void el.offsetWidth; el.style.transition = "opacity 1s linear"; el.style.opacity = "1"; }, "opacity", 250);
  await transition("not-reflowed", ".t{opacity:1}", (el) => { el.style.opacity = "0"; el.style.transition = "opacity 1s linear"; el.style.opacity = "1"; }, "opacity", 250);
  await transition("shown", ".t{display:none;opacity:0;transition:opacity 1s}", (el) => { el.style.display = "block"; el.style.opacity = "1"; }, "opacity", 250);
  await transition("shown-from-part", ".t{display:none;opacity:0;transition:opacity 1s linear}", (el) => { el.style.display = "block"; el.style.opacity = "0.5"; }, "opacity", 500);
  await transition("over-important", ".t{opacity:0 !important;transition:opacity 1s linear}.on{opacity:1 !important}", (el) => el.classList.add("on"), "opacity", 250);
  await transition("of-what-it-inherits", "body{--w:10px}body.wide{--w:20px}.t{padding-left:var(--w);transition:padding-left 1s linear}", () => d.body.classList.add("wide"), "paddingLeft", 500);
  d.body.className = "";
  await transition("of-what-its-parent-has", ".t{padding-left:var(--w);transition:padding-left 1s linear}", () => d.body.style.setProperty("--w", "30px"), "paddingLeft", 500);
  d.body.style.removeProperty("--w");
  // Turned back half way: the way back is as long as the way there was.
  style.textContent = ".t{opacity:0;transition:opacity 1s linear}.on{opacity:1}";
  div = box("");
  await frame();
  div.classList.add("on");
  w.getComputedStyle(div).opacity;
  let [there] = div.getAnimations();
  there.pause();
  there.currentTime = 400;
  await frame();
  div.classList.remove("on");
  const back = w.getComputedStyle(div).opacity;
  const [returning] = div.getAnimations();
  out.transitions.turnedBack = [back, returning && Math.round(returning.effect.getComputedTiming().duration), returning === there];
  div.remove();
  // One just put in the document starts from nothing.
  style.textContent = ".t{opacity:1;transition:opacity 1s}";
  div = box("opacity:0");
  div.style.opacity = "1";
  out.transitions.inserted = [w.getComputedStyle(div).opacity, div.getAnimations().length];
  div.remove();

  // element.animate.
  style.textContent = "";
  div = box("");
  const t = (name, ask) => { try { out.script[name] = ask(); } catch (e) { out.script[name] = `threw ${e.name}`; } };
  const played = div.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1000, easing: "linear" });
  t("what", () => [played.constructor.name, played.effect.constructor.name, played.effect.target === div, played.playState, played.pending, played.playbackRate, played.id, played.replaceState]);
  t("timing", () => { const { delay, direction, duration, easing, endDelay, fill, iterationStart, iterations } = played.effect.getTiming(); return [delay, direction, duration, easing, endDelay, fill, iterationStart, String(iterations)]; });
  t("keyframes", () => played.effect.getKeyframes().map(({ offset, computedOffset, easing, opacity, composite }) => [offset, computedOffset, easing, opacity, composite]));
  t("held", () => { played.pause(); played.currentTime = 300; return [w.getComputedStyle(div).opacity, played.playState, played.currentTime]; });
  t("list", () => [div.getAnimations().length, d.getAnimations().length]);
  t("finished", () => { played.finish(); return [played.playState, played.currentTime, w.getComputedStyle(div).opacity, div.getAnimations().length]; });
  t("cancelled", () => { const a = div.animate({ opacity: [0, 0.5] }, 500); a.pause(); a.currentTime = 250; const during = w.getComputedStyle(div).opacity; a.finished.catch(() => {}); a.cancel(); return [during, a.playState, a.currentTime, w.getComputedStyle(div).opacity]; });
  t("reversed", () => { const a = div.animate({ opacity: [0, 1] }, 1000); a.pause(); a.currentTime = 200; a.reverse(); const r = [a.playbackRate, a.playState]; a.cancel(); a.finished.catch(() => {}); return r; });
  t("offsets", () => { const a = div.animate([{ width: "0px" }, { width: "30px", offset: 0.75 }, { width: "100px" }], 1000); a.pause(); a.currentTime = 500; const v = w.getComputedStyle(div).width; a.finished.catch(() => {}); a.cancel(); return v; });
  t("fill", () => { const a = div.animate([{ width: "0px" }, { width: "30px" }], { duration: 100, fill: "forwards" }); a.finish(); const v = [w.getComputedStyle(div).width, a.playState]; a.cancel(); return v; });
  t("oneKeyframe", () => { const a = div.animate({ width: "0px" }, 1000); a.pause(); a.currentTime = 250; const v = w.getComputedStyle(div).width; a.finished.catch(() => {}); a.cancel(); return v; });
  t("css-names", () => { const a = div.animate([{ backgroundColor: "red" }, { backgroundColor: "blue" }], 1000); a.pause(); a.currentTime = 500; const v = w.getComputedStyle(div).backgroundColor; a.finished.catch(() => {}); a.cancel(); return v; });
  t("rate", () => { const a = div.animate({ opacity: [0, 1] }, 1000); a.playbackRate = 2; const v = a.playbackRate; a.finished.catch(() => {}); a.cancel(); return v; });
  t("badEasing", () => div.animate({ opacity: [0, 1] }, { duration: 1, easing: "nope" }));
  t("badDuration", () => div.animate({ opacity: [0, 1] }, { duration: -1 }));
  t("badOffset", () => div.animate([{ opacity: 0, offset: 0.8 }, { opacity: 1, offset: 0.2 }], 1));
  t("noKeyframes", () => { const a = div.animate(null, 10); const v = a.playState; a.cancel(); a.finished.catch(() => {}); return v; });
  t("timeline", () => [d.timeline.constructor.name, typeof d.timeline.currentTime, played.timeline === d.timeline]);
  const happened = [];
  const short = div.animate([{ opacity: 0 }, { opacity: 1 }], 40);
  short.onfinish = (e) => happened.push(["finish", e.constructor.name, e.target === short, e.currentTime]);
  short.addEventListener("finish", () => happened.push("listener"));
  short.ready.then((a) => happened.push(["ready", a === short, a.playState]));
  await short.finished.then((a) => happened.push(["finished", a === short, a.playState]));
  await wait(60);
  out.script.happened = happened;
  const stopped = div.animate([{ opacity: 0 }, { opacity: 1 }], 1000);
  const refused = stopped.finished.then(() => "kept", (e) => e.name);
  let told = null;
  stopped.oncancel = (e) => { told = [e.type, e.currentTime]; };
  stopped.cancel();
  out.script.refused = await refused;
  await wait(60);
  out.script.toldCancel = told;
  t("constructor", () => { const a = new w.Animation(new w.KeyframeEffect(div, { opacity: [0, 1] }, 100)); const before = a.playState; a.play(); const v = [before, a.playState]; a.cancel(); a.finished.catch(() => {}); return v; });
  div.remove();
  style.textContent = "@keyframes k { from, 50% { opacity: 0; margin: 1px } to { opacity: 1 !important } nope { color: red } 120% { color: red } } @-webkit-keyframes w { to { width: 3px } }";
  const [k, webkit] = style.sheet.cssRules;
  t("rule", () => [k.constructor.name, k.type, k.name, k.length, k.cssText, webkit.cssText, webkit.type, k[0] === k.cssRules[0]]);
  t("keyframe", () => [k[0].constructor.name, k[0].type, k[0].keyText, k[0].style.opacity, k[0].cssText, k[1].keyText, k[0].parentRule === k, k[0].parentStyleSheet === style.sheet]);
  t("findRule", () => [k.findRule("100%") === k[1], k.findRule("to") === k[1], k.findRule("0%"), k.findRule("0%, 50%") === k[0]]);
  t("changeKeyframe", () => {
    style.textContent = "@keyframes k { from { width: 0 } to { width: 100px } } .t { animation: k 1s linear -.5s paused }";
    const el = box("");
    const before = w.getComputedStyle(el).width;
    style.sheet.cssRules[0].cssRules[1].style.width = "50px";
    const after = w.getComputedStyle(el).width;
    el.remove();
    return [before, after];
  });
  t("calculatedTimes", () => {
    const seen = [];
    for (const said of [
      "animation:k 1s linear paused;animation-delay:calc(var(--a) + var(--b) * -2)", "animation:k calc(500ms * 2) calc(var(--a) - .6s) linear paused",
      "animation:k 1s linear paused;animation-duration:max(1s, 2000ms);animation-delay:min(-1s, -300ms)", "animation:k 1s -1.25s linear paused;animation-iteration-count:calc(1 + 1)",
      "animation:k 1s -1.25s linear paused calc(4 / 2)", "animation:k calc(500ms * 2) -1.25s linear paused calc(4 / 2)", "transition-duration:auto", "animation:k 1s linear paused;animation-delay:calc(1px + 2px)", "animation:k 1s linear paused;animation-delay:calc(1s + 2)",
      "transition:opacity calc(100ms * 2) calc(0.1s + 50ms)",
    ]) {
      style.textContent = `@keyframes k { from { width: 0 } to { width: 100px } } .t { --a: 100ms; --b: .2s; ${said} }`;
      const el = box("");
      const { animationDelay, animationDuration, animationIterationCount, transitionDuration, transitionDelay, width } = w.getComputedStyle(el);
      seen.push([animationDelay, animationDuration, animationIterationCount, transitionDuration, transitionDelay, width].join(" | "));
      el.remove();
    }
    return seen;
  });
  t("changeRule", () => { k.appendRule("25% { opacity: .5 }"); k.deleteRule("to"); k[0].keyText = "10%"; k.name = "z"; return k.cssText; });
  style.remove();
  return out;
}
