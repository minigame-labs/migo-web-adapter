// What a page finds in ranges, the selection, popovers, channels and the smaller parts of `navigator`, asked the same way of
// Chromium and of the adapter: `probe(window, document)`, of an empty page. ranges.test.mjs compares the two.
async function probe(window, document) {
  const out = {};
  const tick = (ms = 30) => new Promise((resolve) => window.setTimeout(resolve, ms));
  const failed = (error) => `${error.name}: ${error.message}`;
  const attempt = (run) => { try { const value = run(); return value === undefined ? "undefined" : value; } catch (error) { return failed(error); } };
  const markup = (node) => { const holder = document.createElement("div"); holder.appendChild(node.cloneNode(true)); return holder.innerHTML; };
  const root = document.createElement("div");
  document.body.appendChild(root);
  const HTML = "<p id=\"a\">one<b>two<i>three</i></b>four</p><!--c--><ul><li>x</li><li>y</li></ul>tail";
  const fresh = () => { root.textContent = ""; root.innerHTML = HTML; return root; };
  // A node as the way to it from the root: "0/1/0".
  const way = (node) => {
    if (node === null) return null;
    const steps = [];
    let at = node;
    for (; at && at !== root; at = at.parentNode) steps.unshift(at.parentNode ? [...at.parentNode.childNodes].indexOf(at) : `${at.nodeName}`);
    return (at === root ? "/" : "") + steps.join("/");
  };
  const at = (path) => path === "" ? root : path.split("/").reduce((node, i) => node.childNodes[i], root);
  const told = (range) => `${way(range.startContainer)}:${range.startOffset} ${way(range.endContainer)}:${range.endOffset}`;
  const make = (a, i, b, j) => { const range = document.createRange(); range.setStart(at(a), i); range.setEnd(at(b), j); return range; };
  const step = (name, run) => { fresh(); out[name] = attempt(run); };

  const PLACES = [["0/0", 1, "0/0", 3], ["0/0", 1, "0/1/0", 2], ["0/1/0", 1, "0/2", 2], ["0", 1, "0", 2], ["", 0, "", 4], ["0/1/1/0", 2, "2/1/0", 1],
    ["", 1, "2", 1], ["0/1", 1, "3", 2], ["2/0", 0, "2/0", 1], ["0/2", 4, "2", 0], ["1", 0, "1", 1], ["2", 1, "2", 1]];
  PLACES.forEach(([a, i, b, j], n) => {
    step(`text ${n}`, () => make(a, i, b, j).toString());
    step(`common ${n}`, () => way(make(a, i, b, j).commonAncestorContainer));
    step(`clone ${n}`, () => { const range = make(a, i, b, j); const holder = document.createElement("div"); holder.appendChild(range.cloneContents()); return [holder.innerHTML, told(range), root.innerHTML === HTML]; });
    step(`extract ${n}`, () => { const range = make(a, i, b, j); const holder = document.createElement("div"); holder.appendChild(range.extractContents()); return [holder.innerHTML, told(range), root.innerHTML]; });
    step(`delete ${n}`, () => { const range = make(a, i, b, j); range.deleteContents(); return [told(range), root.innerHTML]; });
    step(`insert ${n}`, () => { const range = make(a, i, b, j); range.insertNode(document.createElement("hr")); return [told(range), root.innerHTML]; });
    step(`surround ${n}`, () => { const range = make(a, i, b, j); const em = document.createElement("em"); em.textContent = "old"; range.surroundContents(em); return [told(range), root.innerHTML]; });
    step(`nodes ${n}`, () => { const range = make(a, i, b, j); return ["", "0", "0/0", "0/1", "0/1/1", "0/2", "1", "2", "2/1", "3"].map((path) => (range.intersectsNode(at(path)) ? 1 : 0)).join(""); });
    step(`points ${n}`, () => { const range = make(a, i, b, j); return [["", 0], ["", 2], ["0/1/0", 1], ["0/2", 2], ["2/0", 1], ["3", 0]].map(([path, k]) => `${range.comparePoint(at(path), k)}${range.isPointInRange(at(path), k)}`); });
  });
  step("insert a fragment", () => { const range = make("0/0", 1, "0/0", 1); const f = document.createDocumentFragment(); f.append("A", document.createElement("br"), "B"); range.insertNode(f); return [told(range), root.innerHTML]; });
  step("insert its own next", () => { const range = make("", 1, "", 2); range.insertNode(at("1")); return [told(range), root.innerHTML]; });
  step("insert an ancestor", () => { make("0/1/0", 1, "0/1/0", 1).insertNode(at("0")); });
  step("insert in a comment", () => { make("1", 0, "1", 0).insertNode(document.createElement("a")); });
  step("surround across", () => { make("0/0", 1, "0/1/0", 1).surroundContents(document.createElement("em")); });
  step("collapse", () => { const range = make("0", 0, "0", 2); const results = [range.collapsed]; const other = range.cloneRange(); range.collapse(); other.collapse(true); return [...results, told(range), told(other), range.collapsed]; });
  step("the other end comes along", () => { const range = make("0", 0, "0", 1); range.setStart(at("2"), 1); const one = told(range); range.setEnd(at("0/0"), 1); return [one, told(range)]; });
  step("another tree", () => { const range = make("0", 0, "0", 1); const alone = document.createElement("s"); alone.textContent = "zz"; range.setEnd(alone, 1); return [told(range), range.toString(), range.startContainer === alone]; });
  step("beside", () => { const range = document.createRange(); range.setStartBefore(at("0/1")); range.setEndAfter(at("2/0")); const one = told(range); range.setStartAfter(at("0")); range.setEndBefore(at("3")); const two = told(range); range.selectNode(at("0/1/1")); const three = told(range); range.selectNodeContents(at("0/1")); return [one, two, three, told(range)]; });
  step("compare", () => { const a = make("0/0", 1, "2", 1), b = make("0", 1, "3", 1); return [0, 1, 2, 3, 65536].map((how) => a.compareBoundaryPoints(how, b)); });
  step("constants", () => [Range.START_TO_START, Range.START_TO_END, Range.END_TO_END, Range.END_TO_START, document.createRange().END_TO_START]);
  step("a new one", () => { const range = new Range(); return [range.startContainer === document, range.startOffset, range.collapsed, String(range), Object.prototype.toString.call(range), range instanceof AbstractRange, range.detach() === undefined]; });
  const errors = {
    "offset past the text": () => document.createRange().setStart(at("0/0"), 9), "offset past the children": () => document.createRange().setEnd(at("0"), 9),
    "no node": () => document.createRange().setStart(null, 0), "no parent": () => document.createRange().selectNode(document.createElement("a")),
    "compare how": () => document.createRange().compareBoundaryPoints(9, document.createRange()), "compare trees": () => { const r = document.createRange(), a = document.createElement("a"); r.selectNodeContents(a); r.compareBoundaryPoints(0, document.createRange()); },
    "point elsewhere": () => { const r = make("0", 0, "0", 1); r.comparePoint(document.createElement("a"), 0); }, "doctype": () => document.createRange().setStart(document.implementation.createHTMLDocument("").doctype || document.doctype, 0),
    "an abstract one": () => new AbstractRange(), "negative": () => document.createRange().setStart(at("0"), -1), "surround with a fragment": () => make("0", 0, "0", 1).surroundContents(document.createDocumentFragment()),
  };
  for (const name of Object.keys(errors)) step(`error: ${name}`, errors[name]);
  step("a fixed one", () => { const range = new StaticRange({ startContainer: at("0/0"), startOffset: 1, endContainer: at("0/0"), endOffset: 2 }); at("0/0").data = ""; return [told(range), range.collapsed, "setStart" in range]; });

  // Changes to the tree, and where a range over it is after.
  const moves = {
    "insert before it": () => root.insertBefore(document.createElement("hr"), root.firstChild), "insert at its start": () => root.insertBefore(document.createElement("hr"), at("1")),
    "append": () => root.append("more"), "remove one before": () => at("0").remove(), "remove what the start is in": () => at("0/1").remove(), "remove the end": () => at("2").remove(),
    "empty": () => { root.textContent = "gone"; }, "innerHTML": () => { at("0").innerHTML = "<u>new</u>"; }, "text set": () => { at("0/1/0").data = "TWO"; },
    "text inserted": () => at("0/1/0").insertData(0, "zz"), "text appended": () => at("0/1/0").appendData("zz"), "text deleted": () => at("0/1/0").deleteData(0, 1), "text replaced": () => at("0/1/0").replaceData(0, 2, "abcd"),
    "text split": () => { at("0/1/0").splitText(1); }, "split before": () => { at("0/0").splitText(1); }, "moved": () => at("0").appendChild(at("2")), "replaced": () => at("2").replaceWith("a", "b"),
    "normalized": () => { at("0/1/0").splitText(1); at("0/1/1").splitText(1); at("0").normalize(); },
  };
  for (const name of Object.keys(moves)) {
    step(`after: ${name}`, () => { const ranges = [make("0/1/0", 2, "2", 1), make("", 1, "", 3), make("0", 1, "0/1/1/0", 3)]; moves[name](); return ranges.map(told); });
  }

  step("markup", () => {
    const range = document.createRange(); range.selectNodeContents(root);
    const f = range.createContextualFragment("a<b>c</b><!--d--><td>e</td>");
    const table = document.createElement("table"); root.appendChild(table); range.selectNodeContents(table);
    return [f.nodeType, markup(f), markup(range.createContextualFragment("<tr><td>1</td></tr>")), markup(document.createRange().createContextualFragment("<body><p>q"))];
  });
  step("markup's scripts", () => { window.__ran = 0; const range = document.createRange(); range.selectNodeContents(root); const f = range.createContextualFragment("<script>window.__ran++</" + "script>"); const before = window.__ran; root.appendChild(f); return [before, window.__ran]; });
  step("boxes", () => {
    root.innerHTML = "<div style='position:absolute;left:10px;top:20px;width:30px;height:40px'></div><div style='position:absolute;left:100px;top:5px;width:50px;height:10px'><p></p></div>";
    const range = document.createRange(); range.selectNodeContents(root);
    const box = (r) => [r.left, r.top, r.width, r.height];
    const all = box(range.getBoundingClientRect()); range.collapse(true);
    const two = document.createRange(); two.selectNode(root.lastChild);
    return [all, box(range.getBoundingClientRect()), range.getClientRects().length, box(two.getBoundingClientRect())];
  });

  // The selection.
  const selection = window.getSelection();
  const state = () => [way(selection.anchorNode), selection.anchorOffset, way(selection.focusNode), selection.focusOffset, selection.isCollapsed, selection.rangeCount, selection.type, selection.direction, String(selection)];
  let changes = 0;
  document.addEventListener("selectionchange", () => changes++);
  const select = async (name, run) => {
    fresh(); selection.removeAllRanges(); await tick(); changes = 0;
    const result = attempt(run); await tick();
    out[`selection: ${name}`] = [result, ...state(), changes];
  };
  await select("nothing", () => [selection === document.getSelection(), Object.prototype.toString.call(selection)]);
  await select("a range", () => { const range = make("0/0", 1, "0/1/0", 2); selection.addRange(range); return selection.getRangeAt(0) === range; });
  await select("a second range", () => { selection.addRange(make("0/0", 1, "0/0", 2)); selection.addRange(make("2", 0, "2", 1)); });
  await select("its range moved", () => { const range = make("0/0", 1, "0/0", 2); selection.addRange(range); range.setEnd(at("0/2"), 1); });
  await select("a range elsewhere", () => { const range = document.createRange(); range.selectNodeContents(document.createElement("a")); selection.addRange(range); });
  await select("collapse", () => selection.collapse(at("0/0"), 2));
  await select("collapse to nothing", () => { selection.collapse(at("0/0"), 2); selection.collapse(null); });
  await select("backwards", () => selection.setBaseAndExtent(at("2/0/0"), 1, at("0/0"), 1));
  await select("extend back", () => { selection.collapse(at("0/2"), 2); selection.extend(at("0/0"), 1); });
  await select("to start", () => { selection.setBaseAndExtent(at("0/0"), 0, at("0/2"), 2); selection.collapseToStart(); });
  await select("to end", () => { selection.setBaseAndExtent(at("0/0"), 0, at("0/2"), 2); selection.collapseToEnd(); });
  await select("all children", () => selection.selectAllChildren(at("0")));
  await select("contains", () => { selection.selectAllChildren(at("0")); return [selection.containsNode(at("0")), selection.containsNode(at("0"), true), selection.containsNode(at("0/1")), selection.containsNode(at("2"), true)]; });
  await select("delete", () => { selection.setBaseAndExtent(at("0/0"), 1, at("0/2"), 2); selection.deleteFromDocument(); return root.innerHTML; });
  await select("its text removed", () => { selection.selectAllChildren(at("0/1")); at("0").remove(); });
  await select("removed", () => { const range = make("0/0", 1, "0/0", 2); selection.addRange(range); selection.removeRange(range); });
  await select("range that is not there", () => selection.getRangeAt(0));
  await select("extend nothing", () => selection.extend(at("0"), 0));
  await select("to start of nothing", () => selection.collapseToStart());
  await select("remove another", () => selection.removeRange(document.createRange()));
  await select("offset past the end", () => selection.collapse(at("0/0"), 99));

  // Popovers.
  const heard = [];
  const popover = (kind) => { const el = document.createElement("div"); el.setAttribute("popover", kind); el.id = `p${heard.length}`; root.appendChild(el); for (const type of ["beforetoggle", "toggle"]) el.addEventListener(type, (e) => heard.push([el.title, type, e.oldState, e.newState, e.cancelable, e.bubbles, e instanceof ToggleEvent])); return el; };
  root.textContent = "";
  const one = popover(""), two = popover("auto"), manual = popover("manual");
  one.title = "one"; two.title = "two"; manual.title = "manual";
  const shown = () => [one, two, manual].map((el) => (el.matches(":popover-open") ? 1 : 0) + window.getComputedStyle(el).display);
  const states = [shown()];
  one.showPopover(); manual.showPopover(); states.push(shown());
  await tick(); two.showPopover(); states.push(shown());
  await tick(); two.hidePopover(); two.showPopover(); two.hidePopover(); states.push(shown());
  await tick(); states.push([two.togglePopover(), two.togglePopover(), two.togglePopover(true), two.togglePopover(true), two.togglePopover(false)]);
  await tick(); two.showPopover(); two.remove(); root.appendChild(two); states.push(shown());
  await tick(); two.addEventListener("beforetoggle", (e) => e.preventDefault()); two.showPopover(); states.push(shown());
  await tick();
  out["popovers"] = states;
  out["popover events"] = heard;
  out["popover property"] = ["", "auto", "MANUAL", "other", "hint"].map((value) => { const el = document.createElement("div"); el.setAttribute("popover", value); return el.popover; }).concat([document.createElement("div").popover], (() => { const el = document.createElement("div"); el.popover = "manual"; const a = el.getAttribute("popover"); el.popover = null; return [a, el.getAttribute("popover")]; })());
  out["popover errors"] = [attempt(() => document.createElement("div").showPopover()), attempt(() => { const el = document.createElement("div"); el.popover = "auto"; el.showPopover(); }), attempt(() => { manual.showPopover(); }), attempt(() => { one.hidePopover(); })];
  const dialog = document.createElement("dialog"); root.appendChild(dialog);
  const dialogState = () => [window.getComputedStyle(dialog).display !== "none", dialog.matches(":open"), dialog.matches(":modal")];
  const dialogs = [dialogState()]; dialog.show(); dialogs.push(dialogState()); dialog.close(); dialog.showModal(); dialogs.push(dialogState()); dialog.close(); dialogs.push(dialogState());
  out["dialogs"] = dialogs;

  // Channels.
  const got = [];
  const a = new BroadcastChannel("x"), b = new BroadcastChannel("x"), c = new BroadcastChannel("y"), d = new BroadcastChannel("x");
  for (const [name, channel] of Object.entries({ a, b, c, d })) channel.onmessage = (e) => got.push([name, e.data, e.origin === window.location.origin, e.target === channel]);
  b.addEventListener("message", (e) => got.push(["b too", e.data]));
  const sent = { n: 1 };
  a.postMessage(sent); sent.n = 2; got.push("posted"); b.postMessage([3]); d.close();
  await tick(60);
  out["channels"] = got;
  out["channel errors"] = [attempt(() => new BroadcastChannel()), attempt(() => a.postMessage(() => {}).x).split(":")[0], attempt(() => d.postMessage(1)), attempt(() => d.close()), a.name, Object.prototype.toString.call(a)];

  // The document, and the navigator.
  const other = document.implementation.createHTMLDocument("t");
  const theirs = other.createElement("section"); theirs.innerHTML = "<b>k</b>"; other.body.appendChild(theirs);
  out["adopt"] = [document.adoptNode(theirs) === theirs, theirs.parentNode, theirs.ownerDocument === document, theirs.firstChild.ownerDocument === document, other.body.childNodes.length, attempt(() => document.adoptNode(other)), attempt(() => document.adoptNode(null))];
  const nav = window.navigator;
  out["navigator"] = [nav.javaEnabled(), nav.webdriver === true || nav.webdriver === false, nav.doNotTrack, nav.plugins.item(99), nav.plugins.namedItem("Shockwave Flash"), nav.plugins["Shockwave Flash"] === undefined, nav.mimeTypes["application/x-shockwave-flash"] === undefined,
    Object.prototype.toString.call(nav.plugins), Object.prototype.toString.call(nav.mimeTypes), typeof nav.plugins[Symbol.iterator], nav.plugins.refresh() === undefined];
  const later = async (run) => { try { return await run(); } catch (error) { return failed(error); } };
  out["permissions"] = [await later(async () => { const s = await nav.permissions.query({ name: "accelerometer" }); return [s.name, s.state, s.onchange, Object.prototype.toString.call(s)]; }), await later(() => nav.permissions.query({ name: "no" })), await later(() => nav.permissions.query({})), await later(() => nav.permissions.query()), await later(() => nav.permissions.query(1))];
  const estimate = await nav.storage.estimate();
  out["storage"] = [typeof estimate.quota, typeof estimate.usage, estimate.quota > estimate.usage, typeof await nav.storage.persisted()];
  out["beacon"] = [attempt(() => nav.sendBeacon()), attempt(() => nav.sendBeacon("ftp://x/")), attempt(() => nav.sendBeacon("http://[")), nav.sendBeacon("/beacon", "x".repeat(65537)), nav.sendBeacon("/beacon", "x"), nav.sendBeacon("/beacon")];
  out["wake lock"] = await later(async () => { const lock = await nav.wakeLock.request("screen"); let n = 0; lock.addEventListener("release", () => n++); const first = [lock.type, lock.released]; await lock.release(); await lock.release(); await tick(); return [...first, lock.released, n, await later(() => nav.wakeLock.request("system"))]; });
  root.remove();
  return out;
}
