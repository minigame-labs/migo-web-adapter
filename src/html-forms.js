// The form controls beside <input> and <textarea> (text-control.js): <button>, <select> with its <option>s and <optgroup>s,
// <label>, <fieldset>, <output>, and the constraint validation they and the others share (HTML 4.10.15): `willValidate`,
// `validity`, `checkValidity()`, `reportValidity()`, `setCustomValidity()`. A page that builds a settings menu from a
// <select>, a form from <label>s, or tests `input.validity.valid` found none of it: `select.options` was undefined, a
// <button> had no `form`, and a field had no validity to read.
//
// Nothing here is drawn, so the validity message a browser shows beside an invalid control is never shown: `reportValidity()`
// says what `checkValidity()` does, and both fire `invalid` at a control that is not.

import { attributeValue, setAttributeValue } from "./own-attributes.js";
import HTMLElement from "./element.js";
import DOMException from "./dom-exception.js";
import { Event } from "./events.js";
import { htmlCollection, HTMLCollection } from "./html-collection.js";
import { NodeList, nodeList } from "./node-list.js";
import { HTMLFormElement, HTMLInputElement, HTMLTextAreaElement, ownerForm } from "./text-control.js";
import { defineElement, interfaces, reflect, elementsUnder, textWithoutScripts, stripAndCollapse } from "./html-elements.js";

const tagIs = (node, ...tags) => !!node && node.nodeType === 1 && tags.includes(node.tagName);

// ---------------------------------------------------------------------------------------------------------------------
// The labels that name a control (its form owner is text-control.js's ownerForm).


const LABELABLE = new Set(["BUTTON", "METER", "OUTPUT", "PROGRESS", "SELECT", "TEXTAREA"]);
const labelable = (node) => tagIs(node, ...LABELABLE) || (tagIs(node, "INPUT") && node.type !== "hidden");

function labelsOf(control) {
  return nodeList(() => [...globalThis.document.getElementsByTagName("label")].filter((label) => label.control === control));
}

// ---------------------------------------------------------------------------------------------------------------------
// Constraint validation.

const FLAGS = ["badInput", "customError", "patternMismatch", "rangeOverflow", "rangeUnderflow", "stepMismatch", "tooLong",
  "tooShort", "typeMismatch", "valueMissing"];
const EMAIL = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
const owners = new WeakMap();

/// The state of a control's constraints (HTML 4.10.15.2).
export class ValidityState {
  constructor() { throw new TypeError("Illegal constructor"); }
  get valid() { return !FLAGS.some((flag) => this[flag]); }
}
for (const flag of FLAGS) {
  Object.defineProperty(ValidityState.prototype, flag, {
    get() {
      const control = owners.get(this);
      if (control === undefined) throw new TypeError("Illegal invocation");
      return compute(control)[flag];
    },
    enumerable: true,
    configurable: true,
  });
}

const customMessage = (control) => (control._customValidity === undefined ? "" : control._customValidity);

/// Whether the control is one that is validated (HTML 4.10.15.2: not disabled, not barred from it by its kind).
export function willValidate(control) {
  if (attributeValue(control, "disabled") !== null || attributeValue(control, "readonly") !== null && !tagIs(control, "SELECT", "BUTTON")) return false;
  if (tagIs(control, "OUTPUT", "FIELDSET", "OBJECT")) return false;
  if (tagIs(control, "BUTTON")) return control.type === "submit";
  if (tagIs(control, "INPUT") && ["hidden", "reset", "button"].includes(control.type)) return false;
  for (let node = control.parentNode; node; node = node.parentNode) {
    if (tagIs(node, "FIELDSET") && attributeValue(node, "disabled") !== null) {
      // A control in the fieldset's first <legend> is not disabled by it.
      const legend = node.childNodes.find((child) => tagIs(child, "LEGEND"));
      let inLegend = false;
      for (let at = control; at && at !== node; at = at.parentNode) if (at === legend) inLegend = true;
      if (!inLegend) return false;
    }
  }
  return true;
}

function compute(control) {
  const flags = Object.fromEntries(FLAGS.map((flag) => [flag, false]));
  flags.customError = customMessage(control) !== "";
  if (!willValidate(control)) return flags;
  const tag = control.tagName;
  if (tag === "SELECT") {
    flags.valueMissing = attributeValue(control, "required") !== null && !control.multiple
      && (control.selectedIndex === -1 || (control.selectedIndex === 0 && control.value === "" && control.options.length > 0 && control.size <= 1));
    return flags;
  }
  if (tag !== "INPUT" && tag !== "TEXTAREA") return flags;
  const type = tag === "INPUT" ? control.type : "textarea";
  const value = control.value;
  const required = attributeValue(control, "required") !== null;
  if (type === "checkbox") flags.valueMissing = required && !control.checked;
  else if (type === "radio") {
    const name = attributeValue(control, "name");
    const group = name ? [...globalThis.document.getElementsByTagName("input")].filter((other) => other.type === "radio" && attributeValue(other, "name") === name && ownerForm(other) === ownerForm(control)) : [control];
    flags.valueMissing = required && !group.some((other) => other.checked);
  } else if (type === "file") flags.valueMissing = required && !(control.files && control.files.length);
  else if (!["range", "color", "hidden", "submit", "reset", "button", "image"].includes(type)) flags.valueMissing = required && value === "";
  if (value === "") return flags;
  if (type === "email") flags.typeMismatch = !(control.multiple ? value.split(",").every((part) => EMAIL.test(part.trim())) : EMAIL.test(value));
  if (type === "url") { try { new URL(value); } catch { flags.typeMismatch = true; } }
  const pattern = attributeValue(control, "pattern");
  if (pattern !== null && ["text", "search", "tel", "url", "email", "password", "textarea"].includes(type) && type !== "textarea") {
    try { flags.patternMismatch = !new RegExp(`^(?:${pattern})$`, "v").test(value); } catch { /* a pattern that is no expression is ignored */ }
  }
  if (type === "number" || type === "range") {
    const number = Number(value);
    const min = attributeValue(control, "min");
    const max = attributeValue(control, "max");
    if (min !== null && Number.isFinite(Number(min)) && number < Number(min)) flags.rangeUnderflow = true;
    if (max !== null && Number.isFinite(Number(max)) && number > Number(max)) flags.rangeOverflow = true;
  }
  return flags;
}

const validityOf = new WeakMap();

// A control's ValidityState: always the same object, whose flags are worked out when they are read.
function validityState(control) {
  let state = validityOf.get(control);
  if (state === undefined) {
    state = Object.create(ValidityState.prototype);
    owners.set(state, control);
    validityOf.set(control, state);
  }
  return state;
}

const validationMembers = {
  get willValidate() { return willValidate(this); },
  get validity() { return validityState(this); },
  get validationMessage() {
    if (!willValidate(this)) return "";
    const custom = customMessage(this);
    if (custom !== "") return custom;
    const flags = compute(this);
    if (flags.valueMissing) return "Please fill out this field.";
    if (flags.typeMismatch) return this.type === "email" ? "Please enter an email address." : "Please enter a URL.";
    if (flags.patternMismatch) return "Please match the requested format.";
    if (flags.rangeUnderflow) return `Value must be greater than or equal to ${attributeValue(this, "min")}.`;
    if (flags.rangeOverflow) return `Value must be less than or equal to ${attributeValue(this, "max")}.`;
    return "";
  },
  checkValidity() {
    if (!willValidate(this) || validityState(this).valid) return true;
    this.dispatchEvent(new Event("invalid", { cancelable: true }));
    return false;
  },
  reportValidity() { return validationMembers.checkValidity.call(this); },
  setCustomValidity(message) {
    Object.defineProperty(this, "_customValidity", { value: String(message), writable: true, configurable: true });
  },
};

// The members above, on an interface that has none of its own by those names.
function installValidation(Class) {
  for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(validationMembers))) {
    if (Object.prototype.hasOwnProperty.call(Class.prototype, name)) continue;
    Object.defineProperty(Class.prototype, name, { ...descriptor, enumerable: true, configurable: true });
  }
  if (!Object.prototype.hasOwnProperty.call(Class.prototype, "labels")) {
    Object.defineProperty(Class.prototype, "labels", { get() { return labelsOf(this); }, enumerable: true, configurable: true });
  }
}
installValidation(HTMLInputElement);
installValidation(HTMLTextAreaElement);

// ---------------------------------------------------------------------------------------------------------------------
// A form's controls.

// The listed elements (HTML 4.10.2): the ones a form's `elements` holds.
const LISTED = ["BUTTON", "FIELDSET", "INPUT", "OBJECT", "OUTPUT", "SELECT", "TEXTAREA"];

/// RadioNodeList (HTML 2.7.3): the controls of a form that share a name, which a radio group is -- its `value` is the value
/// of the radio button that is checked, and setting it checks the one with that value.
export class RadioNodeList extends NodeList {
  get value() {
    for (const node of this) if (tagIs(node, "INPUT") && node.type === "radio" && node.checked) return node.value;
    return "";
  }
  set value(value) {
    const wanted = String(value);
    for (const node of this) {
      if (tagIs(node, "INPUT") && node.type === "radio" && node.value === wanted) { node.checked = true; return; }
    }
  }
}

/// HTMLFormControlsCollection (HTML 2.7.3): a form's `elements`. A name that more than one control has -- a radio group's
/// -- is a RadioNodeList of them all.
export class HTMLFormControlsCollection extends HTMLCollection {
  _named(name) {
    if (name === "") return null;
    const matches = () => [...this].filter((element) => element.id === name || attributeValue(element, "name") === name);
    const found = matches();
    if (found.length === 0) return null;
    if (found.length === 1) return found[0];
    return nodeList(matches, RadioNodeList);
  }
}

// The top of the tree `node` is in.
const treeTop = (node) => {
  let top = node;
  while (top.parentNode && top.parentNode.nodeType === 1) top = top.parentNode;
  return top;
};

// `elements` (HTML 4.10.3): the listed elements in the form's tree whose form owner it is -- one outside it that names it
// with `form` among them -- in tree order, but no image button; live. It was the text fields and submit buttons under the
// form, so a <select>, a <fieldset> or a button of type "button" was missing from it.
Object.defineProperty(HTMLFormElement.prototype, "elements", {
  get() {
    if (!this._elements) {
      const form = this;
      const source = () => {
        const top = treeTop(form);
        return [top, ...elementsUnder(top)].filter((node) => tagIs(node, ...LISTED) && !(node.tagName === "INPUT" && node.type === "image") && ownerForm(node) === form);
      };
      Object.defineProperty(this, "_elements", { value: htmlCollection(source, HTMLFormControlsCollection), configurable: true });
    }
    return this._elements;
  },
  enumerable: true,
  configurable: true,
});

// ---------------------------------------------------------------------------------------------------------------------
// <button>

const formAssociated = {
  get form() { return ownerForm(this); },
};

export const HTMLButtonElement = defineElement({
  name: "HTMLButtonElement",
  tags: ["button"],
  attributes: {
    disabled: reflect.boolean("disabled"),
    formAction: reflect.string("formaction"),
    formEnctype: reflect.string("formenctype"),
    formMethod: reflect.string("formmethod"),
    formNoValidate: reflect.boolean("formnovalidate"),
    formTarget: reflect.string("formtarget"),
    name: reflect.string("name"),
    type: reflect.enumerated("type", ["submit", "reset", "button"], "submit"),
    value: reflect.string("value"),
    popoverTargetAction: reflect.enumerated("popovertargetaction", ["toggle", "show", "hide"], "toggle"),
    command: reflect.string("command"),
  },
  reflected: ["form"],
  members: Object.defineProperties({}, Object.getOwnPropertyDescriptors(formAssociated)),
});
installValidation(HTMLButtonElement);

// ---------------------------------------------------------------------------------------------------------------------
// <option>, <optgroup> and <select>

const tokenText = (option) => stripAndCollapse(textWithoutScripts(option));

/// The <option>s of a <select> (HTML 4.10.7): its option children, and those of its <optgroup> children.
export function optionsOf(select) {
  const options = [];
  for (const child of select.childNodes || []) {
    if (tagIs(child, "OPTION")) options.push(child);
    else if (tagIs(child, "OPTGROUP")) for (const inner of child.childNodes) if (tagIs(inner, "OPTION")) options.push(inner);
  }
  return options;
}

const selectOf = (option) => {
  const parent = option.parentNode;
  if (tagIs(parent, "SELECT")) return parent;
  if (tagIs(parent, "OPTGROUP") && tagIs(parent.parentNode, "SELECT")) return parent.parentNode;
  return null;
};

const optionDisabled = (option) => attributeValue(option, "disabled") !== null || (tagIs(option.parentNode, "OPTGROUP") && attributeValue(option.parentNode, "disabled") !== null);

// Which options a select has selected. An option's selectedness is what a script gave it (`_sel`) or, until one did, whether it
// has the `selected` attribute; a select with one choice that has none selected shows its first option that is not disabled.
function selectedOptions(select) {
  const options = optionsOf(select);
  const state = (option) => (option._sel !== undefined ? option._sel : attributeValue(option, "selected") !== null);
  if (attributeValue(select, "multiple") !== null) return options.filter(state);
  let chosen = null;
  // An option a script chose wins; of those the markup chose, the last.
  for (const option of options) if (option._sel === true) chosen = option;
  if (chosen === null) for (const option of options) if (option._sel === undefined && attributeValue(option, "selected") !== null) chosen = option;
  if (chosen === null && !select._cleared && (select.size <= 1)) chosen = options.find((option) => !optionDisabled(option)) || null;
  return chosen === null ? [] : [chosen];
}

function chooseOnly(select, chosen) {
  select._cleared = chosen === null;
  for (const option of optionsOf(select)) option._sel = option === chosen;
}

const selectedness = {
  get selected() {
    const select = selectOf(this);
    if (select === null) return this._sel !== undefined ? this._sel : attributeValue(this, "selected") !== null;
    return selectedOptions(select).includes(this);
  },
  set selected(value) {
    const select = selectOf(this);
    if (select === null || attributeValue(select, "multiple") !== null) {
      Object.defineProperty(this, "_sel", { value: !!value, writable: true, configurable: true });
      if (select) select._cleared = false;
      return;
    }
    if (value) chooseOnly(select, this);
    else {
      Object.defineProperty(this, "_sel", { value: false, writable: true, configurable: true });
      select._cleared = false;
    }
  },
};

export const HTMLOptionElement = defineElement({
  name: "HTMLOptionElement",
  tags: ["option"],
  attributes: {
    disabled: reflect.boolean("disabled"),
    defaultSelected: reflect.boolean("selected"),
    label: {
      attribute: "label",
      get() { const label = attributeValue(this, "label"); return label !== null && label !== "" ? label : tokenText(this); },
      set(value) { setAttributeValue(this, "label", value); },
    },
    value: {
      attribute: "value",
      get() { const value = attributeValue(this, "value"); return value !== null ? value : tokenText(this); },
      set(value) { setAttributeValue(this, "value", value); },
    },
  },
  members: Object.defineProperties({
    get text() { return tokenText(this); },
    set text(value) { this.textContent = value; },
    get index() { const select = selectOf(this); return select === null ? 0 : optionsOf(select).indexOf(this); },
    get form() { const select = selectOf(this); return select === null ? null : ownerForm(select); },
  }, Object.getOwnPropertyDescriptors(selectedness)),
});

// `new Option(text, value, defaultSelected, selected)` (HTML 4.10.10).
export function Option(text = "", value, defaultSelected = false, selected = false) {
  const option = new HTMLOptionElement("option");
  if (arguments.length >= 1 && text !== "") option.appendChild(globalThis.document.createTextNode(String(text)));
  if (value !== undefined) setAttributeValue(option, "value", String(value));
  if (defaultSelected) setAttributeValue(option, "selected", "");
  if (selected) Object.defineProperty(option, "_sel", { value: true, writable: true, configurable: true });
  return option;
}
Option.prototype = HTMLOptionElement.prototype;

defineElement({
  name: "HTMLOptGroupElement",
  tags: ["optgroup"],
  attributes: { disabled: reflect.boolean("disabled"), label: reflect.string("label") },
});

// HTMLOptionsCollection (HTML 2.7.4): the options of a <select>, which can also add and remove them and read the selection.
const selects = new WeakMap();
export class HTMLOptionsCollection extends HTMLCollection {
  get selectedIndex() { return selects.get(this).selectedIndex; }
  set selectedIndex(value) { selects.get(this).selectedIndex = value; }
  get length() { return optionsOf(selects.get(this)).length; }
  set length(value) { selects.get(this).length = value; }
  add(element, before = null) { selects.get(this).add(element, before); }
  remove(index) { selects.get(this).remove(index); }
}

const optionsCollection = (select) => {
  const collection = htmlCollection(() => optionsOf(select), HTMLOptionsCollection);
  selects.set(collection, select);
  return collection;
};

function insertOption(select, element, before) {
  if (!tagIs(element, "OPTION", "OPTGROUP")) throw new TypeError("Failed to execute 'add' on 'HTMLSelectElement': parameter 1 is not of type 'HTMLOptionElement or HTMLOptGroupElement'.");
  let reference = before;
  if (typeof before === "number") reference = optionsOf(select)[before] || null;
  if (reference === undefined) reference = null;
  if (reference !== null) {
    if (!select.contains(reference)) throw new DOMException("Failed to execute 'add' on 'HTMLSelectElement': The node before which the new node is to be inserted is not a child of this node.", "NotFoundError");
    if (reference === element || element.contains(select)) throw new DOMException("Failed to execute 'add' on 'HTMLSelectElement': The new child element contains the parent.", "HierarchyRequestError");
    reference.parentNode.insertBefore(element, reference);
  } else select.appendChild(element);
}

export const HTMLSelectElement = defineElement({
  name: "HTMLSelectElement",
  tags: ["select"],
  attributes: {
    autocomplete: reflect.string("autocomplete"),
    disabled: reflect.boolean("disabled"),
    multiple: reflect.boolean("multiple"),
    name: reflect.string("name"),
    required: reflect.boolean("required"),
    size: reflect.unsigned("size", 0),
  },
  reflected: ["form"],
  members: Object.defineProperties({
    get type() { return attributeValue(this, "multiple") !== null ? "select-multiple" : "select-one"; },
    get options() {
      if (!this._options) Object.defineProperty(this, "_options", { value: optionsCollection(this), configurable: true });
      return this._options;
    },
    get length() { return optionsOf(this).length; },
    set length(count) {
      const wanted = Number(count) >>> 0;
      const options = optionsOf(this);
      if (wanted > options.length) {
        if (wanted - options.length > 100000) return;
        for (let i = options.length; i < wanted; i++) this.appendChild(globalThis.document.createElement("option"));
      } else for (let i = options.length - 1; i >= wanted; i--) options[i].remove();
    },
    item(index) { return optionsOf(this)[index >>> 0] ?? null; },
    namedItem(name) { return optionsOf(this).find((option) => option.id === String(name) || attributeValue(option, "name") === String(name)) ?? null; },
    add(element, before = null) { insertOption(this, element, before); },
    remove(...args) {
      if (args.length === 0) return Object.getPrototypeOf(HTMLSelectElement.prototype).remove.call(this);
      const option = optionsOf(this)[Number(args[0]) | 0];
      if (option) option.remove();
      return undefined;
    },
    get selectedOptions() { return htmlCollection(() => selectedOptions(this)); },
    get selectedIndex() { const [first] = selectedOptions(this); return first === undefined ? -1 : optionsOf(this).indexOf(first); },
    set selectedIndex(index) {
      const options = optionsOf(this);
      const at = Number(index) | 0;
      if (attributeValue(this, "multiple") !== null) {
        options.forEach((option, position) => { option._sel = position === at; });
        this._cleared = at < 0 || at >= options.length;
      } else chooseOnly(this, options[at] ?? null);
    },
    get value() { const [first] = selectedOptions(this); return first === undefined ? "" : first.value; },
    set value(value) {
      const wanted = String(value);
      const match = optionsOf(this).find((option) => option.value === wanted) ?? null;
      if (attributeValue(this, "multiple") !== null) { for (const option of optionsOf(this)) option._sel = option === match; this._cleared = match === null; } else chooseOnly(this, match);
    },
    showPicker() {},
  }, Object.getOwnPropertyDescriptors(formAssociated)),
});
installValidation(HTMLSelectElement);

// ---------------------------------------------------------------------------------------------------------------------
// <label>, <fieldset>, <output>

defineElement({
  name: "HTMLLabelElement",
  tags: ["label"],
  attributes: { htmlFor: reflect.string("for") },
  members: {
    get form() { const control = this.control; return control === null ? null : ownerForm(control); },
    get control() {
      const target = attributeValue(this, "for");
      if (target !== null) {
        const found = globalThis.document.getElementById(target);
        return labelable(found) ? found : null;
      }
      for (const element of elementsUnder(this)) if (labelable(element)) return element;
      return null;
    },
  },
});

export const HTMLFieldSetElement = defineElement({
  name: "HTMLFieldSetElement",
  tags: ["fieldset"],
  attributes: { disabled: reflect.boolean("disabled"), name: reflect.string("name") },
  reflected: ["form"],
  members: Object.defineProperties({
    get type() { return "fieldset"; },
    get elements() {
      return htmlCollection(() => [...elementsUnder(this)].filter((node) => tagIs(node, "BUTTON", "FIELDSET", "OBJECT", "OUTPUT", "SELECT", "TEXTAREA") || (tagIs(node, "INPUT") && node.type !== "image")));
    },
  }, Object.getOwnPropertyDescriptors(formAssociated)),
});
installValidation(HTMLFieldSetElement);

export const HTMLOutputElement = defineElement({
  name: "HTMLOutputElement",
  tags: ["output"],
  attributes: { htmlFor: reflect.tokens("for"), name: reflect.string("name") },
  reflected: ["form"],
  members: Object.defineProperties({
    get type() { return "output"; },
    get defaultValue() { return this._defaultValue !== undefined ? this._defaultValue : this.textContent; },
    set defaultValue(value) {
      if (this._valueMode) Object.defineProperty(this, "_defaultValue", { value: String(value), writable: true, configurable: true });
      else this.textContent = value;
    },
    get value() { return this.textContent; },
    set value(value) {
      Object.defineProperty(this, "_valueMode", { value: true, writable: true, configurable: true });
      this.textContent = value;
    },
  }, Object.getOwnPropertyDescriptors(formAssociated)),
});
installValidation(HTMLOutputElement);

// <object> is form-associated too; its interface is made in html-elements.js.
installValidation(interfaces.get("HTMLObjectElement"));
