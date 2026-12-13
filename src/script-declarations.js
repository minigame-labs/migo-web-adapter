// The names a classic script declares with a top-level `function` (ECMAScript 16.1.7, GlobalDeclarationInstantiation:
// each is a property of the global object, so another script, and `self`, read it).
//
// worker.js runs a script inside a `with` block, so that the worker's names come before the game's, and a function
// declaration in a block is the block's: it never reaches the `with` object, and a library `importScripts` loaded
// (`function contextCreation() {...}`) was a ReferenceError in the script that imported it. V8 has no call that lists
// the names a function body declares, so this reads the source: a small lexer that keeps track of what is code (not a
// string, template, comment or regular expression) and how deep in braces, parentheses and brackets it is, and
// reports each `function NAME` that starts a statement at depth 0.
//
// It answers a list of candidates, not a proof: the caller checks `typeof NAME === "function"` where the block can see
// the name, so a name this lexer takes for a declaration and is not one -- or one it misses, in a script written in a
// way its heuristics for a regular expression read wrongly -- costs that name only, never the script.

const WORD_START = /[A-Za-z_$]/;
const WORD_PART = /[A-Za-z0-9_$]/;
const SPACE = /\s/;

// After one of these a `/` begins a regular expression, and a `function` is the middle of an expression.
const OPERATORS = new Set("=(,:?!~+-*/%&|^<>.[;{}".split(""));
// Words that leave an expression open: what follows one is an operand.
const OPEN_WORDS = new Set(["return", "typeof", "void", "new", "delete", "in", "of", "instanceof", "case", "throw", "yield", "await", "else", "do"]);

// The ECMAScript line terminators.
const isLineBreak = (c) => c === "\n" || c === "\r" || c === "\u2028" || c === "\u2029";

export function topLevelFunctionNames(source) {
  const text = String(source);
  const length = text.length;
  const names = [];
  // The depths at which a template literal's `${` is waiting for its `}`.
  const templates = [];
  let depth = 0;
  let i = 0;
  // The last token that was not space or a comment: its last character (a word is "a", a number or string "0"), the
  // word itself when it is one, and whether a line ended since.
  let previous = "";
  let previousWord = "";
  let lineBroke = false;
  let asyncStartsStatement = false;

  // Whether a statement may begin here, as far as the token before says.
  const statementStarts = () => {
    if (previous === "" || previous === ";" || previous === "}" || previous === "{") return true;
    if (OPEN_WORDS.has(previousWord)) return false;
    // A line that ended after a value starts the next statement (automatic semicolon insertion); after an operator it
    // does not.
    return lineBroke && !OPERATORS.has(previous);
  };
  // After a `}` a statement begins far more often than a division, so a `/` there opens a regular expression.
  const regexAllowed = () => previous === "" || OPEN_WORDS.has(previousWord) || OPERATORS.has(previous);

  const templateText = () => {
    while (i < length) {
      const c = text[i];
      if (c === "\\") { i += 2; continue; }
      if (c === "`") { i += 1; previous = "0"; previousWord = ""; return; }
      if (c === "$" && text[i + 1] === "{") {
        i += 2;
        templates.push(depth);
        depth += 1;
        previous = "{";
        previousWord = "";
        return;
      }
      i += 1;
    }
  };

  while (i < length) {
    const c = text[i];
    if (SPACE.test(c)) {
      if (isLineBreak(c)) lineBroke = true;
      i += 1;
      continue;
    }
    const next = text[i + 1];
    if (c === "/" && next === "/") {
      while (i < length && text[i] !== "\n" && text[i] !== "\r") i += 1;
      continue;
    }
    if (c === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      const comment = end < 0 ? text.slice(i) : text.slice(i, end + 2);
      if ([...comment].some(isLineBreak)) lineBroke = true;
      i = end < 0 ? length : end + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      i += 1;
      while (i < length && text[i] !== c && text[i] !== "\n") i += text[i] === "\\" ? 2 : 1;
      i += 1;
      previous = "0";
      previousWord = "";
      lineBroke = false;
      continue;
    }
    if (c === "`") {
      i += 1;
      templateText();
      lineBroke = false;
      continue;
    }
    if (c === "/" && regexAllowed()) {
      i += 1;
      let inClass = false;
      while (i < length && text[i] !== "\n") {
        const r = text[i];
        if (r === "\\") { i += 2; continue; }
        if (r === "[") inClass = true;
        else if (r === "]") inClass = false;
        else if (r === "/" && !inClass) break;
        i += 1;
      }
      i += 1;
      previous = "0";
      previousWord = "";
      lineBroke = false;
      continue;
    }
    if (WORD_START.test(c)) {
      let end = i + 1;
      while (end < length && WORD_PART.test(text[end])) end += 1;
      const word = text.slice(i, end);
      const afterProperty = previous === ".";
      if (word === "async" && !afterProperty) asyncStartsStatement = depth === 0 && templates.length === 0 && statementStarts();
      if (word === "function" && !afterProperty && depth === 0 && templates.length === 0) {
        const starts = previousWord === "async" && !lineBroke ? asyncStartsStatement : statementStarts();
        let at = end;
        while (at < length && SPACE.test(text[at])) at += 1;
        if (text[at] === "*") at += 1;
        while (at < length && SPACE.test(text[at])) at += 1;
        if (starts && at < length && WORD_START.test(text[at])) {
          let stop = at + 1;
          while (stop < length && WORD_PART.test(text[stop])) stop += 1;
          const name = text.slice(at, stop);
          if (name !== "__proto__" && !names.includes(name)) names.push(name);
        }
      }
      i = end;
      previous = "a";
      previousWord = afterProperty ? "" : word;
      lineBroke = false;
      continue;
    }
    if (c >= "0" && c <= "9") {
      let end = i + 1;
      while (end < length && /[A-Za-z0-9_.]/.test(text[end])) end += 1;
      i = end;
      previous = "0";
      previousWord = "";
      lineBroke = false;
      continue;
    }
    if (c === "{" || c === "(" || c === "[") depth += 1;
    else if (c === "}" || c === ")" || c === "]") {
      depth -= 1;
      if (c === "}" && templates.length > 0 && templates[templates.length - 1] === depth) {
        templates.pop();
        i += 1;
        templateText();
        lineBroke = false;
        continue;
      }
    }
    i += 1;
    previous = c;
    previousWord = "";
    lineBroke = false;
  }
  return names;
}
