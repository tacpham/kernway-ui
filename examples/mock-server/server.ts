// The mock backend over HTTP (backend-contract.md), for flows/contract.flow.yaml and the gallery.
//   node examples/mock-server/server.ts [--port 4100] [--host 127.0.0.1] [--seed 42] [--release mock-1]
// Answers CORS preflight so a page on another port (the gallery on 4200) can call it.
import { createServer, type ServerResponse } from "node:http";
import { UiMock, type UiMockResponse } from "./mock.ts";

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
};
const port = Number(arg("port", "4100"));
const host = arg("host", "127.0.0.1");
const mock = new UiMock(Number(arg("seed", "42")));
const release = arg("release", "mock-1");
const decoder = new TextDecoder();

const server = createServer((req, res) => {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type, authorization");
  res.setHeader("access-control-allow-methods", "GET, POST, PUT, DELETE, OPTIONS");
  // Contract section 16: the release this server runs, readable from another origin.
  res.setHeader("x-release", release);
  res.setHeader("access-control-expose-headers", "x-release");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  void (async () => {
    const chunks: Uint8Array[] = [];
    for await (const chunk of req) chunks.push(chunk as Uint8Array);
    const raw = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    chunks.reduce((at, c) => (raw.set(c, at), at + c.length), 0);
    // An upload chunk is bytes; every other body is JSON.
    if (!String(req.headers["content-type"] ?? "application/json").includes("json") && raw.length) {
      send(res, mock.handle({ method: req.method ?? "GET", url: req.url ?? "/", bytes: raw }));
      return;
    }
    const text = decoder.decode(raw);
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      res.statusCode = 400;
      res.setHeader("content-type", "application/problem+json");
      res.end(JSON.stringify({ type: "about:blank", status: 400, title: "The body is not JSON" }));
      return;
    }
    send(res, mock.handle({ method: req.method ?? "GET", url: req.url ?? "/", body }));
  })();
});

function send(res: ServerResponse, out: UiMockResponse): void {
  res.statusCode = out.status;
  if (out.body === undefined) {
    res.end();
    return;
  }
  if (out.body instanceof Uint8Array) {
    res.setHeader("content-type", out.type ?? "application/octet-stream");
    res.end(out.body);
    return;
  }
  const type = out.type ?? "application/json";
  res.setHeader("content-type", type.includes("charset") ? type : `${type}; charset=utf-8`);
  res.end(typeof out.body === "string" ? out.body : JSON.stringify(out.body));
}
server.listen(port, host, () => process.stdout.write(`mock: listening on http://${host}:${port}/\n`));
