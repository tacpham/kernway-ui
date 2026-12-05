// kernway-ui i18n-check: what an app's dictionaries lack.
//   kernway-ui i18n-check --dict i18n/vi.json [--dict i18n/en.json …] [--all] [schema folder or file …]
//   kernway-ui i18n-check --dict vi=app.vi.json --dict vi=ui.vi.json --dict en=app.en.json …
// A `name=` before a file puts files of one language together: they are read as one dictionary.
// Named `en` (or `en-…`), the framework's own English counts: only the schemas' keys are asked for.
// For each dictionary (a JSON object of key → text): the framework's `ui.*` keys it does not have
// (with their English text), then the text keys of the schemas (*.schema.json) it does not have.
// A schema text counts as a key when it reads as one ("app.staff.name", "LOVE"); `--all` counts every
// schema text. A folder gives its *.schema.json files and the *.json ones that read as schemas
// (`--pattern '*.json'` chooses instead); finding none is a failure. Exits 1 when anything is missing.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { frameworkMessages } from "../dom/i18n.ts";
import { looksLikeKey, schemaTexts } from "../schema/texts.ts";

/** A file name pattern with `*` and `?` ("*.json") as a test. */
const globTest = (glob: string): ((name: string) => boolean) => {
  const re = new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`);
  return (name) => re.test(name);
};

/** A JSON file that reads as a schema: `properties`, `$schema` or an `x-ui-*` keyword at the top. */
function isSchema(file: string): boolean {
  try {
    const o = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return !!o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).some((k) => k === "properties" || k === "$schema" || k.startsWith("x-ui-"));
  } catch {
    return false;
  }
}

/** The schema files under `path`: those matching `pattern`, else `*.schema.json` and any `*.json` that reads as a schema. */
function files(path: string, pattern: ((name: string) => boolean) | null, skip: ReadonlySet<string>): string[] {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".") && e.name !== "node_modules")
    .flatMap((e) => {
      const at = join(path, e.name);
      if (e.isDirectory()) return files(at, pattern, skip);
      if (skip.has(resolve(at))) return [];
      if (pattern) return pattern(e.name) ? [at] : [];
      return e.name.endsWith(".schema.json") || (e.name.endsWith(".json") && isSchema(at)) ? [at] : [];
    });
}

export function i18nCheck(args: string[], write: (line: string) => void): number {
  const dicts: string[] = [];
  const targets: string[] = [];
  let all = false;
  let pattern: ((name: string) => boolean) | null = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--dict") dicts.push(args[++i] ?? "");
    else if (a === "--all") all = true;
    else if (a === "--pattern") pattern = globTest(args[++i] ?? "*.json");
    else targets.push(a);
  }
  if (!dicts.length) {
    write("usage: kernway-ui i18n-check --dict [name=]<dictionary.json> [--dict …] [--all] [--pattern '*.json'] [schema folder or file …]");
    return 2;
  }
  // Each key once, with the first place it was seen.
  const keys = new Map<string, string>();
  // The dictionaries themselves are never read as schemas.
  const skip = new Set(dicts.map((d) => resolve(/^([^=/\\]+)=(.+)$/.exec(d)?.[2] ?? d)));
  const schemaFiles = (targets.length ? targets : ["."]).flatMap((t) => files(t, pattern, skip)).sort();
  if (!schemaFiles.length) {
    // Nothing read is no pass: a gate must not succeed on an empty folder.
    write(`no schema files under ${(targets.length ? targets : ["."]).join(", ")} (a folder gives *.schema.json and *.json files that read as schemas; --pattern chooses)`);
    return 1;
  }
  for (const file of schemaFiles) {
    const name = relative(process.cwd(), file) || file;
    let schema: unknown;
    try {
      schema = JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
      write(`${name}: json: ${(e as Error).message}`);
      continue;
    }
    for (const s of schemaTexts(schema)) if ((all || looksLikeKey(s.text)) && !keys.has(s.text)) keys.set(s.text, `${name}#${s.at}`);
  }
  const ui = frameworkMessages();
  let missing = 0;
  // "vi=a.json" and "vi=b.json": one dictionary named vi; a bare path names its own.
  const groups = new Map<string, string[]>();
  for (const d of dicts) {
    const m = /^([^=/\\]+)=(.+)$/.exec(d);
    const [name, path] = m ? [m[1]!, m[2]!] : [relative(process.cwd(), d) || d, d];
    groups.set(name, [...(groups.get(name) ?? []), path]);
  }
  for (const [name, paths] of groups) {
    let dict: Record<string, unknown> = {};
    let broken = false;
    for (const path of paths) {
      try {
        dict = { ...dict, ...(JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>) };
      } catch (e) {
        write(`${relative(process.cwd(), path) || path}: json: ${(e as Error).message}`);
        broken = true;
      }
    }
    if (broken) {
      missing++;
      continue;
    }
    const has = (k: string): boolean => typeof dict[k] === "string";
    // The framework ships English: an English dictionary need not repeat its keys.
    const english = /^en(-|$)/i.test(name);
    const lackUi = english ? [] : Object.keys(ui).filter((k) => !has(k));
    // A framework key used in a schema ("ui.action.edit") is one of the framework's: counted above.
    const lackOwn = [...keys.keys()].filter((k) => !has(k) && !(k in ui));
    for (const k of lackUi) write(`${name}: missing ${k} (${JSON.stringify(ui[k])})`);
    for (const k of lackOwn) write(`${name}: missing ${k} (${keys.get(k)})`);
    write(`${name}: ${schemaFiles.length} schema file(s), ${keys.size} schema key(s); ${lackUi.length} framework key(s) and ${lackOwn.length} schema key(s) missing`);
    missing += lackUi.length + lackOwn.length;
  }
  return missing ? 1 : 0;
}
