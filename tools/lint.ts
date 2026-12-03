// kernway-ui lint: the repo rules from CLAUDE.md that tsc cannot see.
// Prints `file:line: rule: message` per problem and exits 1 when there is any.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root, walk } from "./files.ts";

interface Problem { file: string; line: number; rule: string; message: string }
const problems: Problem[] = [];
const report = (file: string, line: number, rule: string, message: string): void => {
  problems.push({ file, line, rule, message });
};

/** 1-based line of a character offset. */
const lineAt = (text: string, offset: number): number => text.slice(0, offset).split("\n").length;

function each(file: string, text: string, re: RegExp, fn: (m: RegExpExecArray, line: number) => void): void {
  for (const m of text.matchAll(re)) fn(m as RegExpExecArray, lineAt(text, m.index ?? 0));
}

// --- dependencies: 0 at runtime, only `typescript` for development -------------------------------
{
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Record<string, Record<string, string> | undefined>;
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies"]) {
    for (const name of Object.keys(pkg[field] ?? {})) report("package.json", 1, "no-deps", `${field} must be empty, found ${name}`);
  }
  for (const name of Object.keys(pkg["devDependencies"] ?? {})) {
    if (name !== "typescript") report("package.json", 1, "no-deps", `only typescript may be a devDependency, found ${name}`);
  }
}

// --- TypeScript sources ----------------------------------------------------------------------------
const code = [...walk(root, "src", (n) => n.endsWith(".ts")), ...walk(root, "gallery", (n) => n.endsWith(".ts"))];
for (const file of code) {
  const text = readFileSync(join(root, file), "utf8");
  // Shipped code imports only relative files: nothing from node_modules, nothing from node:.
  // The CLI (src/cli/) runs in Node and may use its built-in node: modules.
  if (file.startsWith("src/")) {
    each(file, text, /\b(?:import|export)\b[^;]*?\bfrom\s+["']([^"']+)["']/g, (m, line) => {
      const spec = m[1] ?? "";
      const nodeBuiltin = file.startsWith("src/cli/") && spec.startsWith("node:");
      if (!spec.startsWith("./") && !spec.startsWith("../") && !nodeBuiltin) report(file, line, "no-deps", `import of "${spec}": src/ imports relative files only`);
    });
  }
  each(file, text, /customElements\.define\(\s*["']([^"']+)["']/g, (m, line) => {
    if (!(m[1] ?? "").startsWith("ui-")) report(file, line, "ui-prefix", `custom element "${m[1]}" must start with ui-`);
  });
  each(file, text, /new CustomEvent\(\s*["']([^"']+)["']/g, (m, line) => {
    if (!(m[1] ?? "").startsWith("ui-")) report(file, line, "ui-prefix", `event "${m[1]}" must start with ui-`);
  });
  // Declarations only (`enum X {`, `namespace X {`), not the words inside strings or comments.
  each(file, text, /^\s*(?:export\s+)?(?:declare\s+)?(?:const\s+)?(?:enum|namespace)\s+[A-Za-z_][\w.]*\s*\{/gm, (_m, line) => {
    report(file, line, "erasable", "enum/namespace cannot be stripped by Node; use a union or an object");
  });
}

// --- CSS: layers, logical properties, tokens only ----------------------------------------------------
const physical = /(?:^|[\s;{])((?:margin|padding|border|inset)-(?:left|right)|(?:left|right)\s*:|float\s*:\s*(?:left|right)|text-align\s*:\s*(?:left|right))/gm;
const css = walk(root, "src", (n) => n.endsWith(".css"));
for (const file of css) {
  const raw = readFileSync(join(root, file), "utf8");
  const text = raw.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  if (!/^\s*@layer\s+ui[.\w-]*(?:\s*,\s*ui[.\w-]*)*\s*[{;]/.test(text)) report(file, 1, "layer", "every rule must sit inside @layer ui.*");
  each(file, text, /!important/g, (_m, line) => report(file, line, "no-important", "!important is not allowed"));
  each(file, text, physical, (m, line) => report(file, line, "logical-props", `"${(m[1] ?? "").trim()}": use logical properties (inline-start/end)`));
  // Raw values are allowed only where tokens are defined.
  if (!file.startsWith("src/styles/tokens/") && !file.startsWith("src/styles/themes/")) {
    each(file, text, /#[0-9a-fA-F]{3,8}\b|\b\d*\.?\d+px\b/g, (m, line) => {
      report(file, line, "tokens-only", `raw value "${m[0]}": use a --ui-* token`);
    });
  }
  // State through ARIA / native attributes, not state classes.
  each(file, text, /\.ui-[\w-]+--(?:active|disabled|invalid|selected|checked|open|expanded|busy|error)\b/g, (m, line) => {
    report(file, line, "aria-state", `"${m[0]}": style the state with [aria-*] or :disabled instead`);
  });
}

// --- language: the repo is English only (CLAUDE.md) ----------------------------------------------
// Letters only Vietnamese uses (a-breve, d-stroke, o-horn, u-horn and the Latin Extended Additional
// block), so French or German accents in test data do not trip it.
{
  const vietnamese = /[\u0102\u0103\u0110\u0111\u01A0\u01A1\u01AF\u01B0\u1EA0-\u1EF9]/u;
  const text = (n: string): boolean => /\.(?:ts|md|json|css|html|http|ya?ml)$/.test(n);
  const files = ["CLAUDE.md", ...["src", "gallery", "test", "docs", "conformance", "api", "flows", "examples", "tools"].flatMap((d) => walk(root, d, text))]
    .filter((f) => !f.startsWith("flows/runs/"));
  for (const file of files) {
    readFileSync(join(root, file), "utf8").split("\n").forEach((line, i) => {
      if (vietnamese.test(line)) report(file, i + 1, "english-only", "Vietnamese text: the repo is English only");
    });
  }
}

// --- result ------------------------------------------------------------------------------------------
for (const p of problems) process.stdout.write(`${p.file}:${p.line}: ${p.rule}: ${p.message}\n`);
process.stdout.write(`lint: ${code.length} ts, ${css.length} css checked, ${problems.length} problem(s)\n`);
if (problems.length > 0) process.exit(1);
