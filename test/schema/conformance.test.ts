// Runs every vector of conformance/ against validate(). The same files are what a server in another
// language must pass (conformance/README.md). Errors are compared as sets: order is free.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { validate } from "../../src/schema/validate.ts";
import { registry } from "../../conformance/registry.ts";
import type { UiError, UiSchema } from "../../src/schema/types.ts";

interface Vector { description: string; data: unknown; errors: UiError[] }
interface Group { description: string; schema: UiSchema; tests: Vector[] }

const dir = join(import.meta.dirname, "../../conformance");
const key = (e: UiError): string => JSON.stringify([e.path, e.code, e.params ?? {}]);
const files = readdirSync(dir, { withFileTypes: true }).filter((f) => f.name.endsWith(".json")).map((f) => f.name).sort();

let total = 0;
for (const file of files) {
  const groups = JSON.parse(readFileSync(join(dir, file), "utf8")) as Group[];
  for (const g of groups) {
    for (const v of g.tests) {
      total++;
      test(`${file} › ${g.description} › ${v.description}`, () => {
        const got = validate(g.schema, v.data, registry).map(key).sort();
        const want = v.errors.map(key).sort();
        assert.deepEqual(got, want);
      });
    }
  }
}

test("conformance has at least 300 vectors (roadmap W1)", () => {
  assert.ok(total >= 300, `only ${total} vectors`);
});
