// The server the network probe (network-probe.js) asks: responses that come in pieces, with a wait between them.
import http from "node:http";
import { gzipSync } from "node:zlib";

const WAIT = 150;
const encoder = new TextEncoder();
const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pieces(response, chunks, wait = WAIT) {
  for (const chunk of chunks) {
    response.write(chunk);
    await later(wait);
  }
}

const euro = encoder.encode("a€b");

export function serve(port, host = "127.0.0.1", page = null) {
  let connections = 0;
  const server = http.createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url, "http://localhost");
    // Without `nosniff` Chromium holds a text/plain body back until it has enough of it to guess its type by.
    const headers = { "Cache-Control": "no-store", "Content-Type": "text/plain", "X-Content-Type-Options": "nosniff" };
    const answer = (status, more = {}) => response.writeHead(status, { ...headers, ...more });
    switch (pathname) {
      case "/": response.writeHead(200, { "Content-Type": "text/html" }); return response.end(page);
      case "/pieces":
        answer(200, searchParams.has("length") ? { "Content-Length": 9 } : {});
        await pieces(response, ["abc", "def", "ghi"]);
        return response.end();
      case "/cut": // a character whose bytes come in two pieces
        answer(200, { "Content-Type": "text/plain; charset=utf-8" });
        await pieces(response, [euro.subarray(0, 2), euro.subarray(2)]);
        return response.end();
      case "/burst":
        answer(200, { "Content-Length": 24 });
        await pieces(response, Array.from("01234567", (digit) => digit.repeat(3)), 10);
        return response.end();
      case "/gzip": {
        const body = gzipSync("z".repeat(20));
        answer(200, { "Content-Encoding": "gzip", "Content-Length": body.length });
        return response.end(body);
      }
      case "/quick": answer(200, { "Content-Length": 5 }); return response.end(request.method === "HEAD" ? undefined : "quick");
      case "/empty": answer(200, { "Content-Length": 0 }); return response.end();
      case "/none": answer(204); return response.end();
      case "/post": {
        let size = 0;
        for await (const chunk of request) size += chunk.length;
        answer(200);
        return response.end(String(size));
      }
      case "/drop":
        answer(200, { "Content-Length": 100 });
        await pieces(response, ["abc"]);
        return response.destroy();
      case "/events": {
        const id = request.headers["last-event-id"];
        const first = id === undefined;
        if (!first && searchParams.has("once")) { answer(204); return response.end(); }
        answer(200, { "Content-Type": "text/event-stream; charset=utf-8" });
        if (!first) { response.write(`data: again after ${id}, asked for ${request.headers.accept}\n\n`); return; }
        await pieces(response, [
          "\ufeff: a comment\nretry: 200\ndata: one\n\n",
          "data: two\ndata:lines\ndata\n\nid: 7\ndata:  spaced\r", "\nevent: named\r\n\r\ndata: re", "turns\r\rid\nevent: none\n\nid: 8\ndata: x\nunknown: y\nretry: 2x\n\n",
          "data: cut off",
        ]);
        return response.end();
      }
      case "/two-events": // both in one piece, and then the end
        answer(200, { "Content-Type": "text/event-stream" });
        return response.end("retry: 200\nretry: 9x\nid: 5\n\nid: 6\0\ndata: first\n\ndata: second\n\n");
      case "/not-events": answer(200); return response.end("data: a\n\n");
      case "/gone": answer(410, { "Content-Type": "text/event-stream" }); return response.end("data: a\n\n");
      case "/count": answer(200); return response.end(String(connections));
      default: answer(404); return response.end("no such page");
    }
  });
  server.on("connection", () => connections++);
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}
