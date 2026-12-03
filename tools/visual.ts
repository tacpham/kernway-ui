// Screenshot comparison (roadmap V8, dev-test.md): reads the pictures a gallery-smoke run took and
// compares each with its baseline in flows/baselines/<flow>/. A new picture becomes the baseline;
// a picture that moved past the limit fails the run and leaves a marked copy (red = changed) in
// <run>/visual/.
//   node tools/visual.ts [run folder] [--update] [--max 0.001] [--tolerance 16]
// Without a folder: the newest run of flows/runs/gallery-smoke. --update takes every picture as the
// new baseline (after a change meant to look different).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { root } from "./files.ts";
import { compareImages, decodePng, encodePng } from "./png.ts";

export interface UiShot {
  name: string;
  png: Uint8Array;
}

/** A file name from a step name: "shot form crisp dark 375" → "form-crisp-dark-375". */
export const shotName = (step: string): string =>
  step.replace(/^shot\s+/i, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function bytes(base64: string): Uint8Array {
  const text = atob(base64);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

/** Every picture a run saved, in order, named after its step ("shot …"), else by its place. */
export function collectShots(run: unknown): UiShot[] {
  const out: UiShot[] = [];
  const visit = (steps: unknown): void => {
    if (!Array.isArray(steps)) return;
    for (const s of steps as Record<string, unknown>[]) {
      const saved = s["saved"] as Record<string, unknown> | null | undefined;
      for (const v of Object.values(saved ?? {})) {
        const b64 = (v as Record<string, unknown> | null)?.["png_base64"];
        if (typeof b64 !== "string") continue;
        const step = String(s["name"] ?? "");
        out.push({ name: /^shot\s/i.test(step) ? shotName(step) : `shot-${String(out.length + 1).padStart(4, "0")}`, png: bytes(b64) });
      }
      visit(s["steps"]);
      visit(s["iterations"]);
    }
  };
  visit((run as Record<string, unknown>)["steps"]);
  return out;
}

function newestRun(flow: string): string | null {
  const dir = join(root, "flows/runs", flow);
  if (!existsSync(dir)) return null;
  const runs = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  return runs.length ? join(dir, runs[runs.length - 1] as string) : null;
}

function main(argv: string[]): number {
  const opt = (name: string, fallback: number): number => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? Number(argv[i + 1]) : fallback;
  };
  const values = new Set([argv.indexOf("--max") + 1, argv.indexOf("--tolerance") + 1].filter((i) => i > 0));
  const folder = argv.find((a, i) => !a.startsWith("--") && !values.has(i)) ?? newestRun("gallery-smoke");
  if (!folder || !existsSync(folder)) {
    process.stderr.write("visual: no run folder (run flows/gallery-smoke.flow.yaml first)\n");
    return 1;
  }
  const file = ["result.json", "live.json"].map((f) => join(folder, f)).find(existsSync);
  if (!file) {
    process.stderr.write(`visual: ${folder} has no result.json or live.json\n`);
    return 1;
  }
  const shots = collectShots(JSON.parse(readFileSync(file, "utf8")));
  const flow = basename(dirname(folder));
  const baselines = join(root, "flows/baselines", flow);
  const marked = join(folder, "visual");
  mkdirSync(baselines, { recursive: true });
  const update = argv.includes("--update");
  const max = opt("max", 0.001);
  const tolerance = opt("tolerance", 16);
  let added = 0;
  let same = 0;
  const changed: { name: string; ratio: number; sameSize: boolean }[] = [];
  for (const shot of shots) {
    const base = join(baselines, `${shot.name}.png`);
    if (update || !existsSync(base)) {
      writeFileSync(base, shot.png);
      added++;
      continue;
    }
    const before = readFileSync(base);
    // The same bytes: the same picture, without decoding millions of pixels.
    if (before.length === shot.png.length && before.every((b, i) => b === shot.png[i])) {
      same++;
      continue;
    }
    const diff = compareImages(decodePng(before), decodePng(shot.png), tolerance);
    if (diff.ratio <= max) {
      same++;
      continue;
    }
    changed.push({ name: shot.name, ratio: diff.ratio, sameSize: diff.sameSize });
    mkdirSync(marked, { recursive: true });
    writeFileSync(join(marked, `${shot.name}.new.png`), shot.png);
    if (diff.marked) writeFileSync(join(marked, `${shot.name}.diff.png`), encodePng(diff.marked));
  }
  const report = { run: folder, shots: shots.length, added, same, changed, max, tolerance };
  mkdirSync(marked, { recursive: true });
  writeFileSync(join(marked, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  for (const c of changed) process.stdout.write(`changed ${c.name}: ${(c.ratio * 100).toFixed(2)}% of pixels${c.sameSize ? "" : " (size differs)"}\n`);
  process.stdout.write(`visual: ${shots.length} picture(s): ${same} same, ${added} new baseline(s), ${changed.length} changed (limit ${(max * 100).toFixed(2)}%)\n`);
  return changed.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) process.exit(main(process.argv.slice(2)));
