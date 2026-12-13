// The names a script declares with a top-level `function` (src/script-declarations.js). Run with
// `node tests/script-declarations.test.mjs`.
//
// Contract: `topLevelFunctionNames(source)` lists, in order, each `function NAME` (also `function* NAME` and
// `async function NAME`) that starts a statement at the top level of the script. A function inside a function, block,
// object, class, string, template, comment or regular expression is not listed; neither is a function expression
// (`x = function f() {}`, `(function f() {})()`, `return function f() {}`) or a method named `function`.

import assert from "node:assert/strict";
import { topLevelFunctionNames } from "../src/script-declarations.js";

const names = (source) => topLevelFunctionNames(source);

// The plain cases.
assert.deepEqual(names("function a() {}"), ["a"]);
assert.deepEqual(names("function a() {}\nfunction b() {}\nvar c = 1; function d() {}"), ["a", "b", "d"]);
assert.deepEqual(names("function* gen() {}\nasync function load() {}\nasync function* both() {}"), ["gen", "load", "both"]);
assert.deepEqual(names("function   spaced   (  ) {}"), ["spaced"]);
assert.deepEqual(names("function $dollar() {} function _under() {} function a1() {}"), ["$dollar", "_under", "a1"]);
assert.deepEqual(names("function a() {} function a() {}"), ["a"], "a name once");
assert.deepEqual(names(""), []);
assert.deepEqual(names("var x = 1;"), []);
// A name `function` cannot be is not one: an anonymous expression has none.
assert.deepEqual(names("function () {}"), []);

// A statement begins after a `;`, a `}`, the start, or a line that ended on a value; not in the middle of an expression.
assert.deepEqual(names("var a = 1\nfunction f() {}"), ["f"], "automatic semicolon insertion");
assert.deepEqual(names("if (x) {}\nfunction g() {}"), ["g"]);
assert.deepEqual(names("var f = function named() {};"), [], "a function expression's name is its own");
assert.deepEqual(names("x = {}; var g = function inner() {}\nvar h = function other() {}"), []);
assert.deepEqual(names("(function iife() {})();"), []);
assert.deepEqual(names("!function bang() {}();"), []);
assert.deepEqual(names("var a = b ? function yes() {} : function no() {};"), []);
assert.deepEqual(names("var f = async function named() {};"), []);
assert.deepEqual(names("var o = { method: function inObject() {} };"), []);
assert.deepEqual(names("foo(function callback() {});"), []);
assert.deepEqual(names("var x = 1; x\n.function\nfunction real() {}"), ["real"], "a property named function");
assert.deepEqual(names("o.function foo"), [], "a property named function is not the keyword");

// Depth: nothing inside a function, block, object, array, class or parenthesis.
assert.deepEqual(names("function outer() { function inner() {} }"), ["outer"]);
assert.deepEqual(names("{ function inBlock() {} }"), []);
assert.deepEqual(names("if (a) { function inIf() {} }"), []);
assert.deepEqual(names("class C { method() { function inMethod() {} } }"), []);
assert.deepEqual(names("var o = { f() { function inner() {} } };"), []);
assert.deepEqual(names("var a = [function inArray() {}];"), []);
assert.deepEqual(names("try { function t() {} } catch (e) { function c() {} } function after() {}"), ["after"]);

// What is not code: comments, strings, templates, regular expressions.
assert.deepEqual(names("// function line() {}\nfunction a() {}"), ["a"]);
assert.deepEqual(names("/* function block() {} */ function a() {}"), ["a"]);
assert.deepEqual(names("/* a\nfunction multi() {} */ function a() {}"), ["a"]);
assert.deepEqual(names("var s = 'function inString() {}'; function a() {}"), ["a"]);
assert.deepEqual(names('var s = "function inDouble() {}"; function a() {}'), ["a"]);
assert.deepEqual(names("var s = 'it\\'s function esc() {}'; function a() {}"), ["a"]);
assert.deepEqual(names("var t = `function inTemplate() {}`; function a() {}"), ["a"]);
assert.deepEqual(names("var t = `a ${ x } function inTemplate() {} ${ y }`; function a() {}"), ["a"]);
assert.deepEqual(names("var t = `${ `nested ${ function inner() {} }` }`; function a() {}"), ["a"]);
assert.deepEqual(names("var t = `${ { a: 1 }.a }`; function a() {}"), ["a"], "a brace inside an interpolation");
assert.deepEqual(names("var t = `a \\` function esc() {}`; function a() {}"), ["a"]);
assert.deepEqual(names("var r = /function inRegex() {}/; function a() {}"), ["a"]);
assert.deepEqual(names("var r = /[/] function inClass() {}/g; function a() {}"), ["a"]);
assert.deepEqual(names("var r = /\\/ function esc() {}/; function a() {}"), ["a"]);
assert.deepEqual(names("var r = /'/; function a() {}"), ["a"], "a quote in a regular expression");
assert.deepEqual(names("var d = a / b / c; function a() {}"), ["a"], "division is not a regular expression");
assert.deepEqual(names("var d = (a) / 2; var s = ')'; function a() {}"), ["a"]);
assert.deepEqual(names("var x = 10 / 2; var y = '{'; function a() {}"), ["a"], "a brace in a string does not open a block");
assert.deepEqual(names("return /'/.test(x);"), [], "after return a slash is a regular expression");
assert.deepEqual(names("var s = '\\\\'; function a() {}"), ["a"], "a string ending in an escaped backslash");

// The shape of a real library: a header, an IIFE, then the top-level functions the importer calls.
const library = `/*
Copyright (c) 2019 The Khronos Group Inc.
*/
"use strict";
var canvas;
var gl;
(function () { function private1() {} })();
function contextCreation(contextType) {
  var canvas = new OffscreenCanvas(10, 10);
  function nested() {}
  return canvas.getContext(contextType) !== null;
}
function runTest() { return contextCreation('webgl') && contextCreation('webgl2'); }
`;
assert.deepEqual(names(library), ["contextCreation", "runTest"]);

// A script that is not valid is not parsed: whatever the lexer finds before it gives up.
assert.deepEqual(names("function a() {} var s = 'unterminated"), ["a"]);
assert.deepEqual(names("function a() {} /* unterminated"), ["a"]);
assert.deepEqual(names("function a() {} var t = `unterminated ${"), ["a"]);
// "__proto__" is never a name to define on a scope.
assert.deepEqual(names("function __proto__() {}"), []);

console.log("script-declarations: ok");
