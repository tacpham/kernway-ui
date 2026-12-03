#!/usr/bin/env node
// kernway-ui lint: checks schema files (*.schema.json) with the meta-validator.
//   node src/cli/lint.ts [folder or file ...]        (default: the current folder)
// Prints `file:pointer: code: message` per problem; exits 1 when there is any.
// Named functions are not checked here (the app registers them at run time); only their shape.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { checkSchema } from "../schema/check.ts";

function files(path: string): string[] {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".") && e.name !== "node_modules")
    .flatMap((e) => (e.isDirectory() ? files(join(path, e.name)) : e.name.endsWith(".schema.json") ? [join(path, e.name)] : []));
}

const targets = process.argv.slice(2);
const list = (targets.length ? targets : ["."]).flatMap(files).sort();
let count = 0;
for (const file of list) {
  const name = relative(process.cwd(), file) || file;
  let schema: unknown;
  try {
    schema = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    process.stdout.write(`${name}: json: ${(e as Error).message}\n`);
    count++;
    continue;
  }
  for (const p of checkSchema(schema)) {
    process.stdout.write(`${name}:${p.path || "/"}: ${p.code}: ${p.message}\n`);
    count++;
  }
}
process.stdout.write(`kernway-ui lint: ${list.length} schema file(s), ${count} problem(s)\n`);
if (count > 0) process.exitCode = 1;
