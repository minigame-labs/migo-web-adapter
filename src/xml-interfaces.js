// The DOM's interfaces, as they answer for a node of an XML document. Those nodes are classes of their own (dom-parser.js),
// as they have none of what an element of the page has -- layout, style, events -- but `instanceof` is how a page tells one:
// Pixi takes a bitmap font it was handed for XML when it is an `instanceof XMLDocument`, and threw for want of that name.
import { Document } from "./document.js";
import { DocumentFragment, Element, Node } from "./element.js";
import { CharacterData, Comment, Text } from "./character-data.js";
import { Attr } from "./attributes.js";
import { isXMLAttr, isXMLNode } from "./dom-parser.js";

const illegal = (name) => new TypeError(`Failed to construct '${name}': Illegal constructor`);

export class XMLDocument extends Document {
  constructor() { throw illegal("XMLDocument"); }
}
export class CDATASection extends Text {
  constructor() { throw illegal("CDATASection"); }
}
export class ProcessingInstruction extends CharacterData {
  constructor() { throw illegal("ProcessingInstruction"); }
}
export class DocumentType extends Node {
  constructor() { throw illegal("DocumentType"); }
}

// Each interface with the node types that are one: element 1, text 3, CDATA section 4, processing instruction 7,
// comment 8, document 9, document type 10, document fragment 11.
const KINDS = [
  [Node, [1, 3, 4, 7, 8, 9, 10, 11]], [Element, [1]], [CharacterData, [3, 4, 7, 8]], [Text, [3, 4]], [CDATASection, [4]],
  [ProcessingInstruction, [7]], [Comment, [8]], [Document, [9]], [XMLDocument, [9]], [DocumentType, [10]], [DocumentFragment, [11]],
];

// `is(value)` beside what `Interface` answered before; an interface that inherits from it answers without.
function answerAlso(Interface, is) {
  const before = Interface[Symbol.hasInstance];
  Object.defineProperty(Interface, Symbol.hasInstance, {
    value(value) { return before.call(this, value) || (this === Interface && is(value)); }, configurable: true,
  });
}

for (const [Interface, types] of KINDS) answerAlso(Interface, (value) => isXMLNode(value) && types.includes(value.nodeType));
answerAlso(Attr, isXMLAttr);
answerAlso(Node, isXMLAttr);
