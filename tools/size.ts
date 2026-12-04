// Checks gzip sizes of dist/ against tools/size-budget.json. Fails when any budget is exceeded.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { root, walk } from "./files.ts";

interface Rule { name?: string; prefix: string | string[]; suffix?: string; not?: string; exclude?: string[]; max: number }
const matches = (f: string, r: Rule): boolean =>
  (Array.isArray(r.prefix) ? r.prefix : [r.prefix]).some((p) => f.startsWith(p)) && (!r.suffix || f.endsWith(r.suffix)) && (!r.not || !f.endsWith(r.not)) && !r.exclude?.includes(f);
const budget = JSON.parse(readFileSync(join(root, "tools/size-budget.json"), "utf8")) as { groups: Rule[]; perFile: Rule[] };

const files = walk(root, "dist", (n) => n.endsWith(".js") || n.endsWith(".css"));
if (files.length === 0) {
  process.stderr.write("size: dist/ is empty, run `npm run build` first\n");
  process.exit(1);
}
const gz = new Map(files.map((f) => [f, gzipSync(readFileSync(join(root, f)), { level: 9 }).length]));
const kb = (n: number): string => `${(n / 1024).toFixed(2)} KB`;
let failed = 0;

for (const g of budget.groups) {
  const total = [...gz].filter(([f]) => matches(f, g)).reduce((s, [, n]) => s + n, 0);
  const ok = total <= g.max;
  if (!ok) failed++;
  process.stdout.write(`${ok ? "ok  " : "FAIL"} ${g.name}: ${kb(total)} / ${kb(g.max)}\n`);
}
for (const r of budget.perFile) {
  for (const [f, n] of gz) {
    if (!matches(f, r) || n <= r.max) continue;
    failed++;
    process.stdout.write(`FAIL ${f}: ${kb(n)} / ${kb(r.max)}\n`);
  }
}
const all = [...gz.values()].reduce((s, n) => s + n, 0);
process.stdout.write(`size: ${files.length} file(s), ${kb(all)} gzip in total\n`);
if (failed > 0) process.exit(1);
