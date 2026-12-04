// Dev server: compiles src/ + gallery/ into build/ (tsc --watch) and serves the gallery.
//   node tools/dev.ts [--port 4200]
// Routes:  /                    → redirect to the first gallery page
//          /gallery/<page>      → gallery/index.html (the page script reads the path)
//          /gallery/<file.ext>  → a file of gallery/
//          /build/...           → compiled JS
//          /src/**/*.css        → framework styles, as written
//          /dist/...            → the built package (npm run build), to try it as apps get it
//          /test/               → test/browser/index.html: tests that need a real DOM
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { root } from "./files.ts";

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
};
const port = Number(arg("--port", "4200"));
const host = "127.0.0.1";

// tsc starts once the port is ours: a second `npm run dev` (a flow's setup while one already serves)
// must not rewrite build/ under the pages the first one is serving.
let tsc: ChildProcess | null = null;

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

/** Absolute path inside `dir`, or null when the URL tries to leave it. */
function inside(dir: string, rel: string): string | null {
  const abs = normalize(join(root, dir, rel));
  return abs.startsWith(join(root, dir)) ? abs : null;
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://${host}:${port}`);
  const path = decodeURIComponent(url.pathname);
  const send = (file: string): void => {
    res.setHeader("content-type", types[extname(file)] ?? "application/octet-stream");
    res.setHeader("cache-control", "no-store");
    res.end(readFileSync(file));
  };
  const isFile = (p: string | null): p is string => p !== null && existsSync(p) && statSync(p).isFile();

  if (path === "/") {
    res.statusCode = 302;
    res.setHeader("location", "/gallery/overview");
    res.end();
    return;
  }
  if (path.startsWith("/build/") || path.startsWith("/dist/")) {
    const dir = path.startsWith("/build/") ? "build" : "dist";
    const file = inside(dir, path.slice(dir.length + 2));
    if (isFile(file)) return send(file);
  } else if (path.startsWith("/src/") && extname(path) === ".css") {
    // Styles are served from src/ as written: plain CSS, no build step (architecture.md 7.1).
    const file = inside("src", path.slice("/src/".length));
    if (isFile(file)) return send(file);
  } else if (path === "/test/" || path === "/test") {
    return send(join(root, "test/browser/index.html"));
  } else if (path.startsWith("/gallery/")) {
    const rest = path.slice("/gallery/".length);
    const file = extname(rest) ? inside("gallery", rest) : join(root, "gallery/index.html");
    if (isFile(file)) return send(file);
  }
  res.statusCode = 404;
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.end(`not found: ${path}`);
});

server.on("error", (e) => {
  if (e.code !== "EADDRINUSE") throw e;
  process.stdout.write(`dev: http://${host}:${port}/ is already served (another dev server); nothing to do\n`);
  process.exit(0);
});
server.listen(port, host, () => {
  tsc = spawn(join(root, "node_modules/.bin/tsc"), ["-p", join(root, "tsconfig.gallery.json"), "--watch", "--preserveWatchOutput"], { stdio: "inherit" });
  process.stdout.write(`dev: gallery on http://${host}:${port}/\n`);
});

const stop = (): void => {
  tsc?.kill();
  server.close();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
