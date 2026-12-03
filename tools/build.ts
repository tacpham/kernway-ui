// Builds the library: tsc → dist/ (ESM + .d.ts), then copies component and shared CSS beside it.
import { rmSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { root, walk } from "./files.ts";
import { buildStyles } from "./build-styles.ts";

rmSync(join(root, "dist"), { recursive: true, force: true });

// Two passes: the JS without comments (it is what browsers download, unminified: no bundler),
// then the .d.ts with them (what editors show).
const project = ["-p", join(root, "tsconfig.build.json")];
for (const flags of [["--removeComments", "--declaration", "false", "--declarationMap", "false"], ["--emitDeclarationOnly"]]) {
  const tsc = spawnSync(join(root, "node_modules/.bin/tsc"), [...project, ...flags], { stdio: "inherit" });
  if (tsc.status !== 0) {
    process.stderr.write("build: tsc failed\n");
    process.exit(1);
  }
}

const css = walk(root, "src", (n) => n.endsWith(".css"));
for (const file of css) {
  const to = join(root, "dist", file.slice("src/".length));
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(join(root, file), to);
}
const styles = buildStyles();
process.stdout.write(`build: dist/ ready (${css.length} css file(s) copied, ${styles.modules} style module(s), ui.css and ui.all.css)\n`);
