// The elements HTML has an interface of their own for: each tag's interface and its class string, the attributes that are its
// properties, an <a>'s address parts, <select> with its <option>s, <label>, constraint validation, <table>, <dialog>,
// <progress>, <meter>, <iframe>, and DOMTokenList over any attribute. A page that told an anchor from a heading by its class
// string, split an address through `a.hostname`, built a menu from `select.options` or a leaderboard with `table.insertRow()`
// found a plain HTMLElement with none of it.
import assert from "node:assert/strict";

globalThis.migo = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  getSystemInfoSync: () => ({ platform: "android", system: "x", language: "en", version: "1", screenWidth: 390, screenHeight: 844, pixelRatio: 3 }),
  onWindowResize: () => {},
  createImage: () => ({}), createCanvas: () => ({ getContext: () => ({}) }),
  getFileSystemManager: () => ({ readFileSync() { throw new Error("none"); } }),
};
await import("../src/index.js");

let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const make = (tag) => document.createElement(tag);
const tag = (value) => Object.prototype.toString.call(value);
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test("each tag makes the interface HTML gives it, with its class string, below HTMLElement", () => {
  const expected = {
    div: "HTMLDivElement", span: "HTMLSpanElement", p: "HTMLParagraphElement", h1: "HTMLHeadingElement", h6: "HTMLHeadingElement",
    a: "HTMLAnchorElement", area: "HTMLAreaElement", button: "HTMLButtonElement", select: "HTMLSelectElement",
    option: "HTMLOptionElement", optgroup: "HTMLOptGroupElement", label: "HTMLLabelElement", fieldset: "HTMLFieldSetElement",
    legend: "HTMLLegendElement", ul: "HTMLUListElement", ol: "HTMLOListElement", li: "HTMLLIElement", dl: "HTMLDListElement",
    table: "HTMLTableElement", thead: "HTMLTableSectionElement", tbody: "HTMLTableSectionElement", tr: "HTMLTableRowElement",
    td: "HTMLTableCellElement", th: "HTMLTableCellElement", col: "HTMLTableColElement", caption: "HTMLTableCaptionElement",
    iframe: "HTMLIFrameElement", dialog: "HTMLDialogElement", details: "HTMLDetailsElement", progress: "HTMLProgressElement",
    meter: "HTMLMeterElement", output: "HTMLOutputElement", pre: "HTMLPreElement", blockquote: "HTMLQuoteElement", br: "HTMLBRElement",
    hr: "HTMLHRElement", meta: "HTMLMetaElement", base: "HTMLBaseElement", title: "HTMLTitleElement", source: "HTMLSourceElement",
    track: "HTMLTrackElement", map: "HTMLMapElement", slot: "HTMLSlotElement", datalist: "HTMLDataListElement", time: "HTMLTimeElement",
    data: "HTMLDataElement", ins: "HTMLModElement", embed: "HTMLEmbedElement", object: "HTMLObjectElement", picture: "HTMLPictureElement",
    font: "HTMLFontElement", frameset: "HTMLFrameSetElement", marquee: "HTMLMarqueeElement", menu: "HTMLMenuElement",
    section: "HTMLElement", nav: "HTMLElement", strong: "HTMLElement", "my-widget": "HTMLElement", bogus: "HTMLUnknownElement",
  };
  for (const [name, interfaceName] of Object.entries(expected)) {
    const element = make(name);
    assert.equal(element.constructor.name, interfaceName, name);
    assert.equal(tag(element), `[object ${interfaceName}]`, name);
    assert.equal(element instanceof globalThis[interfaceName], true, name);
    assert.equal(element instanceof HTMLElement, true, name);
    assert.equal(element.tagName, name.toUpperCase());
  }
  assert.equal(tag(document.body), "[object HTMLBodyElement]");
  assert.equal(tag(document.head), "[object HTMLHeadElement]");
  assert.equal(tag(document.documentElement), "[object HTMLHtmlElement]");
  assert.equal(make("DIV") instanceof HTMLDivElement, true, "a tag is read in lower case");
});

test("a clone and a parsed fragment make the same interface", () => {
  const holder = make("div");
  holder.innerHTML = "<a href='x'>l</a><table><tr><td>c</td></tr></table><select><option>o</option></select>";
  const kinds = [...holder.querySelectorAll("*")].map((element) => element.constructor.name);
  assert.deepEqual(kinds, ["HTMLAnchorElement", "HTMLTableElement", "HTMLTableSectionElement", "HTMLTableRowElement", "HTMLTableCellElement", "HTMLSelectElement", "HTMLOptionElement"]);
  const copy = holder.cloneNode(true);
  assert.equal(copy.firstChild.constructor.name, "HTMLAnchorElement");
  assert.equal(copy.firstChild.getAttribute("href"), "x");
});

test("table markup gets the structure HTML's parser gives it: sections, rows, cells closed by the next", () => {
  const holder = make("div");
  holder.innerHTML = "<table><tr><td>a<td>b<tr><th>c</table>";
  const table = holder.firstChild;
  assert.equal(table.childNodes.length, 1);
  assert.equal(table.firstChild.tagName, "TBODY", "a row started in a table is in a <tbody>");
  assert.equal(table.tBodies.length, 1);
  assert.deepEqual([...table.rows].map((row) => [...row.cells].map((cell) => cell.textContent)), [["a", "b"], ["c"]]);
  holder.innerHTML = "<table><td>x</td></table>";
  assert.deepEqual([...holder.querySelectorAll("*")].map((element) => element.tagName), ["TABLE", "TBODY", "TR", "TD"], "a cell started in a table gets its section and row");
  holder.innerHTML = "<table><thead><tr><th>h<tbody><tr><td>b<tfoot><tr><td>f</table>";
  const sections = holder.firstChild.childNodes.map((node) => node.tagName);
  assert.deepEqual(sections, ["THEAD", "TBODY", "TFOOT"], "a section started closes the one before");
  assert.deepEqual([...holder.firstChild.rows].map((row) => row.textContent), ["h", "b", "f"]);
  const target = make("table");
  target.innerHTML = "<tr><td>1</td></tr>";
  assert.equal(target.firstChild.tagName, "TBODY", "a table's innerHTML is parsed in the table");
  const body = make("tbody");
  body.innerHTML = "<td>2</td>";
  assert.equal(body.firstChild.tagName, "TR", "a section's: a cell gets its row");
  const row = make("tr");
  row.innerHTML = "<td>3<td>4";
  assert.equal(row.cells.length, 2);
  holder.innerHTML = "<table><tr><td><table><td>in</table><td>out</table>";
  const outer = holder.firstChild;
  assert.deepEqual([...outer.rows[0].cells].map((cell) => cell.textContent), ["in", "out"], "a cell in a table in a cell is the inner table's");
  assert.equal(outer.rows[0].cells[0].firstChild.rows.length, 1);
  holder.innerHTML = "<div><tr><td>no table</td></tr></div>";
  assert.equal(holder.querySelector("tbody"), null, "outside a table nothing is supplied");
});

test("a form's elements: live, in tree order, the controls it owns wherever they are, a name shared is a RadioNodeList", () => {
  const form = make("form");
  form.id = "f1";
  form.innerHTML = "<input name=user><input type=image name=img><fieldset><input type=radio name=pick value=a><input type=radio name=pick value=b checked></fieldset><object></object>";
  document.body.appendChild(form);
  const outside = make("input");
  outside.name = "extra";
  outside.setAttribute("form", "f1");
  document.body.appendChild(outside);
  const elements = form.elements;
  assert.equal(tag(elements), "[object HTMLFormControlsCollection]");
  assert.equal(elements instanceof HTMLCollection, true);
  assert.deepEqual([...elements].map((element) => element.name || element.tagName), ["user", "FIELDSET", "pick", "pick", "OBJECT", "extra"]);
  assert.equal(form.length, 6, "no image button; the control outside that names the form is one");
  assert.equal(elements.user, form.querySelector("input"));
  assert.equal(elements.namedItem("extra"), outside);
  const pick = elements.pick;
  assert.equal(pick instanceof RadioNodeList, true);
  assert.equal(pick.length, 2);
  assert.equal(pick.value, "b");
  pick.value = "a";
  assert.equal(form.querySelector("input[value=a]").checked, true);
  assert.equal(pick.value, "a");
  assert.equal(elements.namedItem("nothing"), null);
  const late = make("select");
  form.appendChild(late);
  assert.equal(elements.length, 7, "the collection is live");
  assert.equal(form.elements, elements, "always the same object");
  outside.remove();
  assert.equal(elements.length, 6);
  const loose = make("input");
  loose.setAttribute("form", "f1");
  const holder = make("form");
  holder.appendChild(loose);
  assert.equal(loose.form, holder, "out of the document, a `form` attribute does not count: the form it is in owns it");
  const looseSelect = make("select");
  looseSelect.setAttribute("form", "f1");
  holder.appendChild(looseSelect);
  assert.equal(looseSelect.form, holder);
  document.body.appendChild(holder);
  assert.equal(loose.form, form, "in the document, it names its form");
  assert.equal(looseSelect.form, form);
  assert.equal(form.elements.length, 8);
  loose.setAttribute("form", "no-such-form");
  assert.equal(loose.form, null, "a `form` attribute that names no form gives the control none");
  const submitter = make("button");
  submitter.setAttribute("form", "f1");
  holder.appendChild(submitter);
  let submitted = null;
  form.addEventListener("submit", (event) => { submitted = event.submitter; event.preventDefault(); });
  form.requestSubmit(submitter);
  assert.equal(submitted, submitter, "a submit button the form owns from outside it can submit it");
  assert.throws(() => holder.requestSubmit(submitter), (e) => e.name === "NotFoundError");
  holder.remove();
  form.remove();
});

test("DOM objects have their class strings, and a window object its own", () => {
  assert.equal(tag(new Event("x")), "[object Event]");
  assert.equal(tag(new MouseEvent("x")), "[object MouseEvent]");
  assert.equal(tag(document.createTextNode("t")), "[object Text]");
  assert.equal(tag(new DOMException("m", "AbortError")), "[object DOMException]");
  assert.equal(tag(make("div").classList), "[object DOMTokenList]");
  assert.equal(tag({}), "[object Object]");
});

test("a property and its attribute are one: a string, a boolean, a keyword, a number", () => {
  const div = make("div");
  div.align = "center";
  assert.equal(div.getAttribute("align"), "center");
  div.setAttribute("align", "left");
  assert.equal(div.align, "left");
  const button = make("button");
  assert.equal(button.type, "submit");
  button.type = "RESET";
  assert.equal(button.getAttribute("type"), "RESET");
  assert.equal(button.type, "reset");
  button.setAttribute("type", "bogus");
  assert.equal(button.type, "submit");
  assert.equal(button.disabled, false);
  button.disabled = true;
  assert.equal(button.getAttribute("disabled"), "");
  button.disabled = false;
  assert.equal(button.hasAttribute("disabled"), false);
  const list = make("ol");
  assert.equal(list.start, 1);
  list.start = 5;
  assert.equal(list.getAttribute("start"), "5");
  list.setAttribute("start", "-3x");
  assert.equal(list.start, -3);
  list.setAttribute("start", "bad");
  assert.equal(list.start, 1);
  list.reversed = true;
  assert.equal(list.hasAttribute("reversed"), true);
  const meta = make("meta");
  meta.httpEquiv = "refresh";
  assert.equal(meta.getAttribute("http-equiv"), "refresh");
  const cell = make("td");
  assert.equal(cell.colSpan, 1);
  cell.setAttribute("colspan", "5000");
  assert.equal(cell.colSpan, 1000);
  cell.setAttribute("colspan", "0");
  assert.equal(cell.colSpan, 1);
  cell.rowSpan = 3;
  assert.equal(cell.getAttribute("rowspan"), "3");
  const label = make("label");
  label.htmlFor = "field";
  assert.equal(label.getAttribute("for"), "field");
  const iframe = make("iframe");
  iframe.allowFullscreen = true;
  assert.equal(iframe.hasAttribute("allowfullscreen"), true);
  assert.equal(iframe.loading, "eager");
  iframe.setAttribute("loading", "LAZY");
  assert.equal(iframe.loading, "lazy");
});

test("an <a>: href resolved against the document, the parts of the address read and written back", () => {
  const a = make("a");
  assert.equal(a.href, "");
  assert.equal(a.protocol, ":");
  assert.equal(a.hostname, "");
  a.href = "http://user:pw@host.example:8080/p/q.html?x=1#frag";
  assert.deepEqual([a.protocol, a.username, a.password, a.host, a.hostname, a.port, a.pathname, a.search, a.hash, a.origin],
    ["http:", "user", "pw", "host.example:8080", "host.example", "8080", "/p/q.html", "?x=1", "#frag", "http://host.example:8080"]);
  a.hash = "other";
  assert.equal(a.getAttribute("href"), "http://user:pw@host.example:8080/p/q.html?x=1#other");
  a.pathname = "/z";
  a.search = "k=v";
  a.port = "9000";
  assert.equal(a.href, "http://user:pw@host.example:9000/z?k=v#other");
  assert.equal(String(a), a.href);
  a.href = "assets/logo.png";
  assert.equal(a.getAttribute("href"), "assets/logo.png");
  assert.equal(a.href, new URL("assets/logo.png", document.baseURI).href, "a relative address is made absolute");
  assert.equal(a.pathname.endsWith("/assets/logo.png"), true);
  a.href = "http://";
  assert.equal(a.href, "http://", "an address that is none is read as written");
  assert.equal(a.hostname, "");
  a.download = "f.txt";
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  assert.equal(a.getAttribute("download"), "f.txt");
  assert.deepEqual([...a.relList], ["noopener", "noreferrer"]);
  assert.equal(a.relList.supports("noopener"), true);
  assert.equal(a.relList.supports("bogus"), false);
  a.relList.add("opener");
  assert.equal(a.rel, "noopener noreferrer opener");
  a.textContent = "link";
  assert.equal(a.text, "link");
  a.text = "again";
  assert.equal(a.textContent, "again");
  const area = make("area");
  area.href = "http://h.example/p";
  assert.equal(area.hostname, "h.example");
});

test("<select> and <option>: options, the selection, value, add, remove, length", () => {
  const select = make("select");
  assert.equal(select.type, "select-one");
  assert.equal(select.options.length, 0);
  assert.equal(select.selectedIndex, -1);
  assert.equal(select.value, "");
  for (const [text, value] of [["One", "1"], ["Two", "2"], ["Three", undefined]]) {
    const option = make("option");
    option.text = text;
    if (value !== undefined) option.value = value;
    select.appendChild(option);
  }
  assert.equal(select.options.length, 3);
  assert.equal(select.length, 3);
  assert.equal(select.options[1].text, "Two");
  assert.equal(select.options[2].value, "Three", "a value defaults to the text");
  assert.equal(select.selectedIndex, 0, "a select with one choice shows its first option");
  assert.equal(select.value, "1");
  assert.equal(select.options[0].selected, true);
  select.value = "2";
  assert.equal(select.selectedIndex, 1);
  assert.equal(select.options[0].selected, false);
  assert.equal(select.options[1].index, 1);
  select.selectedIndex = 2;
  assert.equal(select.value, "Three");
  select.options[0].selected = true;
  assert.equal(select.selectedIndex, 0, "choosing an option of a single select deselects the others");
  assert.equal(select.options[2].selected, false);
  select.value = "nothing here";
  assert.equal(select.selectedIndex, -1, "a value no option has selects none");
  select.selectedIndex = -1;
  assert.equal(select.value, "");
  assert.equal(select.selectedOptions.length, 0);
  select.selectedIndex = 1;
  assert.deepEqual([...select.selectedOptions].map((option) => option.text), ["Two"]);
  const extra = new Option("Four", "4", true, false);
  assert.equal(extra instanceof HTMLOptionElement, true);
  assert.equal(extra.defaultSelected, true);
  assert.equal(extra.getAttribute("selected"), "");
  select.add(extra);
  select.add(new Option("Zero", "0"), 0);
  assert.deepEqual([...select.options].map((option) => option.value), ["0", "1", "2", "Three", "4"]);
  select.remove(0);
  assert.equal(select.options.length, 4);
  select.options.remove(0);
  select.options.add(new Option("Five", "5"));
  assert.equal(select.options[select.options.length - 1].value, "5");
  select.length = 2;
  assert.equal(select.options.length, 2);
  select.length = 4;
  assert.equal(select.options.length, 4);
  assert.equal(select.item(3).value, "");
  assert.equal(select.options.namedItem("nope"), null);
  assert.throws(() => select.add(make("div")), TypeError);
  assert.throws(() => select.add(new Option("x"), make("option")), (e) => e.name === "NotFoundError");
  const holder = make("div");
  holder.appendChild(select);
  select.remove();
  assert.equal(select.parentNode, null, "remove() with no argument takes the select out of its parent");
});

test("a <select> with `selected` options, an <optgroup>, `multiple` and `disabled`", () => {
  const select = make("select");
  select.innerHTML = "<option value=a>A</option><optgroup label=g><option value=b selected>B</option><option value=c disabled>C</option></optgroup><option value=d selected>D</option>";
  assert.equal(select.options.length, 4, "the options of an optgroup are the select's");
  assert.equal(select.value, "d", "of two the markup selected, a single select takes the last");
  select.multiple = true;
  assert.equal(select.type, "select-multiple");
  assert.deepEqual([...select.selectedOptions].map((option) => option.value), ["b", "d"]);
  select.options[0].selected = true;
  assert.equal(select.selectedOptions.length, 3);
  select.options[1].selected = false;
  assert.deepEqual([...select.selectedOptions].map((option) => option.value), ["a", "d"]);
  assert.equal(select.options[1].defaultSelected, true, "the attribute is the default; selectedness is separate");
  const disabledFirst = make("select");
  disabledFirst.innerHTML = "<option disabled value=x>X</option><option value=y>Y</option>";
  assert.equal(disabledFirst.value, "y", "a select with no choice shows its first option that is not disabled");
  assert.equal(select.options[2].disabled, true);
  const group = select.querySelector("optgroup");
  group.disabled = true;
  assert.equal(group.hasAttribute("disabled"), true);
  assert.equal(group.label, "g");
});

test("<label>, form owners and the elements of a form", () => {
  const form = make("form");
  form.innerHTML = "<label id=l for=f>L</label><input id=f name=n><button id=b>B</button><select id=s name=s></select><fieldset id=fs><output id=o name=o></output></fieldset><label id=l2><input id=g></label>";
  document.body.appendChild(form);
  const id = (name) => form.querySelector("#" + name);
  assert.equal(id("l").control, id("f"));
  assert.equal(id("l").form, form);
  assert.equal(id("l2").control, id("g"), "without `for`, the first labelable descendant");
  assert.equal(id("b").form, form);
  assert.equal(id("s").form, form);
  assert.equal(id("o").form, form);
  assert.equal(id("fs").form, form);
  assert.deepEqual([...id("f").labels], [id("l")]);
  assert.deepEqual([...id("g").labels], [id("l2")]);
  assert.deepEqual([...form.elements].map((element) => element.id), ["f", "b", "s", "fs", "o", "g"]);
  assert.equal(form.length, 6);
  assert.deepEqual([...id("fs").elements].map((element) => element.id), ["o"]);
  id("b").setAttribute("form", "nope");
  assert.equal(id("b").form, null, "a `form` attribute that names no form leaves it out");
  const other = make("form");
  other.id = "other";
  document.body.appendChild(other);
  id("s").setAttribute("form", "other");
  assert.equal(id("s").form, other);
  form.remove(); other.remove();
});

test("constraint validation: validity flags, checkValidity and its `invalid` event, setCustomValidity", () => {
  const form = make("form");
  document.body.appendChild(form);
  const input = make("input");
  input.required = true;
  form.appendChild(input);
  assert.equal(input.willValidate, true);
  assert.equal(input.validity.valueMissing, true);
  assert.equal(input.validity.valid, false);
  assert.equal(input.validationMessage, "Please fill out this field.");
  let invalid = 0;
  input.addEventListener("invalid", (event) => { invalid++; assert.equal(event.cancelable, true); assert.equal(event.bubbles, false); });
  assert.equal(input.checkValidity(), false);
  assert.equal(invalid, 1);
  assert.equal(input.reportValidity(), false);
  input.value = "x";
  assert.equal(input.validity.valid, true);
  assert.equal(input.checkValidity(), true);
  input.setCustomValidity("nope");
  assert.equal(input.validity.customError, true);
  assert.equal(input.validationMessage, "nope");
  assert.equal(input.checkValidity(), false);
  input.setCustomValidity("");
  assert.equal(input.validity.valid, true);
  input.type = "email";
  input.value = "not an address";
  assert.equal(input.validity.typeMismatch, true);
  input.value = "a@b.example";
  assert.equal(input.validity.typeMismatch, false);
  input.type = "text";
  input.pattern = "[0-9]+";
  input.value = "abc";
  assert.equal(input.validity.patternMismatch, true);
  input.value = "123";
  assert.equal(input.validity.patternMismatch, false);
  input.type = "number";
  input.min = "5";
  input.max = "10";
  input.value = "3";
  assert.equal(input.validity.rangeUnderflow, true);
  input.value = "11";
  assert.equal(input.validity.rangeOverflow, true);
  input.value = "7";
  assert.equal(input.validity.valid, true);
  input.disabled = true;
  input.value = "";
  input.required = true;
  assert.equal(input.willValidate, false, "a disabled control is not validated");
  assert.equal(input.checkValidity(), true);
  const area = make("textarea");
  area.required = true;
  assert.equal(area.validity.valueMissing, true);
  const select = make("select");
  select.required = true;
  select.innerHTML = "<option value=''>pick</option><option value=1>one</option>";
  assert.equal(select.validity.valueMissing, true);
  select.value = "1";
  assert.equal(select.validity.valueMissing, false);
  const box = make("input");
  box.type = "checkbox";
  box.required = true;
  assert.equal(box.validity.valueMissing, true);
  box.checked = true;
  assert.equal(box.validity.valueMissing, false);
  const fieldset = make("fieldset");
  fieldset.disabled = true;
  const inside = make("input");
  inside.required = true;
  fieldset.appendChild(inside);
  assert.equal(inside.willValidate, false, "a control in a disabled fieldset is not validated");
  assert.equal(fieldset.willValidate, false);
  assert.equal(make("button").willValidate, true);
  const reset = make("button");
  reset.type = "button";
  assert.equal(reset.willValidate, false);
  assert.throws(() => new ValidityState(), TypeError);
  assert.equal(tag(input.validity), "[object ValidityState]");
  form.remove();
});

test("<table>: rows, sections, cells, and building them", () => {
  const table = make("table");
  assert.equal(table.rows.length, 0);
  assert.equal(table.tBodies.length, 0);
  const first = table.insertRow();
  assert.equal(first.parentNode.tagName, "TBODY", "a table with no rows gets its row in a <tbody>");
  assert.equal(table.tBodies.length, 1);
  const second = table.insertRow(-1);
  const zero = table.insertRow(0);
  assert.deepEqual([...table.rows], [zero, first, second]);
  assert.equal(first.rowIndex, 1);
  assert.equal(first.sectionRowIndex, 1);
  const cell = first.insertCell();
  cell.textContent = "a";
  first.insertCell(0).textContent = "z";
  assert.equal(first.cells.length, 2);
  assert.equal(first.cells[0].textContent, "z");
  assert.equal(cell.cellIndex, 1);
  assert.equal(first.cells[0].tagName, "TD");
  first.deleteCell(0);
  assert.equal(first.cells.length, 1);
  assert.throws(() => first.insertCell(5), (e) => e.name === "IndexSizeError");
  assert.throws(() => table.insertRow(9), (e) => e.name === "IndexSizeError");
  table.deleteRow(0);
  assert.equal(table.rows.length, 2);
  table.deleteRow(-1);
  assert.equal(table.rows.length, 1);
  assert.throws(() => table.deleteRow(4), (e) => e.name === "IndexSizeError");
  const head = table.createTHead();
  assert.equal(table.tHead, head);
  assert.equal(table.createTHead(), head, "createTHead gives the one there is");
  assert.equal(table.firstChild, head);
  head.insertRow().insertCell().textContent = "h";
  const foot = table.createTFoot();
  foot.insertRow();
  assert.equal(table.tFoot, foot);
  assert.equal(table.lastChild, foot);
  const caption = table.createCaption();
  caption.textContent = "c";
  assert.equal(table.caption, caption);
  assert.equal(table.firstChild, caption);
  assert.equal(table.rows.length, 3, "rows: the head's, then the bodies', then the foot's");
  assert.equal(table.rows[0].parentNode, head);
  assert.equal(table.rows[2].parentNode, foot);
  const extra = table.createTBody();
  assert.equal(table.tBodies.length, 2);
  assert.equal(extra.previousSibling.tagName, "TBODY");
  extra.insertRow();
  assert.equal(table.rows[2].parentNode, extra);
  table.deleteTHead(); table.deleteTFoot(); table.deleteCaption();
  assert.equal(table.tHead, null);
  assert.equal(table.caption, null);
  table.tHead = make("thead");
  assert.equal(table.tHead.tagName, "THEAD");
  assert.throws(() => { table.tHead = make("tbody"); }, (e) => e.name === "HierarchyRequestError");
  assert.equal(extra.rows.length, 1);
  extra.deleteRow(0);
  assert.equal(extra.rows.length, 0);
  const cellTh = make("th");
  cellTh.scope = "col";
  assert.equal(cellTh.getAttribute("scope"), "col");
  const col = make("col");
  assert.equal(col.span, 1);
  col.span = 0;
  assert.equal(col.span, 1, "span is clamped to [1, 1000]: setting 0 is no error, and reads as 1");
});

test("<dialog>: open state, show, showModal, close with a return value and a `close` event", async () => {
  const dialog = make("dialog");
  assert.equal(dialog.open, false);
  assert.equal(dialog.returnValue, "");
  const events = [];
  dialog.addEventListener("close", () => events.push("close"));
  dialog.show();
  assert.equal(dialog.open, true);
  assert.equal(dialog.getAttribute("open"), "");
  assert.throws(() => dialog.showModal(), (e) => e.name === "InvalidStateError");
  dialog.close("done");
  assert.equal(dialog.open, false);
  assert.equal(dialog.returnValue, "done");
  assert.deepEqual(events, [], "the event is queued, not synchronous");
  await settle();
  assert.deepEqual(events, ["close"]);
  dialog.close();
  await settle();
  assert.deepEqual(events, ["close"], "closing a closed dialog does nothing");
  assert.throws(() => dialog.showModal(), (e) => e.name === "InvalidStateError", "a dialog outside the document cannot be modal");
  document.body.appendChild(dialog);
  dialog.showModal();
  assert.equal(dialog.open, true);
  assert.throws(() => dialog.show(), (e) => e.name === "InvalidStateError");
  dialog.close();
  dialog.remove();
});

test("<details>, <progress>, <meter>, <output>, <iframe>", () => {
  const details = make("details");
  details.open = true;
  assert.equal(details.hasAttribute("open"), true);
  const progress = make("progress");
  assert.equal(progress.value, 0);
  assert.equal(progress.max, 1);
  assert.equal(progress.position, -1);
  progress.max = 10;
  progress.value = 5;
  assert.equal(progress.position, 0.5);
  progress.value = 50;
  assert.equal(progress.value, 10, "a value above the maximum is read as the maximum");
  progress.max = -4;
  assert.equal(progress.max, 10);
  const meter = make("meter");
  meter.min = 10; meter.max = 20; meter.value = 99;
  assert.equal(meter.value, 20);
  assert.equal(meter.low, 10);
  assert.equal(meter.high, 20);
  assert.equal(meter.optimum, 15);
  meter.value = 3;
  assert.equal(meter.value, 10);
  const output = make("output");
  output.value = "42";
  assert.equal(output.textContent, "42");
  assert.equal(output.type, "output");
  assert.equal(output.htmlFor instanceof DOMTokenList, true);
  output.htmlFor.add("a", "b");
  assert.equal(output.getAttribute("for"), "a b");
  const iframe = make("iframe");
  iframe.src = "page.html";
  assert.equal(iframe.src.endsWith("/page.html"), true);
  assert.equal(iframe.contentWindow, null);
  assert.equal(iframe.contentDocument, null);
  iframe.sandbox.add("allow-scripts");
  assert.equal(iframe.getAttribute("sandbox"), "allow-scripts");
  assert.equal(iframe.sandbox.supports("allow-forms"), true);
  const optionLabel = new Option("Label text", "v");
  assert.equal(optionLabel.label, "Label text");
  optionLabel.label = "Other";
  assert.equal(optionLabel.getAttribute("label"), "Other");
  assert.equal(tag(document.createElement("title")), "[object HTMLTitleElement]");
});

test("DOMTokenList over any attribute: tokens, validation, toggle, replace, supports, value, no attribute made for nothing", () => {
  const div = make("div");
  assert.equal(div.classList instanceof DOMTokenList, true);
  div.classList.add();
  assert.equal(div.hasAttribute("class"), false, "adding nothing makes no attribute");
  div.classList.remove("x");
  assert.equal(div.hasAttribute("class"), false);
  div.classList.add("a", "b", "a");
  assert.equal(div.className, "a b");
  assert.equal(div.classList.length, 2);
  assert.equal(div.classList.item(1), "b");
  assert.equal(div.classList.item(5), null);
  assert.equal(div.classList.contains("a"), true);
  assert.equal(div.classList.toggle("c"), true);
  assert.equal(div.classList.toggle("c"), false);
  assert.equal(div.classList.toggle("c", false), false);
  assert.equal(div.classList.toggle("c", true), true);
  assert.equal(div.classList.toggle("c", true), true);
  assert.equal(div.className, "a b c");
  assert.equal(div.classList.replace("b", "z"), true);
  assert.equal(div.className, "a z c");
  assert.equal(div.classList.replace("nope", "q"), false);
  div.className = "a b a c";
  assert.equal(div.classList.replace("b", "c"), true);
  assert.equal(div.className, "a c", "a replaced token that is already there is not repeated");
  assert.throws(() => div.classList.add(""), (e) => e.name === "SyntaxError");
  assert.throws(() => div.classList.add("a b"), (e) => e.name === "InvalidCharacterError");
  assert.throws(() => div.classList.contains.call(null), TypeError);
  assert.throws(() => div.classList.supports("x"), TypeError, "class has no supported tokens");
  assert.equal(String(div.classList), "a c");
  assert.equal(div.classList.value, "a c");
  div.classList.value = "  p   q ";
  assert.deepEqual([...div.classList], ["p", "q"]);
  assert.deepEqual([...div.classList.keys()], [0, 1]);
  assert.deepEqual([...div.classList.entries()], [[0, "p"], [1, "q"]]);
  const seen = [];
  div.classList.forEach((token, index) => seen.push(token + index));
  assert.deepEqual(seen, ["p0", "q1"]);
  div.classList.remove("p", "q");
  assert.equal(div.className, "");
  const a = make("a");
  assert.equal(a.relList, a.relList, "always the same list");
  a.relList.add("x");
  assert.equal(a.getAttribute("rel"), "x");
});

for (const [name, fn] of tests) {
  try { await fn(); console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n  " + ((e && e.stack) || e)); }
}
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log("html-elements: ok");
