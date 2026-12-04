import assert from "node:assert/strict";
import { test } from "node:test";
import { detectKind, fromSchema, keyFrom, newField, problems, toSchema, type UiDesign } from "../../src/components/designer/designer-model.ts";
import type { UiSchema } from "../../src/schema/types.ts";

test("keyFrom: camel case, accents dropped, not taken", () => {
  assert.equal(keyFrom("Phone number"), "phoneNumber");
  assert.equal(keyFrom("Café opening"), "cafeOpening");
  assert.equal(keyFrom("2nd line"), "f2ndLine");
  assert.equal(keyFrom("!!!"), "field");
  assert.equal(keyFrom("Name", ["name", "name2"]), "name3");
});

test("toSchema: kinds, required, limits, options with labels, a condition", () => {
  const d: UiDesign = {
    title: "Sign up",
    fields: [
      { key: "name", kind: "text", title: "Name", required: true, min: 2 },
      { key: "kind", kind: "choice", title: "Kind", options: [{ value: "person", label: "Myself" }, { value: "company", label: "company" }] },
      { key: "company", kind: "text", title: "Company", visibleWhen: { field: "kind", eq: "company" } },
      { key: "tags", kind: "choices", title: "Tags", options: [{ value: "a", label: "A" }], max: 3 },
      { key: "score", kind: "rating", title: "Score" },
    ],
  };
  assert.deepEqual(toSchema(d), {
    type: "object",
    title: "Sign up",
    required: ["name"],
    properties: {
      name: { type: "string", title: "Name", minLength: 2 },
      kind: { type: "string", enum: ["person", "company"], title: "Kind", "x-ui-options": { labels: { person: "Myself" } } },
      company: { type: "string", title: "Company", "x-ui-visibleWhen": { $field: "/kind", eq: "company" } },
      tags: { type: "array", items: { type: "string", enum: ["a"] }, uniqueItems: true, title: "Tags", maxItems: 3, "x-ui-options": { labels: { a: "A" } } },
      score: { type: "integer", widget: "rating", minimum: 1, maximum: 5, title: "Score" },
    },
  });
});

test("fromSchema then toSchema keeps every keyword, the ones not edited too", () => {
  const schema = {
    type: "object",
    title: "Order",
    "x-ui-steps": [{ title: "One", fields: ["code"] }],
    required: ["code", "total"],
    properties: {
      code: { type: "string", title: "Code", pattern: "^[A-Z]+$", maxLength: 8, "x-ui-unique": true },
      total: { type: "number", widget: "money", title: "Total", minimum: 0, "x-ui-options": { currency: "EUR" } },
      status: { type: "string", title: "Status", enum: ["new", "paid"], "x-ui-options": { labels: { new: "New" }, columns: 2 } },
      customer: { type: "integer", title: "Customer", "x-ui-options": { resource: "customers" } },
      lines: { type: "array", title: "Lines", items: { type: "object", properties: { qty: { type: "integer" } } } },
      when: { type: "string", format: "date", "x-ui-visibleWhen": { $field: "/status", in: ["paid"] } },
    },
  } as unknown as UiSchema;
  const d = fromSchema(schema);
  assert.deepEqual(d.fields.map((f) => f.kind), ["text", "money", "choice", "integer", "custom", "date"]);
  assert.deepEqual(d.fields[2]!.options, [{ value: "new", label: "New" }, { value: "paid", label: "paid" }]);
  assert.equal(d.fields[0]!.max, 8);
  assert.deepEqual(toSchema(d), schema);
  assert.equal(detectKind({ type: "string", format: "uuid" } as UiSchema), "custom");
});

test("newField and problems", () => {
  const f = newField("choice", "Size", ["size"]);
  assert.equal(f.key, "size2");
  assert.equal(f.options?.length, 2);
  const d: UiDesign = {
    fields: [
      { key: "a", kind: "text", title: "A", min: 5, max: 2 },
      { key: "a", kind: "text", title: "A again" },
      { key: "1x", kind: "text", title: "Bad" },
      { key: "c", kind: "choice", title: "C", options: [] },
      { key: "d", kind: "text", title: "D", visibleWhen: { field: "nope", eq: 1 } },
    ],
  };
  assert.deepEqual(problems(d).map((p) => `${p.key}:${p.code}`), ["a:range", "a:duplicate", "1x:key", "c:options", "d:when"]);
});
