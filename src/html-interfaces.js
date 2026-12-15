// The element interfaces HTML has beside the ones element.js and text-control.js define (html-elements.js, html-forms.js,
// html-tables.js), gathered: the module the document makes its elements from and the window takes its interface objects from.

import { interfaces, makeElement } from "./html-elements.js";
import { HTMLFormControlsCollection, HTMLOptionsCollection, Option, RadioNodeList, ValidityState } from "./html-forms.js";
import "./html-tables.js";
import { DOMTokenList } from "./class-list.js";

export { makeElement };

/// The interface objects to publish on the window: every element interface, `Option`, and the types their members answer.
export function htmlInterfaces() {
  return { ...Object.fromEntries(interfaces), Option, ValidityState, HTMLOptionsCollection, HTMLFormControlsCollection, RadioNodeList, DOMTokenList };
}
