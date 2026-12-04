import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultsOf } from "../../src/components/form/defaults.ts";
import type { UiSchema } from "../../src/schema/types.ts";

test("defaults: a new record holds every default, nested objects only when they have one", () => {
  const schema = {
    type: "object",
    properties: {
      kind: { type: "string", default: "person" },
      name: { type: "string" },
      tags: { type: "array", default: ["new"] },
      address: { type: "object", properties: { country: { type: "string", default: "DE" }, city: { type: "string" } } },
      range: { type: "object", properties: { from: { type: "number" }, to: { type: "number" } } },
    },
  } as UiSchema;
  const out = defaultsOf(schema) as Record<string, unknown>;
  assert.deepEqual(out, { kind: "person", tags: ["new"], address: { country: "DE" } });
  (out["tags"] as string[]).push("x");
  assert.deepEqual(schema.properties!["tags"]!.default, ["new"], "a copy, not the schema's own");
  assert.deepEqual(defaultsOf({ type: "object", properties: { a: { type: "string" } } } as UiSchema), {});
  assert.equal(defaultsOf(undefined), undefined);
});
