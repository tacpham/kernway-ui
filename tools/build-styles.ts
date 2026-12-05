// The style half of the build (architecture.md 7.6), run by tools/build.ts after tsc:
// - each component's CSS becomes a module beside its JS (`ui-table.css.js`) that attaches it once
//   through dom/styles.js, and the component's JS imports it, so styles travel with the component;
// - dist/ui.css: the shared styles (tokens, themes, packs, base, patterns) in one file;
// - dist/ui.all.css: shared and every component's styles, for pages that want one stylesheet.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { root, walk } from "./files.ts";

/** Modules that use another file's styles: module (under components/, no extension) → css. */
const ALSO: Record<string, string | string[]> = {
  "shell/ui-nav-menu": "shell/ui-shell.css",
  "page/ui-record": "page/ui-page.css",
  "table/ui-table": "pagination/ui-pagination.css",
  "week-hours/ui-week-hours": "switch/ui-switch.css",
  "page/ui-resource-screen": "page/ui-page.css",
  "shell/ui-bottom-nav": "shell/ui-shell.css",
  "list/ui-virtual-list": "list/ui-list.css",
  "date-range/ui-time-range": "date-range/ui-date-range.css",
  "pagination/pager": "pagination/ui-pagination.css",
  "chart/chart-element": "chart/ui-chart.css",
  "calendar/calendar-view": "calendar/ui-calendar.css",
  "date/date-picker": ["date/ui-date.css", "select/ui-select.css", "calendar/ui-calendar.css"],
  "color/color-picker": ["color/ui-color.css", "select/ui-select.css"],
};

/** Comments out, runs of white space shortened (component CSS has no strings that hold either). */
export function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{};,>])\s*/g, "$1")
    .replace(/;}/g, "}")
    .trim();
}

/** A CSS file with its `@import url("…")` lines replaced by the files they name. */
export function inlineImports(file: string, seen = new Set<string>()): string {
  if (seen.has(file)) return "";
  seen.add(file);
  return readFileSync(file, "utf8").replace(/@import url\("([^"]+)"\);/g, (_, rel: string) => inlineImports(join(dirname(file), rel), seen));
}

const jsString = (s: string): string => JSON.stringify(s);

export function buildStyles(): { modules: number; shared: number; all: number } {
  const dist = join(root, "dist");
  const css = walk(root, "src/components", (n) => n.endsWith(".css"));
  // 1. A module per component stylesheet.
  for (const file of css) {
    const rel = file.slice("src/".length); // components/table/ui-table.css
    const out = join(dist, `${rel}.js`);
    const helper = relative(dirname(out), join(dist, "dom/styles.js")).split("\\").join("/");
    writeFileSync(out, `import { uiStyle } from "${helper.startsWith(".") ? helper : `./${helper}`}";\nuiStyle(${jsString(rel)}, ${jsString(minifyCss(readFileSync(join(root, file), "utf8")))});\n`);
  }
  // 2. Each component module imports its own stylesheet (same name) and those in ALSO.
  const owners = walk(root, "src/components", (n) => n.endsWith(".ts"));
  for (const ts of owners) {
    const mod = ts.slice("src/components/".length, -".ts".length);
    const sheets = [`${mod}.css`, ...[ALSO[mod] ?? []].flat()].filter((c): c is string => c !== undefined && existsSync(join(root, "src/components", c)));
    if (!sheets.length) continue;
    const js = join(dist, "components", `${mod}.js`);
    if (!existsSync(js)) continue;
    const imports = sheets.map((c) => `import "${relative(dirname(js), join(dist, "components", `${c}.js`)).split("\\").join("/").replace(/^(?!\.)/, "./")}";`).join("\n");
    const text = readFileSync(js, "utf8");
    if (text.includes(imports)) continue;
    // Before the source map comment, so the lines above keep their mapping.
    const at = text.lastIndexOf("//# sourceMappingURL=");
    writeFileSync(js, at < 0 ? `${text}\n${imports}\n` : `${text.slice(0, at)}${imports}\n${text.slice(at)}`);
  }
  // 3. One file for the shared styles, one for everything.
  const shared = minifyCss(inlineImports(join(root, "src/styles/ui.css")));
  writeFileSync(join(dist, "ui.css"), `${shared}\n`);
  const all = [shared, ...css.map((f) => minifyCss(readFileSync(join(root, f), "utf8")))].join("\n");
  writeFileSync(join(dist, "ui.all.css"), `${all}\n`);
  return { modules: css.length, shared: shared.length, all: all.length };
}
