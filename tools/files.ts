import { readdirSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

/** Every file under `dir` (relative to `root`, with forward slashes) whose name passes `keep`. */
export function walk(root: string, dir: string, keep: (name: string) => boolean): string[] {
  const out: string[] = [];
  const start = join(root, dir);
  if (!existsSync(start)) return out;
  const visit = (abs: string): void => {
    for (const e of readdirSync(abs, { withFileTypes: true })) {
      const p = join(abs, e.name);
      if (e.isDirectory()) visit(p);
      else if (e.isFile() && keep(e.name)) out.push(relative(root, p).split("\\").join("/"));
    }
  };
  visit(start);
  return out.sort();
}

export const root: string = join(import.meta.dirname, "..");
