// <input>, <textarea> and <form> (HTML 4.10), with the platform's keyboard as the way text is typed into them. The
// adapter draws no element, so a page's text field is not on the screen; but a game that puts a field over its canvas
// and focuses it -- GDevelop's text input object, a name entry, a chat box -- is a game asking for text, and the platform
// has a keyboard for that: showKeyboard, with its own field above the keys. While a text control has focus the keyboard
// is shown for it with the control's value, maxlength, `enterkeyhint` and `inputmode`; what is typed becomes the
// control's value, with an `input` event; the keyboard's confirm key commits it (`change`) and submits the control's form
// as Enter does (implicit submission); the keyboard closing takes focus from the control. Focus moving to anything else
// closes the keyboard (focus.js). GDevelop's text input object tests `instanceof HTMLTextAreaElement`, and with neither
// class defined every scene that had one threw before its first frame.
//
// What is not here: a tap on a field does not reach it, because nothing lays the field out to be hit (a tap goes to
// the canvas under it, index.js). A page focuses its field with focus(), or from its own handler on the canvas. There
// is no constraint validation (`checkValidity` and its UI), and no navigation when a form is submitted: a mini-game has
// no page to go to, and a page that submits handles `submit` itself.
import { attributeValue, removeAttributeValue, setAttributeValue } from "./own-attributes.js";
import HTMLElement from "./element.js";
import { reflects } from "./interface-registry.js";
import DOMException from "./dom-exception.js";
import { Event, InputEvent, MouseEvent, SubmitEvent } from "./events.js";
import { fire, focusable, moveFocus } from "./focus.js";

const MAX_LONG = 2147483647;
const INPUT_TYPES = new Set(["hidden", "text", "search", "tel", "url", "email", "password", "date", "month", "week", "time",
  "datetime-local", "number", "range", "color", "checkbox", "radio", "file", "submit", "image", "reset", "button"]);
// The types whose value is text the keyboard edits, and those of them that have a text selection.
const TYPED = new Set(["text", "search", "tel", "url", "email", "password", "number"]);
const SELECTABLE = new Set(["text", "search", "tel", "url", "password"]);
// The fields that block implicit submission (HTML 4.10.21.2): with more than one in a form and no submit button, Enter
// in one of them submits nothing.
const BLOCKS_IMPLICIT_SUBMISSION = new Set(["text", "search", "tel", "url", "email", "password", "date", "month", "week",
  "time", "datetime-local", "number"]);
// The value modes other than "value" (HTML 4.10.5.4).
const VALUE_MODE = { hidden: "default", submit: "default", image: "default", reset: "default", button: "default",
  checkbox: "default/on", radio: "default/on", file: "filename" };
const CONFIRM_TYPES = new Set(["done", "next", "search", "go", "send"]);

const nullToEmpty = (value) => (value === null ? "" : String(value));
const unsignedLong = (value) => Number(value) >>> 0;
const ASCII_WHITESPACE_AT_ENDS = /^[\t\n\f\r ]+|[\t\n\f\r ]+$/g;
const FLOATING_POINT_NUMBER = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/;

// The value sanitization algorithm of each type that has one.
function sanitize(type, value) {
  switch (type) {
    case "text": case "search": case "tel": case "password": return value.replace(/[\r\n]/g, "");
    case "url": case "email": return value.replace(/[\r\n]/g, "").replace(ASCII_WHITESPACE_AT_ENDS, "");
    case "number": return FLOATING_POINT_NUMBER.test(value) && Number.isFinite(Number(value)) ? value : "";
    default: return value;
  }
}

// The rules for parsing non-negative integers: null when the text is not one (or is above a long).
function nonNegativeInteger(text) {
  const match = /^[\t\n\f\r ]*\+?(\d+)/.exec(text === null ? "" : text);
  if (!match) return null;
  const n = Number(match[1]);
  return n <= MAX_LONG ? n : null;
}

// WebIDL `long`.
const long = (value) => Number(value) | 0;

function descendants(root) {
  const out = [];
  const stack = [...(root.childNodes || [])].reverse();
  while (stack.length) {
    const node = stack.pop();
    out.push(node);
    if (node && node.childNodes) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
  return out;
}

// ---- the platform keyboard -------------------------------------------------------------------------------------------
// One keyboard, shown for at most one control. A control losing focus gives it up after the focus change is made: when
// focus went straight to another text control, that control has shown it again for itself and it stays up; otherwise it
// is hidden. Hiding it between the two would leave its late `complete` to take focus from the control after.
let keyboardFor = null;
let listening = false;

function listen(migo) {
  if (listening) return;
  listening = true;
  const value = (res) => (res && res.value !== undefined && res.value !== null ? String(res.value) : "");
  if (typeof migo.onKeyboardInput === "function") migo.onKeyboardInput((res) => { if (keyboardFor) keyboardFor._typed(value(res)); });
  if (typeof migo.onKeyboardConfirm === "function") migo.onKeyboardConfirm((res) => { if (keyboardFor) keyboardFor._confirmed(value(res)); });
  if (typeof migo.onKeyboardComplete === "function") {
    migo.onKeyboardComplete((res) => {
      const control = keyboardFor;
      if (!control) return;
      keyboardFor = null;
      control._typed(value(res));
      control.blur();
    });
  }
}

function showKeyboard(control) {
  const migo = globalThis.migo;
  if (!migo || typeof migo.showKeyboard !== "function") return;
  listen(migo);
  keyboardFor = control;
  try {
    migo.showKeyboard({ ...control._keyboardOptions(), fail() {} });
  } catch {
    // A host without a keyboard: the control keeps focus, and a page can still set its value.
  }
}

function giveUpKeyboard(control) {
  if (keyboardFor !== control) return;
  queueMicrotask(() => {
    if (keyboardFor !== control) return;
    keyboardFor = null;
    const migo = globalThis.migo;
    if (migo && typeof migo.hideKeyboard === "function") {
      try { migo.hideKeyboard({ fail() {} }); } catch {}
    }
  });
}

function keyboardShows(control, value) {
  if (keyboardFor !== control) return;
  const migo = globalThis.migo;
  if (migo && typeof migo.updateKeyboard === "function") {
    try { migo.updateKeyboard({ value, fail() {} }); } catch {}
  }
}

// What the edit from `before` to `after` was, as an `input` event tells it.
function inputEventFor(before, after) {
  if (after.startsWith(before)) return { inputType: "insertText", data: after.slice(before.length) };
  if (before.startsWith(after)) return { inputType: "deleteContentBackward", data: null };
  return { inputType: "insertReplacementText", data: null };
}

// ---- what <input> and <textarea> share ----------------------------------------------------------------------------------
class TextControl extends HTMLElement {
  #dirtyValue = null;   // the value a script or the keyboard gave it; null while it is still its default value
  #committed = "";      // the value when it was focused or last committed (`change`)
  #selectionStart = 0;
  #selectionEnd = 0;
  #selectionDirection = "none";

  get disabled() { return attributeValue(this, "disabled") !== null; }
  set disabled(value) { this.toggleAttribute("disabled", !!value); }
  get readOnly() { return attributeValue(this, "readonly") !== null; }
  set readOnly(value) { this.toggleAttribute("readonly", !!value); }
  get required() { return attributeValue(this, "required") !== null; }
  set required(value) { this.toggleAttribute("required", !!value); }
  get autofocus() { return attributeValue(this, "autofocus") !== null; }
  set autofocus(value) { this.toggleAttribute("autofocus", !!value); }
  get name() { return attributeValue(this, "name") ?? ""; }
  set name(value) { setAttributeValue(this, "name", value); }
  get placeholder() { return attributeValue(this, "placeholder") ?? ""; }
  set placeholder(value) { setAttributeValue(this, "placeholder", value); }
  get autocomplete() { return attributeValue(this, "autocomplete") ?? ""; }
  set autocomplete(value) { setAttributeValue(this, "autocomplete", value); }
  get inputMode() { return attributeValue(this, "inputmode") ?? ""; }
  set inputMode(value) { setAttributeValue(this, "inputmode", value); }
  get enterKeyHint() { return attributeValue(this, "enterkeyhint") ?? ""; }
  set enterKeyHint(value) { setAttributeValue(this, "enterkeyhint", value); }
  get maxLength() { return nonNegativeInteger(attributeValue(this, "maxlength")) ?? -1; }
  set maxLength(value) { this.#setLimit("maxLength", "maxlength", value); }
  get minLength() { return nonNegativeInteger(attributeValue(this, "minlength")) ?? -1; }
  set minLength(value) { this.#setLimit("minLength", "minlength", value); }

  get form() { return ownerForm(this); }

  get value() { return this.#dirtyValue ?? this._defaultText(); }
  set value(value) { this._setDirtyValue(nullToEmpty(value)); }

  // The value a script or the keyboard gave it, as its kind stores one; the selection moves to its end when it changed.
  // A script's value goes to the keyboard showing for the control; the keyboard's own text does not go back to it.
  _setDirtyValue(text, typed = false) {
    const before = this.value;
    this.#dirtyValue = this._stored(text);
    const after = this.value;
    if (after !== before) {
      this.#selectionStart = this.#selectionEnd = after.length;
      this.#selectionDirection = "none";
      if (!typed) keyboardShows(this, after);
    }
    // What a script sets is nothing the user changed: it makes no `change` when the focus goes (Chromium).
    if (!typed) this.#committed = after;
  }
  _defaultText() { return ""; }
  _stored(text) { return text; }

  // Its cloning steps (HTML 4.10.5.5, 4.10.11): the copy has the value, and whether a script or the keyboard gave it.
  _cloningSteps(copy, children) {
    super._cloningSteps(copy, children);
    copy.#dirtyValue = this.#dirtyValue;
  }

  get selectionStart() { return this._selectable() ? Math.min(this.#selectionStart, this.value.length) : null; }
  set selectionStart(value) {
    this.#requireSelectable("selectionStart");
    const start = unsignedLong(value);
    this.setSelectionRange(start, Math.max(start, this.#selectionEnd), this.#selectionDirection);
  }
  get selectionEnd() { return this._selectable() ? Math.min(this.#selectionEnd, this.value.length) : null; }
  set selectionEnd(value) {
    this.#requireSelectable("selectionEnd");
    this.setSelectionRange(this.#selectionStart, unsignedLong(value), this.#selectionDirection);
  }
  get selectionDirection() { return this._selectable() ? this.#selectionDirection : null; }
  set selectionDirection(value) {
    this.#requireSelectable("selectionDirection");
    this.setSelectionRange(this.#selectionStart, this.#selectionEnd, value);
  }
  setSelectionRange(start, end, direction = "none") {
    this.#requireSelectable("setSelectionRange");
    const length = this.value.length;
    const to = Math.min(unsignedLong(end), length);
    this.#selectionStart = Math.min(unsignedLong(start), to);
    this.#selectionEnd = to;
    this.#selectionDirection = direction === "forward" || direction === "backward" ? direction : "none";
  }
  select() {
    if (!this._selectable()) return;
    this.setSelectionRange(0, this.value.length);
  }
  _selectable() { return true; }
  #requireSelectable(member) {
    if (!this._selectable()) {
      throw new DOMException(`Failed to set the '${member}' property on '${this.constructor.name}': The input element's type ('${this.type}') does not support selection.`, "InvalidStateError");
    }
  }

  #setLimit(member, attribute, value) {
    const n = long(value);
    if (n < 0) {
      throw new DOMException(`Failed to set the '${member}' property on '${this.constructor.name}': The value provided (${n}) is not positive or 0.`, "IndexSizeError");
    }
    setAttributeValue(this, attribute, String(n));
  }

  focus() {
    // Only a control in the document, rendered and enabled (focus.js): GDevelop hides a field that is off the screen with
    // display: none.
    if (!focusable(this)) return;
    moveFocus(this);
  }

  // focus.js, around the focus change.
  _focusGained() {
    this.#committed = this.value;
    if (this._edited()) showKeyboard(this);
  }
  _focusLost() {
    this._commit();
    giveUpKeyboard(this);
  }
  _edited() { return !this.readOnly; }

  // `change`, when the value is not what it was at the last commit.
  _commit() {
    const value = this.value;
    if (value === this.#committed) return;
    this.#committed = value;
    fire(this, new Event("change", { bubbles: true }));
  }

  // The keyboard's text became `text`.
  _typed(text) {
    const before = this.value;
    this._setDirtyValue(text, true);
    const after = this.value;
    if (after !== before) fire(this, new InputEvent("input", { bubbles: true, ...inputEventFor(before, after) }));
  }
  _confirmed(text) { this._typed(text); }

  _keyboardOptions() {
    const max = this.maxLength;
    const hint = this.enterKeyHint.toLowerCase();
    const mode = this.inputMode.toLowerCase();
    return {
      defaultValue: this.value,
      maxLength: max >= 0 ? max : MAX_LONG,
      multiple: false,
      confirmHold: true,   // Enter keeps the field focused, as it does in a browser; the keyboard closing is what blurs it
      confirmType: CONFIRM_TYPES.has(hint) ? hint : "done",
      keyboardType: mode === "numeric" || mode === "decimal" ? "number" : "text",
    };
  }

  // The form's reset: back to the default value.
  _reset() { this.#dirtyValue = null; }
}

const CONTROL_ATTRIBUTES = ["disabled", "readonly", "required", "autofocus", "name", "placeholder", "autocomplete",
  "inputmode", "enterkeyhint", "maxlength", "minlength"];

export class HTMLInputElement extends TextControl {
  static { reflects(this, [...CONTROL_ATTRIBUTES, "type", "value", "checked", "min", "max", "step",
    "pattern", "size", "multiple", "accept", "alt", "src"]); }
  #checked = null;

  constructor() { super("input"); }

  get type() {
    const type = (attributeValue(this, "type") || "").toLowerCase();
    return INPUT_TYPES.has(type) ? type : "text";
  }
  set type(value) { setAttributeValue(this, "type", value); }

  get defaultValue() { return attributeValue(this, "value") ?? ""; }
  set defaultValue(value) { setAttributeValue(this, "value", value); }

  get value() {
    switch (VALUE_MODE[this.type]) {
      case "default": return this.defaultValue;
      case "default/on": return attributeValue(this, "value") ?? "on";
      case "filename": return "";
      default: return sanitize(this.type, super.value);
    }
  }
  set value(value) {
    switch (VALUE_MODE[this.type]) {
      case "default": case "default/on": setAttributeValue(this, "value", value); return;
      case "filename":
        if (nullToEmpty(value) !== "") {
          throw new DOMException("Failed to set the 'value' property on 'HTMLInputElement': This input element accepts a filename, which may only be programmatically set to the empty string.", "InvalidStateError");
        }
        return;
      default: super.value = value;
    }
  }
  _defaultText() { return this.defaultValue; }
  _stored(text) { return sanitize(this.type, text); }

  get defaultChecked() { return attributeValue(this, "checked") !== null; }
  set defaultChecked(value) { this.toggleAttribute("checked", !!value); }
  get checked() { return this.#checked ?? this.defaultChecked; }
  set checked(value) { this.#checked = !!value; }

  // Its cloning steps (HTML 4.10.5.5): the value (TextControl's) and the checkedness, with whether each was given.
  _cloningSteps(copy, children) {
    super._cloningSteps(copy, children);
    copy.#checked = this.#checked;
  }

  get min() { return attributeValue(this, "min") ?? ""; }
  set min(value) { setAttributeValue(this, "min", value); }
  get max() { return attributeValue(this, "max") ?? ""; }
  set max(value) { setAttributeValue(this, "max", value); }
  get step() { return attributeValue(this, "step") ?? ""; }
  set step(value) { setAttributeValue(this, "step", value); }
  get pattern() { return attributeValue(this, "pattern") ?? ""; }
  set pattern(value) { setAttributeValue(this, "pattern", value); }
  get multiple() { return attributeValue(this, "multiple") !== null; }
  set multiple(value) { this.toggleAttribute("multiple", !!value); }

  _selectable() { return SELECTABLE.has(this.type); }
  _edited() { return TYPED.has(this.type) && !this.readOnly; }

  _keyboardOptions() {
    const options = super._keyboardOptions();
    if (this.type === "number") options.keyboardType = "number";
    if (this.type === "search" && !CONFIRM_TYPES.has(this.enterKeyHint.toLowerCase())) options.confirmType = "search";
    return options;
  }

  // Enter: the value committed, then the form submitted as Enter submits it.
  _confirmed(text) {
    this._typed(text);
    this._commit();
    const form = this.form;
    if (form) implicitlySubmit(form);
  }

  _reset() {
    super._reset();
    this.#checked = null;
  }
}

export class HTMLTextAreaElement extends TextControl {
  static { reflects(this, [...CONTROL_ATTRIBUTES, "type", "rows", "cols", "wrap"]); }

  constructor() { super("textarea"); }

  get type() { return "textarea"; }

  // Its default value is its text: the text nodes it holds.
  get defaultValue() { return this.textContent; }
  set defaultValue(value) { this.textContent = value; }
  get textContent() {
    let text = "";
    for (const child of this.childNodes) if (child && child.nodeType === 3) text += String(child.textContent ?? "");
    return text;
  }
  set textContent(value) {
    for (const child of this.childNodes.slice()) this.removeChild(child);
    const text = nullToEmpty(value);
    if (text !== "") this.appendChild(globalThis.document.createTextNode(text));
  }
  get textLength() { return this.value.length; }

  // The API value: line breaks as LF.
  get value() { return super.value.replace(/\r\n?/g, "\n"); }
  set value(value) { super.value = value; }
  _defaultText() { return this.defaultValue; }

  get rows() { return nonNegativeInteger(attributeValue(this, "rows")) || 2; }
  set rows(value) { this.#setPositive("rows", value); }
  get cols() { return nonNegativeInteger(attributeValue(this, "cols")) || 20; }
  set cols(value) { this.#setPositive("cols", value); }
  get wrap() { return attributeValue(this, "wrap") ?? ""; }
  set wrap(value) { setAttributeValue(this, "wrap", value); }

  #setPositive(name, value) {
    const n = unsignedLong(value);
    if (n === 0) {
      throw new DOMException(`Failed to set the '${name}' property on 'HTMLTextAreaElement': The value provided is 0, which is an invalid size.`, "IndexSizeError");
    }
    setAttributeValue(this, name, String(n <= MAX_LONG ? n : name === "rows" ? 2 : 20));
  }

  _keyboardOptions() {
    return { ...super._keyboardOptions(), multiple: true };
  }
}

// ---- <form> -------------------------------------------------------------------------------------------------------------
const isSubmitButton = (node) => !!node && node.nodeType === 1 && (
  (node.tagName === "BUTTON" && !["button", "reset"].includes(String(attributeValue(node, "type") || "submit").toLowerCase()))
  || (node instanceof HTMLInputElement && (node.type === "submit" || node.type === "image")));

function submit(form, submitter) {
  fire(form, new SubmitEvent("submit", { bubbles: true, cancelable: true, submitter }));
}

// Implicit submission: the form's default button clicked when it has one, else the form submitted unless more than one
// of its fields would take the Enter.
function implicitlySubmit(form) {
  const nodes = descendants(form);
  const button = nodes.find(isSubmitButton);
  if (button) {
    if (attributeValue(button, "disabled") !== null) return;
    if (fire(button, new MouseEvent("click", { bubbles: true, cancelable: true }))) submit(form, button);
    return;
  }
  const fields = nodes.filter((node) => node instanceof HTMLInputElement && BLOCKS_IMPLICIT_SUBMISSION.has(node.type));
  if (fields.length > 1) return;
  submit(form, null);
}

/// The form owner of `control` (HTML 4.10.18.3): the form its `form` attribute names -- which counts only once the control
/// is in the document, and then names a form or nothing -- else the nearest form it is in.
export function ownerForm(control) {
  const id = attributeValue(control, "form");
  if (id !== null && control.isConnected) {
    const found = globalThis.document.getElementById(id);
    return found instanceof HTMLFormElement ? found : null;
  }
  for (let node = control.parentNode; node; node = node.parentNode) if (node instanceof HTMLFormElement) return node;
  return null;
}

export class HTMLFormElement extends HTMLElement {
  static { reflects(this, ["name", "action", "method", "target", "enctype", "novalidate", "autocomplete"]); }

  constructor() { super("form"); }

  get name() { return attributeValue(this, "name") ?? ""; }
  set name(value) { setAttributeValue(this, "name", value); }
  get action() { return attributeValue(this, "action") ?? ""; }
  set action(value) { setAttributeValue(this, "action", value); }
  get target() { return attributeValue(this, "target") ?? ""; }
  set target(value) { setAttributeValue(this, "target", value); }
  get method() {
    const method = String(attributeValue(this, "method") || "").toLowerCase();
    return method === "post" || method === "dialog" ? method : "get";
  }
  set method(value) { setAttributeValue(this, "method", value); }
  get noValidate() { return attributeValue(this, "novalidate") !== null; }
  set noValidate(value) {
    if (value) setAttributeValue(this, "novalidate", "");
    else removeAttributeValue(this, "novalidate");
  }

  // Its controls, in tree order.
  get elements() { return descendants(this).filter((node) => node instanceof TextControl || isSubmitButton(node)); }
  get length() { return this.elements.length; }

  // As a submit button would: `submit` (no validation here), with the button as its submitter.
  requestSubmit(submitter = null) {
    if (submitter !== null) {
      if (!isSubmitButton(submitter)) throw new TypeError("Failed to execute 'requestSubmit' on 'HTMLFormElement': The specified element is not a submit button.");
      if (ownerForm(submitter) !== this) {
        throw new DOMException("Failed to execute 'requestSubmit' on 'HTMLFormElement': The specified element is not owned by this form element.", "NotFoundError");
      }
    }
    submit(this, submitter);
  }

  // submit() fires no event; it would navigate, and there is nowhere to go.
  submit() {}

  reset() {
    if (!fire(this, new Event("reset", { bubbles: true, cancelable: true }))) return;
    for (const node of descendants(this)) if (node instanceof TextControl) node._reset();
  }
}
