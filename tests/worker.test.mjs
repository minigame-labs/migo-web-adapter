// A Worker made from a script this adapter can read runs that script in a scope of its own (src/worker.js): the shape
// PixiJS v8 builds -- a blob: URL of inline source, `self.onmessage`, `self.postMessage(result, [transfer])` -- and the
// rest of a dedicated worker's contract.
import assert from "node:assert/strict";
import Worker, { settlePlatformNames } from "../src/worker.js";
import { Blob } from "../src/blob.js";
import { createObjectURL, revokeObjectURL } from "../src/blob-url.js";

// As the adapter's install does: the platform's names are the global's from here, and what the test defines after is the
// game's.
settlePlatformNames();

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
const nextMessage = (worker) => new Promise((resolve) => { worker.onmessage = (event) => resolve(event); });

// PixiJS's shape: inline source as a blob URL; the script answers through self.postMessage; a global (setTimeout)
// is the game's.
const pixiLike = `
  self.onmessage = async (event) => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    self.postMessage({ uuid: event.data.uuid, data: event.data.data[0] * 2 }, []);
  };
`;
const url = createObjectURL(new Blob([pixiLike], { type: "application/javascript" }));
const worker = new Worker(url);
let sentSync = null;
worker.onmessage = (event) => { sentSync = event; };
worker.postMessage({ uuid: 7, data: [21] });
assert.equal(sentSync, null, "nothing arrives during the call that sent it");
const reply = await nextMessage(worker);
assert.deepEqual(reply.data, { uuid: 7, data: 42 });
assert.equal(reply.target, worker);

// Bare names reach the worker's scope: `onmessage = ...` and `postMessage(...)` written without `self`.
const bare = new Worker("data:text/javascript," + encodeURIComponent("onmessage = function (e) { postMessage(e.data + '!'); };"));
const bareReply = nextMessage(bare);
bare.postMessage("hi");
assert.equal((await bareReply).data, "hi!");
assert.equal(typeof globalThis.onmessage, "undefined", "the worker's onmessage is not the game's");

// addEventListener on both sides; the scope's own `self`.
const listened = new Worker("data:text/javascript," + encodeURIComponent("self.addEventListener('message', (e) => self.postMessage(self === this && e.data));"));
const heard = new Promise((resolve) => listened.addEventListener("message", (event) => resolve(event.data)));
listened.postMessage(5);
assert.equal(await heard, 5);

// `self` is the worker's global object: the game's names read through it too, as three.js's DRACO decoder takes its
// typed arrays by name (`self[ attributeType ]`); what a script gives `self` stays the worker's.
const named = new Worker("data:text/javascript," + encodeURIComponent(
  "onmessage = (e) => { const T = self[e.data]; self.mine = 1; postMessage([typeof T, T === Float32Array, new T(2).length, typeof self.setTimeout, self.mine, typeof mine]); };"));
const namedReply = new Promise((resolve, reject) => {
  named.onmessage = resolve;
  named.onerror = (event) => reject(new Error("the worker threw: " + event.message));
});
named.postMessage("Float32Array");
assert.deepEqual((await namedReply).data, ["function", true, 2, "function", 1, "number"]);
assert.equal(typeof globalThis.mine, "undefined", "what the worker gives self is not the game's");

// An exception in a message handler is uncaught in the worker: the Worker's error event, unless the worker's own onerror
// handles it by returning true.
const failing = new Worker("data:text/javascript," + encodeURIComponent("onmessage = (e) => { throw new Error('in the handler ' + e.data); };"));
const failingError = new Promise((resolve) => { failing.onerror = resolve; });
failing.postMessage(1);
assert.match((await failingError).message, /in the handler 1/);
const handled = new Worker("data:text/javascript," + encodeURIComponent(
  "let seen = ''; onerror = (message) => { seen = message; return true; }; onmessage = (e) => { if (e.data === 'ask') { postMessage(seen); return; } throw new Error('kept'); };"));
let leaked = 0;
handled.onerror = () => { leaked += 1; };
handled.postMessage("throw");
await tick();
const seenReply = nextMessage(handled);
handled.postMessage("ask");
assert.match((await seenReply).data, /kept/);
await tick();
assert.equal(leaked, 0, "the worker's onerror handled it");

// An exception in the script is the worker's error event, not the caller's.
const thrower = new Worker("data:text/javascript," + encodeURIComponent("throw new Error('boom');"));
const failed = await new Promise((resolve) => { thrower.onerror = resolve; });
assert.match(failed.message, /boom/);

// A message is a structured clone, either way. three.js's DRACOLoader posts one decoderConfig to each of its workers, and
// Emscripten writes each decoder's heap views onto the module object it is given: four workers sharing one object read
// one another's memory. What a worker does to what it received is its own; what it posts back is a copy too.
{
  const mutate = `onmessage = (e) => { e.data.config.heap = self.name || "mine"; postMessage(e.data); };`;
  const config = { wasm: new Uint8Array([1, 2, 3]) };
  const first = new Worker("data:text/javascript," + encodeURIComponent(mutate));
  const second = new Worker("data:text/javascript," + encodeURIComponent(mutate));
  const replies = [nextMessage(first), nextMessage(second)];
  first.postMessage({ config });
  second.postMessage({ config });
  const [a, b] = await Promise.all(replies);
  assert.equal(config.heap, undefined, "the sender's object is not the worker's");
  assert.notEqual(a.data.config, b.data.config, "two workers were given two copies");
  assert.notEqual(a.data.config, config, "what a worker posts back is a copy as well");
  assert.deepEqual([...a.data.config.wasm], [1, 2, 3]);
}

// An ArrayBuffer in the transfer list is moved: detached at the sender, whole at the receiver. The list may be the
// `transfer` of an options dictionary.
{
  const echo = new Worker("data:text/javascript," + encodeURIComponent("onmessage = (e) => postMessage(e.data.byteLength);"));
  const sent = new Uint8Array(16).buffer;
  const got = nextMessage(echo);
  echo.postMessage(sent, [sent]);
  assert.equal(sent.byteLength, 0, "a transferred buffer is detached");
  assert.equal((await got).data, 16);
  const again = new Uint8Array(8).buffer;
  const got2 = nextMessage(echo);
  echo.postMessage(again, { transfer: [again] });
  assert.equal(again.byteLength, 0);
  assert.equal((await got2).data, 8);
}

// What cannot be cloned is the poster's DataCloneError, thrown by postMessage, on either side.
{
  const quiet = new Worker("data:text/javascript," + encodeURIComponent(
    "onmessage = () => { try { postMessage(() => 1); } catch (e) { postMessage(e.name); } };"));
  assert.throws(() => quiet.postMessage({ run() {} }), { name: "DataCloneError" });
  const got = nextMessage(quiet);
  quiet.postMessage(1);
  assert.equal((await got).data, "DataCloneError");
}

// A transfer list the runtime's structuredClone refuses for an object that is not an ArrayBuffer -- an ImageBitmap on a
// runtime that transfers only buffers -- hands the message over as it is (one thread), as PixiJS's texture worker needs.
{
  const relay = new Worker("data:text/javascript," + encodeURIComponent("onmessage = (e) => postMessage(e.data, [e.data.bitmap]);"));
  const bitmap = { width: 2, height: 2, close() {} };
  const message = { bitmap };
  const got = nextMessage(relay);
  relay.postMessage(message, [bitmap]);
  assert.equal((await got).data.bitmap, bitmap);
}

// A worker's global object is a DedicatedWorkerGlobalScope, and only a worker has the interfaces: MapLibre tells its worker
// half from the page's with `typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope`, and its worker
// never started while the scope had neither.
{
  assert.equal(typeof globalThis.WorkerGlobalScope, "undefined", "the page has no WorkerGlobalScope");
  assert.equal(typeof globalThis.DedicatedWorkerGlobalScope, "undefined");
  const probe = new Worker("data:text/javascript," + encodeURIComponent(`
    postMessage({
      kinds: [typeof WorkerGlobalScope, typeof DedicatedWorkerGlobalScope],
      isWorker: typeof WorkerGlobalScope !== "undefined" && typeof self !== "undefined" && self instanceof WorkerGlobalScope,
      isDedicated: self instanceof DedicatedWorkerGlobalScope,
      isGlobalToo: globalThis instanceof WorkerGlobalScope,
      tag: Object.prototype.toString.call(self),
      importScripts: typeof importScripts,
      name: self.name,
      throws: (() => { try { new WorkerGlobalScope(); return "no"; } catch (e) { return e.name; } })(),
    });
  `), { name: "decoder" });
  const seen = (await nextMessage(probe)).data;
  assert.deepEqual(seen.kinds, ["function", "function"]);
  assert.equal(seen.isWorker, true);
  assert.equal(seen.isDedicated, true);
  assert.equal(seen.isGlobalToo, true);
  assert.equal(seen.tag, "[object DedicatedWorkerGlobalScope]");
  assert.equal(seen.importScripts, "function");
  assert.equal(seen.name, "decoder", "the worker's name is the one it was made with");
  assert.equal(seen.throws, "TypeError", "the interface has no constructor of its own");
  const unnamed = new Worker("data:text/javascript," + encodeURIComponent("postMessage(self.name);"));
  assert.equal((await nextMessage(unnamed)).data, "", "no name is the empty string");
  assert.equal(typeof globalThis.WorkerGlobalScope, "undefined", "and a worker having run leaves the page without it");
}

// `self.location` is a WorkerLocation with an origin: a blob: URL's is the page's, a package script's its own, a data: URL's
// "null". MapLibre posts every message stamped with `location.origin` and drops a received one whose stamp differs.
{
  const where = (source, options) => nextMessage(new Worker(source, options)).then((event) => event.data);
  const body = `postMessage({ href: String(location), origin: location.origin, protocol: location.protocol, pathname: location.pathname, search: location.search, hash: location.hash, host: location.host, tag: Object.prototype.toString.call(location) });`;
  const blobSeen = await where(createObjectURL(new Blob([body])));
  assert.equal(blobSeen.origin, "https://game", "a blob URL made by the page has the page's origin");
  assert.equal(blobSeen.protocol, "blob:");
  assert.equal(blobSeen.tag, "[object WorkerLocation]");
  assert.ok(blobSeen.href.startsWith("blob:"));
  const dataSeen = await where("data:text/javascript," + encodeURIComponent(body));
  assert.equal(dataSeen.origin, "null", "a data URL's origin is opaque");
  assert.equal(dataSeen.protocol, "data:");
}

// What a script of the package names is beside it, not beside the page (HTML 10.2.1): Construct 3's job worker in scripts/
// loads `redblackset.js` from there, and was told there was none.
{
  const asked = [], files = {
    "scripts/deep/job.js": `importScripts("lib.js", "../up.js", "/root.js");
      const xhr = new XMLHttpRequest(); xhr.open("GET", "b.json"); fetch("a.json"); fetch(new URL("https://game/c.json"));
      const under = new Worker("under.js"); under.onmessage = (e) => postMessage([lib, up, root, new Request("d.json").url, XMLHttpRequest.name, e.data]);`,
    "scripts/deep/lib.js": "var lib = 'lib';", "scripts/up.js": "var up = 'up';", "root.js": "var root = 'root';",
    "scripts/deep/under.js": "postMessage('under')",
  };
  globalThis.migo = { getFileSystemManager: () => ({ readFileSync: (path) => { if (!(path in files)) throw new Error("no " + path); return files[path]; } }) };
  const before = { fetch: globalThis.fetch, Request: globalThis.Request, XMLHttpRequest: globalThis.XMLHttpRequest, Worker: globalThis.Worker };
  Object.assign(globalThis, {
    fetch: (url) => { asked.push(String(url)); }, Request: class { constructor(url) { this.url = url; } },
    XMLHttpRequest: class { open(_, url) { asked.push(url); } }, Worker,
  });
  const job = new Worker("scripts/deep/job.js");
  const told = await new Promise((resolve, reject) => { job.onmessage = (event) => resolve(event.data); job.onerror = (event) => reject(new Error(event.message)); });
  assert.deepEqual(told, ["lib", "up", "root", "https://game/scripts/deep/d.json", "XMLHttpRequest", "under"]);
  assert.deepEqual(asked, ["https://game/scripts/deep/b.json", "https://game/scripts/deep/a.json", "https://game/c.json"]);
  Object.assign(globalThis, before);
  delete globalThis.migo;
}

// importScripts runs another readable script in the same scope.
const lib = createObjectURL(new Blob(["self.double = (n) => n * 2;"]));
const importer = new Worker("data:text/javascript," + encodeURIComponent(`importScripts(${JSON.stringify(lib)}); onmessage = (e) => postMessage(double(e.data));`));
const imported = nextMessage(importer);
importer.postMessage(4);
assert.equal((await imported).data, 8);

// A top-level `var` of a worker script, or of a script it imports, is a property of the worker's global object, as a
// worker's global object is the scripts' global scope: PlayCanvas prepends its Draco decoder (`var DracoDecoderModule =
// ...`) to its worker's source and reads it back as `self.DracoDecoderModule`, and found nothing. What the game defines
// is not the worker's -- PlayCanvas sets the page's own `window.DracoDecoderModule = undefined` first -- and nothing a
// script declares or assigns is the game's.
const decoderLib = createObjectURL(new Blob(["var Transcoder = { version: 3 }; function helper() { return 1; }"]));
globalThis.Decoder = undefined;
globalThis.SharedName = "the game's";
const declaring = new Worker("data:text/javascript," + encodeURIComponent(`
  var Decoder = function () { return 42; };
  var SharedName = typeof SharedName === "undefined" ? "the worker's" : "taken";
  importScripts(${JSON.stringify(decoderLib)});
  assigned = 1;
  onmessage = () => postMessage([typeof self.Decoder, self.Decoder(), "Decoder" in self, self.Transcoder.version,
    Transcoder.version, SharedName, globalThis.Decoder === self.Decoder, self.assigned]);
`));
const declared = new Promise((resolve, reject) => {
  declaring.onmessage = resolve;
  declaring.onerror = (event) => reject(new Error("the worker threw: " + event.message));
});
declaring.postMessage(0);
assert.deepEqual((await declared).data, ["function", 42, true, 3, 3, "the worker's", true, 1]);
for (const name of ["Transcoder", "helper", "assigned"]) assert.equal(name in globalThis, false, `${name} is not the game's`);
assert.equal(globalThis.Decoder, undefined);
assert.equal(globalThis.SharedName, "the game's");
delete globalThis.Decoder;
delete globalThis.SharedName;

// A top-level `function` of a script, or of one it imports, is a property of the worker's global object too, as a global
// script's declarations are: the Khronos WebGL suite's `importScripts("canvas-tests-utils.js")` and then a call to its
// `contextCreation(...)` by name was a ReferenceError ("contextCreation is not a function"), and so is every library a
// worker `importScripts`, then calls. A function expression, a nested function and a function in a string are not.
const functionLib = createObjectURL(new Blob([`
  var counter = 0;
  function contextCreation(kind) { counter += 1; return "context:" + kind; }
  async function loadAsync() { return "async"; }
  function* numbers() { yield 1; yield 2; }
  var expression = function notDeclared() { return "expression"; };
  function outer() { function inner() { return "inner"; } return inner(); }
  var text = "function inString() {}";
  { function inBlock() { return "block"; } }
`]));
const calling = new Worker("data:text/javascript," + encodeURIComponent(`
  importScripts(${JSON.stringify(functionLib)});
  function local() { return contextCreation("local"); }
  onmessage = async () => postMessage([
    contextCreation("webgl"), self.contextCreation === contextCreation, "contextCreation" in self,
    await loadAsync(), [...numbers()], outer(), expression(), local(), self.local === local, typeof self.local,
    typeof self.notDeclared, typeof self.inner, typeof self.inString, typeof self.inBlock, counter,
    Object.keys(self).includes("contextCreation")]);
`));
const called = new Promise((resolve, reject) => {
  calling.onmessage = resolve;
  calling.onerror = (event) => reject(new Error("the worker threw: " + event.message));
});
calling.postMessage(0);
assert.deepEqual((await called).data,
  ["context:webgl", true, true, "async", [1, 2], "inner", "expression", "context:local", true, "function",
    "undefined", "undefined", "undefined", "undefined", 2, true]);
for (const name of ["contextCreation", "loadAsync", "numbers", "outer", "local"]) assert.equal(name in globalThis, false, `${name} is not the game's`);

// Each worker's global object is its own: another worker does not see them.
const alone = new Worker("data:text/javascript," + encodeURIComponent("onmessage = () => postMessage([typeof contextCreation, typeof self.contextCreation]);"));
const alonePromise = nextMessage(alone);
alone.postMessage(0);
assert.deepEqual((await alonePromise).data, ["undefined", "undefined"]);

// A function is initialised when the script starts, so one declared after a statement that throws is there for the
// script that imported it, and one the importing script declares is there before its first line runs.
const throwingLib = createObjectURL(new Blob(["throw new Error('stop'); function afterThrow() { return 'declared'; }"]));
const throwing = new Worker("data:text/javascript," + encodeURIComponent(`
  var early = typeof hoisted;
  try { importScripts(${JSON.stringify(throwingLib)}); } catch (e) { var caught = e.message; }
  function hoisted() { return 1; }
  onmessage = () => postMessage([early, caught, typeof afterThrow, afterThrow && afterThrow()]);
`));
const thrown = nextMessage(throwing);
throwing.postMessage(0);
assert.deepEqual((await thrown).data, ["function", "stop", "function", "declared"]);

// A later script that declares the name again is the one the others call.
const firstLib = createObjectURL(new Blob(["function version() { return 1; }"]));
const secondLib = createObjectURL(new Blob(["function version() { return 2; }"]));
const redeclaring = new Worker("data:text/javascript," + encodeURIComponent(`
  importScripts(${JSON.stringify(firstLib)});
  var first = version();
  importScripts(${JSON.stringify(secondLib)});
  onmessage = () => postMessage([first, version(), self.version()]);
`));
const redeclared = nextMessage(redeclaring);
redeclaring.postMessage(0);
assert.deepEqual((await redeclared).data, [1, 2, 2]);

// A function the worker declares in place of a platform name is the worker's, as a global function declaration
// replaces a platform's own property.
const replacing = new Worker("data:text/javascript," + encodeURIComponent(`
  function btoa(text) { return "mine:" + text; }
  onmessage = () => postMessage([btoa("x"), self.btoa("y")]);
`));
const replaced = nextMessage(replacing);
replacing.postMessage(0);
assert.deepEqual((await replaced).data, ["mine:x", "mine:y"]);

// `in` agrees with what reads through `self`: the platform's names are there, as they are read; one the game defined
// after the platform's were settled is not.
globalThis.gameDefined = 1;
const asking = new Worker("data:text/javascript," + encodeURIComponent(
  "onmessage = () => postMessage(['setTimeout' in self, 'postMessage' in self, 'notAName' in self, 'gameDefined' in self, typeof gameDefined, self.gameDefined]);"));
const asked = nextMessage(asking);
asking.postMessage(0);
assert.deepEqual((await asked).data, [true, true, false, false, "undefined", undefined]);
delete globalThis.gameDefined;

// terminate() stops delivery both ways; close() inside the script does too.
const stopped = new Worker("data:text/javascript," + encodeURIComponent("onmessage = (e) => postMessage(e.data);"));
let after = 0;
stopped.onmessage = () => { after += 1; };
await tick();
stopped.terminate();
stopped.postMessage(1);
await tick();
assert.equal(after, 0, "nothing after terminate()");
const closer = new Worker("data:text/javascript," + encodeURIComponent("onmessage = (e) => { close(); postMessage('late'); };"));
let late = 0;
closer.onmessage = () => { late += 1; };
await tick();
closer.postMessage(0);
await tick();
assert.equal(late, 0, "nothing after close()");

// What cannot be read is an error event, never a throw from the constructor: a revoked blob, a network script, a
// module's import (the scope has no module loader).
revokeObjectURL(url);
for (const [what, make] of [
  ["a revoked blob URL", () => new Worker(url)],
  ["a network script", () => new Worker("https://example.com/w.js")],
  ["a module worker", () => new Worker("data:text/javascript," + encodeURIComponent('import "./a.js";'), { type: "module" })],
]) {
  const refused = make();
  const event = await new Promise((resolve) => { refused.onerror = resolve; });
  assert.ok(event.message, what);
}

// A page asks whether there are module workers by handing the constructor options that say when `type` is read. There are
// none, and it is not read, as a browser without them does not: Construct 3 moved its game into a module worker otherwise.
{
  let asked = false;
  new Worker("data:text/javascript,", { get type() { asked = true; return "module"; } }).terminate();
  assert.equal(asked, false, "`type` is read: a page takes module workers for supported");
}

console.log("worker: PASS");
