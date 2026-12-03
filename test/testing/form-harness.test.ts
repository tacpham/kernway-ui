import { test } from "node:test";
import assert from "node:assert/strict";
import { formHarness, memoryAdapter } from "../../src/testing/index.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const order: UiSchema = {
  type: "object",
  required: ["customer", "lines"],
  properties: {
    customer: { type: "string", minLength: 2 },
    delivery: { type: "boolean" },
    address: { type: "string", "x-ui-requiredWhen": { $field: "/delivery", eq: true }, "x-ui-visibleWhen": { $field: "/delivery", eq: true } },
    lines: { type: "array", minItems: 1, items: { type: "object", properties: { qty: { type: "integer", minimum: 1 } } } },
  },
};

test("testing: formHarness drives a schema's form in Node, with readable failures", async () => {
  const f = formHarness(order, { value: { lines: [] } });
  f.expectError("/customer", "required");
  f.expectError("/lines", "minItems");
  assert.throws(() => f.expectNoError(), /expected no error; errors: \/customer required, \/lines minItems/);
  assert.throws(() => f.expectError("/customer", "minLength"), /expected error minLength at \/customer; errors: /);

  f.set("/customer", "Ann");
  f.set("/lines", [{ qty: 2 }]);
  assert.equal(f.visible("/address"), false);
  f.set("/delivery", true);
  assert.equal(f.required("/address"), true);
  assert.deepEqual(f.step(["/address"]).map((e) => e.code), ["required"]);
  assert.equal((await f.submit()).ok, false);
  f.set("/delivery", false);
  f.expectNoError();
  const r = await f.submit((data) => ({ ...(data as object), id: 1 }));
  assert.equal(r.ok, true);
  assert.deepEqual(f.output(), { customer: "Ann", delivery: false, lines: [{ qty: 2 }], id: 1 });
});

test("testing: memoryAdapter is a seeded in-memory backend", async () => {
  const db = memoryAdapter({ customers: [{ id: 1, name: "Ann", version: 1 }] });
  assert.equal((await db.get("customers", 1))["name"], "Ann");
});
