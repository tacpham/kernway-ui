// The reference apps (roadmap 5.5) with their backend, on one port:
//   npm run build && node examples/apps/server.ts [--port 4300] [--host 127.0.0.1]
// Routes:  /            → index.html (the apps)
//          /api/…       → the backend (backend.ts); the caller's roles in the `x-ui-roles` header
//          /dist/…      → the built framework (npm run build)
//          /…           → a file of examples/apps/
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import type { UiSchema } from "../../src/schema/types.ts";
import { UiAppBackend } from "./backend.ts";
import { functions } from "./functions.js";
import { seed } from "./seed.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
};
const port = Number(arg("port", "4300"));
const host = arg("host", "127.0.0.1");
const types: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8" };

const schemas = readdirSync(join(here, "schemas"), { withFileTypes: true }).filter((f) => f.name.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(here, "schemas", f.name), "utf8")) as UiSchema);
const backend = new UiAppBackend(schemas, seed(), functions, { transactions: 1_000_000 });

/** A file under `dir`, or null when the address leaves it or names nothing. */
const fileIn = (dir: string, rel: string): string | null => {
  const abs = normalize(join(dir, rel));
  return abs.startsWith(dir) && existsSync(abs) && statSync(abs).isFile() ? abs : null;
};

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://${host}:${port}`);
  if (url.pathname.startsWith("/api/")) {
    void (async () => {
      let text = "";
      for await (const chunk of req) text += String(chunk);
      const roles = String(req.headers["x-ui-roles"] ?? "").split(",").map((r) => r.trim()).filter(Boolean);
      const out = await backend.handle({ method: req.method ?? "GET", url: url.pathname.slice(4) + url.search, body: text ? JSON.parse(text) : undefined, roles });
      res.statusCode = out.status;
      if (out.file) {
        res.setHeader("content-type", out.file.type);
        res.setHeader("content-disposition", `attachment; filename="${out.file.name}"`);
        return void res.end(out.file.bytes);
      }
      if (out.body === undefined) return void res.end();
      res.setHeader("content-type", out.status >= 400 ? "application/problem+json" : "application/json");
      res.end(JSON.stringify(out.body));
    })().catch((e: unknown) => {
      res.statusCode = 500;
      res.end(String(e));
    });
    return;
  }
  const path = decodeURIComponent(url.pathname);
  const file = path === "/" ? join(here, "index.html") : path.startsWith("/dist/") ? fileIn(join(root, "dist"), path.slice(6)) : fileIn(here, path.slice(1));
  if (!file || extname(file) === ".ts") {
    res.statusCode = 404;
    return void res.end(`not found: ${path}`);
  }
  res.setHeader("content-type", types[extname(file)] ?? "application/octet-stream");
  res.setHeader("cache-control", "no-store");
  res.end(readFileSync(file));
}).listen(port, host, () => process.stdout.write(`apps: http://${host}:${port}/ (build the framework first: npm run build)\n`));
