// What a shadow tree does, asked of whatever runs it: the lines Chromium 155 answers are shadow-tree-chromium.json.
async function shadowTreeProbe() {
  const lines = [];
  const say = (name, ...values) => lines.push(`${name}: ${values.map((value) => (value && value.nodeType ? label(value) : Array.isArray(value) ? `[${value.map((v) => (v && v.nodeType ? label(v) : v === globalThis ? "window" : String(v))).join(" ")}]` : value === globalThis ? "window" : String(value))).join(" ")}`);
  const label = (node) => (node.nodeType === 9 ? "document" : node.nodeType === 11 ? `root(${node.host ? label(node.host) : ""})` : node.nodeType === 3 ? `"${node.data}"` : node.id ? `#${node.id}` : node.localName);
  const thrown = (name, run) => { try { run(); say(name, "no error"); } catch (error) { say(name, error.name); } };
  const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
  const stage = document.createElement("div");
  stage.id = "stage";
  document.body.appendChild(stage);
  const make = (html, inner, init = { mode: "open" }) => {
    stage.innerHTML = html;
    const host = stage.firstElementChild;
    const root = host.attachShadow(init);
    root.innerHTML = inner;
    return { host, root, $: (id) => root.getElementById(id) };
  };
  const css = (element, name) => getComputedStyle(element)[name];

  { // the interface
    const div = document.createElement("div");
    say("none", div.shadowRoot, typeof div.attachShadow);
    const root = div.attachShadow({ mode: "open", delegatesFocus: true });
    say("root", root instanceof ShadowRoot, root instanceof DocumentFragment, root.nodeType, root.nodeName, root.host === div, div.shadowRoot === root, root.mode, root.delegatesFocus, root.slotAssignment);
    say("parent", root.parentNode, root.parentElement, root.getRootNode() === root, root.ownerDocument === document, root.isConnected);
    const closed = document.createElement("x-closed");
    say("closed", closed.attachShadow({ mode: "closed" }).mode, closed.shadowRoot);
    thrown("twice", () => div.attachShadow({ mode: "open" }));
    thrown("no init", () => document.createElement("div").attachShadow());
    thrown("no mode", () => document.createElement("div").attachShadow({}));
    thrown("bad mode", () => document.createElement("div").attachShadow({ mode: "x" }));
    for (const tag of ["span", "button", "input", "a", "section", "x-any", "ul"]) thrown(`on ${tag}`, () => document.createElement(tag).attachShadow({ mode: "open" }));
    thrown("constructor", () => new ShadowRoot());
  }
  { // the tree
    const { host, root, $ } = make('<div id="h"><b id="light"></b></div>', '<p id="p"><canvas id="c" width="10" height="10"></canvas></p>');
    const p = $("p"), c = $("c");
    say("html", root.innerHTML.startsWith('<p id="p"><canvas'), host.innerHTML, host.childNodes.length);
    say("connected", p.isConnected, c.isConnected, root.isConnected);
    say("roots", p.getRootNode(), c.getRootNode(), c.getRootNode({ composed: true }), root.getRootNode({ composed: true }));
    say("contains", document.contains(p), host.contains(p), root.contains(p), root.contains(root));
    say("parents", p.parentNode, p.parentElement, c.parentElement);
    say("found", document.getElementById("p"), document.querySelector("#p"), stage.querySelectorAll("*").length, root.querySelector("p > canvas"), root.querySelectorAll("*").length);
    say("closest", c.closest("p"), c.closest("div"), c.matches("p canvas"), c.matches("div canvas"), p.matches(":host p"), host.matches(":host"));
    say("text", host.textContent === "", root.children.length, root.firstElementChild, root.childElementCount);
    stage.removeChild(host);
    say("disconnected", p.isConnected, c.isConnected);
  }
  { // events
    const { host, root, $ } = make('<div id="h"></div>', '<p id="p"><b id="b"></b></p>');
    const heard = [];
    const hear = (on, name, type) => {
      on.addEventListener(type, (e) => heard.push(`${name}>${e.eventPhase}${e.target === globalThis ? "window" : label(e.target)}`), true);
      on.addEventListener(type, (e) => heard.push(`${name}<${e.eventPhase}${e.target === globalThis ? "window" : label(e.target)}`));
    };
    for (const type of ["ping", "enter"]) for (const [on, name] of [[$("b"), "b"], [$("p"), "p"], [root, "root"], [host, "host"], [stage, "stage"], [document, "doc"]]) hear(on, name, type);
    let path = null, outside = null;
    $("b").addEventListener("ping", (e) => { path = e.composedPath(); });
    host.addEventListener("ping", (e) => { outside = e.composedPath(); });
    let event = new Event("ping", { bubbles: true, composed: true });
    say("dispatched", $("b").dispatchEvent(event));
    say("composed", heard.splice(0));
    say("path", path);
    say("outside", outside.length === path.length, event.target, event.composedPath());
    event = new Event("ping", { bubbles: true });
    $("b").dispatchEvent(event);
    say("not composed", heard.splice(0), event.target);
    event = new Event("enter", { composed: true });
    $("b").dispatchEvent(event);
    say("not bubbling", heard.splice(0), event.target);
    event = new Event("ping", { bubbles: true });
    root.dispatchEvent(event);
    say("at the root", heard.splice(0));
    let related = [];
    for (const [on, name] of [[$("b"), "b"], [root, "root"], [host, "host"], [stage, "stage"]]) on.addEventListener("mouseover", (e) => related.push(`${name} ${label(e.target)} ${e.relatedTarget ? label(e.relatedTarget) : null}`));
    $("b").dispatchEvent(new MouseEvent("mouseover", { bubbles: true, composed: true, relatedTarget: $("p") }));
    say("from within", related.splice(0));
    $("b").dispatchEvent(new MouseEvent("mouseover", { bubbles: true, composed: true, relatedTarget: stage }));
    say("from without", related.splice(0));
    host.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, composed: true, relatedTarget: $("p") }));
    say("to the host", related.splice(0));
    $("b").click();
    let clicked = null;
    document.addEventListener("click", (e) => { clicked = e.target; }, { once: true });
    $("b").click();
    say("click", clicked);
  }
  { // a closed tree's path
    const { host, root } = make('<div id="h"></div>', '<b id="b"></b>', { mode: "closed" });
    const paths = [];
    root.firstChild.addEventListener("ping", (e) => paths.push(e.composedPath().length));
    host.addEventListener("ping", (e) => paths.push(e.composedPath().slice(0, 2).map(label).join(" ")));
    root.firstChild.dispatchEvent(new Event("ping", { bubbles: true, composed: true }));
    say("closed path", paths);
  }
  { // slots
    const { host, root, $ } = make('<div id="h">one<b id="b" slot="s"></b><i id="i"></i><u id="u" slot="none"></u></div>', '<slot id="d"><em id="em"></em></slot><p id="p"><slot name="s" id="s"></slot></p><slot name="s" id="s2">fallback</slot>');
    const $h = (id) => document.getElementById(id);
    const shown = () => ["d", "s", "s2"].map((id) => `${id}=${$(id).assignedNodes().map(label).join(",")}`);
    say("assigned", shown());
    say("elements", $("d").assignedElements(), $("s2").assignedNodes({ flatten: true }), $("s2").assignedElements({ flatten: true }));
    say("slot of", $h("b").assignedSlot, $h("i").assignedSlot, $h("u").assignedSlot, host.firstChild.assignedSlot, $h("b").slot, $("em").assignedSlot);
    const changes = [];
    root.addEventListener("slotchange", (e) => changes.push(`${label(e.target)} ${e.bubbles} ${e.composed}`));
    await turn();
    say("first", changes.splice(0));
    $h("u").slot = "s";
    say("renamed", shown());
    await turn();
    say("changed", changes.splice(0));
    $("s").name = "none";
    await turn();
    say("slot renamed", shown(), changes.splice(0));
    $h("i").remove();
    host.appendChild(document.createElement("q")).id = "q";
    host.setAttribute("title", "x");
    await turn();
    say("moved", shown(), changes.splice(0));
    const path = [];
    $h("q").addEventListener("ping", (e) => path.push(...e.composedPath().slice(0, 5)));
    $h("q").dispatchEvent(new Event("ping", { bubbles: true }));
    say("through the slot", path);
    const heard = [];
    for (const [on, name] of [[$("d"), "slot"], [root, "root"], [host, "host"]]) on.addEventListener("ping", (e) => heard.push(`${name} ${label(e.target)} ${e.eventPhase}`));
    $h("q").dispatchEvent(new Event("ping", { bubbles: true }));
    say("heard at the slot", heard);
  }
  { // slots given their nodes by script
    const { host, $ } = make('<div id="h"><b id="b"></b><i id="i"></i></div>', '<slot id="one"></slot><slot id="two"></slot>', { mode: "open", slotAssignment: "manual" });
    say("manual", $("one").assignedNodes().length);
    $("one").assign(host.children[0], host.children[1]);
    $("two").assign(host.children[1]);
    say("given", $("one").assignedNodes(), $("two").assignedNodes(), host.children[1].assignedSlot);
    $("two").assign();
    say("taken", $("two").assignedNodes(), host.children[1].assignedSlot);
  }
  { // styles
    document.head.insertAdjacentHTML("beforeend", `<style id="outer">
      #stage { color: rgb(1, 1, 1); --v: rgb(9, 9, 9); font-size: 20px }
      p { color: rgb(200, 0, 0) } .wins { width: 50px; height: 30px !important }
      #h::part(knob) { width: 70px; height: 5px !important } b { letter-spacing: 3px }
    </style>`);
    const { host, root, $ } = make('<div id="h" class="wins on" data-x="1"><b id="b" class="k">b</b><i id="i">i</i></div>', `<style>
      :host { display: block; width: 10px; height: 10px !important; position: relative; text-indent: 4px }
      :host(.on) { letter-spacing: 1px } :host(.off) { letter-spacing: 9px } :host([data-x]) { text-indent: 2px }
      :host-context(#stage) p { opacity: .5 } :host > p { padding-left: 3px } div p { padding-left: 99px }
      p { font-size: 11px; color: inherit; text-indent: inherit } #v { color: var(--v) } *{ margin-top: 1px }
      ::slotted(b) { width: 5px; letter-spacing: 8px; display: block; text-indent: inherit } ::slotted(i) { display: block } ::slotted(.k) { height: 6px } ::slotted(i) { height: 7px !important }
      #knob { width: 1px; height: 2px !important; display: block }
    </style><p id="p">t</p><em id="v">v</em><slot id="s"></slot><b id="knob" part="knob big"></b>`);
    const $h = (id) => document.getElementById(id);
    say("host", css(host, "display"), css(host, "width"), css(host, "height"), css(host, "position"), css(host, "textIndent"), css(host, "letterSpacing"), css(host, "marginTop"));
    say("inside", css($("p"), "color"), css($("p"), "fontSize"), css($("p"), "opacity"), css($("p"), "paddingLeft"), css($("p"), "textIndent"), css($("v"), "color"));
    say("slotted", css($h("b"), "width"), css($h("b"), "height"), css($h("b"), "letterSpacing"), css($h("b"), "display"), css($h("i"), "height"), css($h("b"), "textIndent"), css($h("b"), "marginTop"));
    say("part", css($("knob"), "width"), css($("knob"), "height"), $("knob").part.length, $("knob").part.contains("big"));
    say("slot", css($("s"), "display"));
    host.className = "off";
    say("host changed", css(host, "width"), css(host, "letterSpacing"));
    host.removeAttribute("data-x");
    say("attribute gone", css(host, "textIndent"));
    say("sheets", document.styleSheets.length > 0, root.styleSheets.length, root.styleSheets[0].cssRules.length, [...document.styleSheets].includes(root.styleSheets[0]));
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("p { color: rgb(0, 5, 0); font-size: 13px }");
    root.adoptedStyleSheets = [sheet];
    say("adopted", root.adoptedStyleSheets.length, document.adoptedStyleSheets.length, css($("p"), "color"), css($("p"), "fontSize"));
    sheet.replaceSync("p { color: rgb(0, 6, 0) }");
    say("replaced", css($("p"), "color"), css($("p"), "fontSize"));
    root.querySelector("style").remove();
    say("removed", root.styleSheets.length, css($("p"), "fontSize"), css(host, "position"));
    thrown("adopting", () => { root.adoptedStyleSheets = [document.styleSheets[0]]; });
    document.getElementById("outer").remove();
  }
  { // custom elements
    const log = [];
    const define = (name, inner, init) => customElements.define(name, class extends HTMLElement {
      constructor() { super(); log.push(`new ${name}`); if (inner !== undefined) this.attachShadow(init || { mode: "open" }).innerHTML = inner; }
      connectedCallback() { log.push(`in ${name} ${this.isConnected}`); }
      disconnectedCallback() { log.push(`out ${name}`); }
    });
    define("s-inner");
    define("s-outer", "<p><s-inner></s-inner></p><slot></slot>", { mode: "closed" });
    const outer = document.createElement("s-outer");
    say("made", log.splice(0));
    outer.innerHTML = "<s-inner></s-inner>";
    say("filled", log.splice(0));
    stage.replaceChildren(outer);
    say("put in", log.splice(0));
    outer.remove();
    say("taken out", log.splice(0));
  }
  { // the box of what is shown
    const { host, root, $ } = make('<div id="h" style="position:absolute;left:0;top:0;width:200px;height:100px"><canvas id="l" width="20" height="10"></canvas><canvas id="n" slot="no" width="20" height="10"></canvas></div>',
      '<style>:host{display:flex}canvas{width:60px;height:40px}#w{flex:1;display:flex;justify-content:center;align-items:center}</style><canvas id="c" width="30" height="20"></canvas><div id="w"><slot></slot></div>');
    const box = (element) => { const r = element.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].join(","); };
    say("boxes", box($("c")), box($("w")), box(document.getElementById("l")), box(document.getElementById("n")));
    say("rects", document.getElementById("n").getClientRects().length, $("c").getClientRects().length, $("w").offsetParent);
    say("at a point", document.elementFromPoint(10, 10), root.elementFromPoint(10, 10), document.elementFromPoint(130, 50));
    host.style.display = "none";
    say("hidden", box($("c")), box(document.getElementById("l")));
  }
  { // focus
    const { host, root, $ } = make('<div id="h"></div>', '<input id="a"><b id="b" tabindex="0"></b>');
    const heard = [];
    for (const [on, name] of [[root, "root"], [stage, "stage"]]) for (const type of ["focusin", "focusout"]) on.addEventListener(type, (e) => heard.push(`${name} ${type} ${label(e.target)} ${e.relatedTarget ? label(e.relatedTarget) : null}`));
    $("a").focus();
    say("focused", document.activeElement, root.activeElement, $("a").matches(":focus"), host.matches(":focus-within"), heard.splice(0));
    $("b").focus();
    say("moved on", document.activeElement, root.activeElement, heard.splice(0));
    $("b").blur();
    say("blurred", document.activeElement, root.activeElement, heard.splice(0));
    const other = make('<div id="h2"></div>', '<p></p><b id="b" tabindex="0"></b>', { mode: "open", delegatesFocus: true });
    other.host.focus();
    say("delegated", document.activeElement, other.root.activeElement);
    other.host.remove();
    say("gone", document.activeElement, other.root.activeElement);
    stage.innerHTML = '<p id="p"><input id="a"></p>';
    const input = document.getElementById("a");
    for (const type of ["blur", "change", "focusout"]) input.addEventListener(type, (e) => heard.push(`${type} ${input.isConnected}`));
    input.focus();
    input.value = "typed";
    stage.replaceChildren();
    say("removed with the focus", document.activeElement, heard.splice(0));
    await turn();
    say("and later", document.activeElement, heard.splice(0));
  }
  { // copies and observers
    const { host, root } = make('<div id="h"><b></b></div>', "<p></p>");
    say("copy", host.cloneNode(true).shadowRoot, host.cloneNode(true).childNodes.length);
    say("clonable", (() => { const d = document.createElement("div"); d.attachShadow({ mode: "open", clonable: true }).innerHTML = "<i></i>"; const copy = d.cloneNode(false); return copy.shadowRoot ? copy.shadowRoot.innerHTML : null; })());
    thrown("root copy", () => root.cloneNode(true));
    const seen = [];
    const observer = new MutationObserver((records) => { for (const record of records) seen.push(label(record.target)); });
    observer.observe(stage, { childList: true, subtree: true });
    root.appendChild(document.createElement("i"));
    await turn();
    say("not seen outside", seen);
    observer.observe(root, { childList: true, subtree: true });
    root.appendChild(document.createElement("i"));
    await turn();
    say("seen", seen);
    observer.disconnect();
    const walker = document.createTreeWalker(root, 1);
    const walked = [];
    while (walker.nextNode()) walked.push(walker.currentNode);
    say("walked", walked);
  }
  stage.remove();
  return lines;
}
