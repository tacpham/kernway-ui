import { test } from "node:test";
import assert from "node:assert/strict";
import { createForm } from "../../src/form/form.ts";
import { checkSchema } from "../../src/schema/check.ts";
import type { UiRegistry, UiSchema } from "../../src/schema/types.ts";

const order: UiSchema = {
  type: "object",
  properties: {
    billing: { type: "string" },
    shipping: { type: "string", "x-ui-default": { $field: "/billing" } },
    lines: {
      type: "array",
      items: {
        type: "object",
        properties: {
          qty: { type: "integer" },
          price: { type: "number" },
          total: { type: "number", "x-ui-compute": { fn: "lineTotal", deps: ["/lines/*/qty", "/lines/*/price"] } },
        },
      },
    },
    total: { type: "number", "x-ui-compute": { fn: "orderTotal", deps: ["/lines"] } },
  },
};
const registry: UiRegistry = {
  computes: {
    lineTotal: (qty, price) => (Number(qty) || 0) * (Number(price) || 0),
    orderTotal: (lines) => (Array.isArray(lines) ? lines.reduce((n: number, l: { total?: number }) => n + (l.total ?? 0), 0) : 0),
  },
};

test("x-ui-compute: each row's total from its own row, the order's from the lines; read-only; not dirty on load", () => {
  const f = createForm({ schema: order, registry, value: { lines: [{ qty: 2, price: 5 }, { qty: 1, price: 3 }] } });
  assert.deepEqual(f.get("/lines/0/total"), 10);
  assert.deepEqual(f.get("/lines/1/total"), 3);
  assert.equal(f.get("/total"), 13);
  assert.equal(f.dirty.peek(), false, "values written on load are the record's");
  f.set("/lines/1/qty", 4);
  assert.equal(f.get("/lines/1/total"), 12);
  assert.equal(f.get("/total"), 22);
  f.array("/lines").remove(0);
  assert.equal(f.get("/total"), 12, "a removed row leaves the total");
  assert.equal(f.field("/lines/0/total").readonly.peek(), true);
  assert.equal(f.field("/total").readonly.peek(), true);
});

test("x-ui-compute: a total declared before the lines it adds still sees their new totals", () => {
  const { total, ...rest } = order.properties!;
  const first = createForm({ schema: { ...order, properties: { total: total!, ...rest } }, registry, value: { lines: [{ qty: 1, price: 2 }] } });
  first.set("/lines/0/qty", 5);
  assert.equal(first.get("/total"), 10);
});

test("x-ui-default: follows its source until edited by hand; an edited or different value stays", () => {
  const f = createForm({ schema: order, registry, value: {} });
  f.set("/billing", "1 Main St");
  assert.equal(f.get("/shipping"), "1 Main St");
  f.set("/billing", "2 Main St");
  assert.equal(f.get("/shipping"), "2 Main St", "it held the old value: it follows");
  f.set("/shipping", "Depot");
  f.set("/billing", "3 Main St");
  assert.equal(f.get("/shipping"), "Depot", "edited by hand: left alone");

  const saved = createForm({ schema: order, registry, value: { billing: "A", shipping: "B" } });
  saved.set("/billing", "C");
  assert.equal(saved.get("/shipping"), "B", "a record whose value differs keeps it");
  saved.reset({ billing: "A" });
  assert.equal(saved.get("/shipping"), "A", "an empty one is filled on reset");
});

test("x-ui-roles: hidden and read-only for a person whose every role is listed; hidden is not validated, sent unchanged", () => {
  const staff: UiSchema = {
    type: "object",
    required: ["name", "salary"],
    properties: {
      name: { type: "string" },
      salary: { type: "number", "x-ui-roles": { hidden: ["staff"] } },
      grade: { type: "string", "x-ui-roles": { readonly: ["staff", "manager"] } },
    },
  };
  const f = createForm({ schema: staff, value: { name: "Ann", grade: "B" }, roles: ["staff"] });
  assert.equal(f.field("/salary").visible.peek(), false);
  assert.equal(f.field("/grade").readonly.peek(), true);
  assert.deepEqual(f.errors.peek(), [], "a hidden required field is not checked");
  f.roles = ["staff", "hr"];
  assert.equal(f.field("/salary").visible.peek(), true, "a role not listed grants it");
  assert.equal(f.errors.peek()[0]?.path, "/salary");
  f.roles = ["manager"];
  assert.equal(f.field("/grade").readonly.peek(), true);
  f.roles = [];
  assert.equal(f.field("/grade").readonly.peek(), false, "no roles: nothing applies");

  const withSalary = createForm({ schema: staff, value: { name: "Ann", salary: 9 }, roles: ["staff"] });
  assert.equal((withSalary.output() as { salary?: number }).salary, 9, "sent back as read");
});

test("lint: `*` rows in deps, the shape of x-ui-roles", () => {
  assert.deepEqual(checkSchema(order, { registry }).map((p) => p.code), []);
  const bad: UiSchema = { type: "object", properties: { a: { type: "string", "x-ui-roles": { hide: ["x"] } }, b: { type: "number", "x-ui-compute": { fn: "lineTotal", deps: ["/c/*/d"] } } } };
  assert.deepEqual(checkSchema(bad, { registry }).map((p) => `${p.path} ${p.code}`), ["/properties/a/x-ui-roles roles", "/properties/b/x-ui-compute/deps/0 field-unknown"]);
});
