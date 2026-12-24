// What a page sees of the network, as text: the same script is run in Chromium, whose answers network-chromium.json
// holds, and over the adapter. `base` is the origin of network-server.mjs.
globalThis.networkProbe = async (base, { XMLHttpRequest, fetch, EventSource, AbortController }) => {
  const out = {};
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const xhr = (path, prepare = () => {}, body, method = "GET") => new Promise((resolve) => {
    const seen = [];
    const request = new XMLHttpRequest();
    const text = () => (request.responseType === "" ? JSON.stringify(request.responseText) : request.response === null ? "null" : request.response.byteLength);
    const note = (who) => (event) => seen.push(`${who}${event.type} ${request.readyState} ${event.loaded ?? "-"}/${event.total ?? "-"}/${event.lengthComputable ?? "-"} ${text()}`);
    for (const type of ["readystatechange", "loadstart", "progress", "load", "error", "abort", "timeout", "loadend"]) request.addEventListener(type, note(""));
    if (body !== undefined) for (const type of ["loadstart", "progress", "load", "error", "abort", "timeout", "loadend"]) request.upload.addEventListener(type, note("upload "));
    request.addEventListener("loadend", () => resolve(seen));
    request.open(method, base + path);
    prepare(request);
    request.send(body);
  });
  out["xhr, in pieces, the length given"] = await xhr("/pieces?length");
  out["xhr, in pieces, no length"] = await xhr("/pieces");
  out["xhr, in pieces, as an arraybuffer"] = await xhr("/pieces?length", (r) => { r.responseType = "arraybuffer"; });
  out["xhr, a character cut in two"] = await xhr("/cut");
  out["xhr, at once"] = await xhr("/quick");
  out["xhr, empty"] = await xhr("/empty");
  out["xhr, no content"] = await xhr("/none");
  out["xhr, HEAD"] = await xhr("/quick", undefined, undefined, "HEAD");
  out["xhr, not found"] = await xhr("/nowhere");
  out["xhr, dropped"] = await xhr("/drop");
  out["xhr, a body sent"] = await xhr("/post", undefined, "x".repeat(10), "POST");
  out["xhr, timed out in the body"] = await xhr("/pieces?length", (r) => { r.timeout = 220; });
  out["xhr, aborted at the first piece"] = await xhr("/pieces?length", (r) => { r.onprogress = () => r.abort(); });
  {
    const seen = await xhr("/burst");
    const told = seen.filter((line) => line.startsWith("progress"));
    out["xhr, many pieces at once"] = [told.length < 8, String(told.at(-1)).slice(11), seen.at(-1)];
  }
  out["xhr, unpacked"] = (await xhr("/gzip")).slice(-2);
  out["xhr, aborted half way and sent again"] = await new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.onprogress = () => {
      request.onprogress = null;
      request.onload = () => resolve(request.responseText);
      request.open("GET", base + "/quick");
      request.send();
    };
    request.open("GET", base + "/pieces?length");
    request.send();
  });
  out["xhr, aborted when it has loaded"] = (await xhr("/quick", (r) => { r.onload = () => r.abort(); })).slice(-3);
  for (const [when, type, path = "/quick"] of [["it has loaded", "load"], ["it is done", "readystatechange"], ["it has failed", "error", "/drop"]]) {
    for (const [what, act] of [["opened", (r) => r.open("GET", base + "/empty")], ["sent", (r) => { r.open("GET", base + "/empty"); r.send(); }]]) {
      out[`xhr, ${what} again when ${when}`] = await new Promise((resolve) => {
        const request = new XMLHttpRequest();
        const seen = [];
        const again = () => {
          if (request.readyState !== 4) return;
          request.removeEventListener(type, again);
          act(request);
        };
        for (const each of ["readystatechange", "loadstart", "progress", "load", "error", "abort", "loadend"]) request.addEventListener(each, (event) => seen.push(`${each} ${request.readyState} ${event.loaded ?? "-"}/${event.total ?? "-"}`));
        request.addEventListener(type, again);
        request.open("GET", base + path);
        request.send();
        setTimeout(() => resolve(seen), 400);
      });
    }
  }
  out["xhr, headers at 2"] = await new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.onreadystatechange = () => { if (request.readyState === 2) resolve([request.status, request.getResponseHeader("content-type"), request.responseText]); };
    request.open("GET", base + "/pieces");
    request.send();
  });

  const read = async (response) => {
    const reader = response.body.getReader();
    const seen = [];
    const began = Date.now();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        seen.push(String.fromCharCode(...value) + (Date.now() - began > 75 ? " later" : ""));
      }
      seen.push("end");
    } catch (error) { seen.push(`${error.name}: ${error.message}`); }
    return seen;
  };
  const failure = (promise) => promise.then((value) => `resolved ${value}`, (error) => `${error.name}: ${error.message}`);
  {
    const began = Date.now();
    const response = await fetch(base + "/pieces?length");
    out["fetch, resolves with the headers"] = [Date.now() - began < 140, response.status, response.headers.get("content-length"), response.bodyUsed];
    out["fetch, read as it comes"] = await read(response);
    out["fetch, used"] = [response.bodyUsed, await failure(response.text())];
  }
  out["fetch, whole"] = [await (await fetch(base + "/pieces")).text(), (await (await fetch(base + "/pieces")).arrayBuffer()).byteLength];
  {
    const response = await fetch(base + "/pieces");
    const copy = response.clone();
    out["fetch, cloned while it comes"] = await Promise.all([response.text(), copy.text()]);
  }
  {
    const response = await fetch(base + "/none");
    out["fetch, no content"] = [response.body === null, await response.text(), response.bodyUsed];
    const head = await fetch(base + "/quick", { method: "HEAD" });
    out["fetch, HEAD"] = [head.body === null, head.headers.get("content-length"), await head.text(), head.bodyUsed];
  }
  out["fetch, dropped, read"] = await read(await fetch(base + "/drop"));
  out["fetch, dropped, whole"] = await failure((await fetch(base + "/drop")).text());
  for (const whole of [false, true]) {
    const controller = new AbortController();
    const response = await fetch(base + "/pieces", { signal: controller.signal });
    const reading = whole ? failure(response.text()) : read(response);
    setTimeout(() => controller.abort(), 75);
    out[`fetch, aborted in the body, ${whole ? "whole" : "read"}`] = (await reading).toString().split(":")[0];
  }
  {
    const response = await fetch(base + "/pieces");
    const reader = response.body.getReader();
    await reader.read();
    out["fetch, the stream cancelled"] = [String(await reader.cancel()), (await reader.read()).done];
  }

  const events = (path, until, also = () => {}) => new Promise((resolve) => {
    const seen = [];
    const source = new EventSource(base + path);
    const note = (event) => {
      seen.push(`${event.type} ${source.readyState}` + (event.type === "open" || event.type === "error" ? "" : ` ${JSON.stringify(event.data)} id=${JSON.stringify(event.lastEventId)} ${event.origin === base} ${event.constructor.name}`));
      if (until(event, source, seen)) { source.close(); seen.push(`closed ${source.readyState}`); setTimeout(() => resolve(seen), 300); }
    };
    seen.push(`made ${source.readyState} ${source.url === base + path} ${source.withCredentials}`);
    source.onopen = source.onerror = source.onmessage = note;
    source.addEventListener("named", note);
    source.addEventListener("none", note); // an event with no data, which is not told
    also(source);
  });
  out["events, and again after the end"] = await events("/events", (event) => event.type === "message" && /^again/.test(event.data));
  out["events, no more"] = await events("/events?once", (event, source) => source.readyState === 2);
  out["events, not a stream"] = await events("/not-events", (event) => event.type === "error");
  out["events, a refusal"] = await events("/gone", (event) => event.type === "error");
  out["events, closed at the first"] = await events("/events", (event) => event.type === "message");
  out["events, closed at the first of a piece"] = await events("/two-events", (event) => event.type === "message");
  out["events, closed at the end"] = await events("/two-events", (event) => event.type === "error");
  {
    let ended = 0;
    await events("/two-events", (event) => { if (event.type === "error") ended = Date.now(); return ended > 0 && event.type === "open"; });
    out["events, the wait"] = [Date.now() - ended - 300 >= 190, Date.now() - ended - 300 < 2000];
  }
  {
    const errors = [];
    for (const make of [() => new EventSource(), () => new EventSource("http://[bad"), () => EventSource("/events")]) {
      try { make(); errors.push("made"); } catch (error) { errors.push(error.name); }
    }
    out["events, refusals"] = errors;
    out["events, the interface"] = [EventSource.CONNECTING, EventSource.OPEN, EventSource.CLOSED, EventSource.prototype.CLOSED, Object.prototype.toString.call(EventSource.prototype), Object.keys(EventSource.prototype).sort().join()];
  }
  await wait(0);
  return out;
};
