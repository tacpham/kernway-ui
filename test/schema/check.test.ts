import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSchema } from "../../src/schema/check.ts";
import { registry } from "../../conformance/registry.ts";

const codes = (s: unknown, opts = {}): string[] => checkSchema(s, opts).map((p) => `${p.path} ${p.code}`);

test("a well-formed schema has no problems", () => {
  const schema = {
    type: "object",
    required: ["province"],
    $defs: { code: { type: "string", pattern: "^C-" } },
    properties: {
      province: { widget: "select", "x-ui-options": { resource: "provinces" } },
      district: { widget: "select", "x-ui-options": { resource: "districts", filter: { provinceId: { $field: "/province" } } } },
      type: { enum: ["person", "company"] },
      taxId: { type: "string", "x-ui-requiredWhen": { $field: "/type", eq: "company" }, "x-ui-validate": "even" },
      code: { $ref: "#/$defs/code", "x-ui-asyncValidate": { fn: "even", debounce: 400 } },
      start: { type: "string", format: "date" },
      period: { "x-ui-range": { min: { $field: "/start" }, maxSpanDays: 92, openEnded: false } },
      lines: { type: "array", minItems: 1, items: { type: "object", properties: { qty: { type: "integer", minimum: 1 } } } },
      vip: { type: "boolean", "x-ui-visibleWhen": { fn: "isCompany" } },
    },
  };
  assert.deepEqual(codes(schema, { registry }), []);
});

test("typos in keywords are caught, with a suggestion", () => {
  const p = checkSchema({ type: "object", properties: { a: { "x-ui-visibelWhen": { $field: "/b", eq: 1 }, maxLenght: 3 } } });
  assert.deepEqual(p.map((x) => x.code), ["unknown-keyword", "unknown-keyword"]);
  assert.match(p[0]?.message ?? "", /did you mean "x-ui-visibleWhen"/);
  assert.match(p[1]?.message ?? "", /did you mean "maxLength"/);
  assert.deepEqual(codes({ "x-ui-mine": 1 }, { keywords: ["x-ui-mine"] }), [], "an app adds its own keywords");
});

test("$field must name a field of the schema", () => {
  const schema = (ref: string) => ({ type: "object", properties: { a: { type: "string" }, lines: { type: "array", items: { type: "object", properties: { q: {} } } }, b: { "x-ui-visibleWhen": { $field: ref, eq: 1 } } } });
  assert.deepEqual(codes(schema("/a")), []);
  assert.deepEqual(codes(schema("/lines/0/q")), []);
  assert.deepEqual(codes(schema("/nope")), ["/properties/b/x-ui-visibleWhen/$field field-unknown"]);
  assert.deepEqual(codes(schema("a")), ["/properties/b/x-ui-visibleWhen/$field field-unknown"], "not a pointer");
  assert.deepEqual(codes({ properties: { a: {}, b: { "x-ui-default": { $field: "/c" } } } }), ["/properties/b/x-ui-default/$field field-unknown"]);
});

test("a condition has exactly one comparison on one field, or a fn", () => {
  const c = (cond: unknown) => codes({ properties: { a: {}, b: { "x-ui-readonlyWhen": cond } } });
  assert.deepEqual(c({ $field: "/a", eq: 1, ne: 2 }), ["/properties/b/x-ui-readonlyWhen condition"]);
  assert.deepEqual(c({ $field: "/a" }), ["/properties/b/x-ui-readonlyWhen condition"]);
  assert.deepEqual(c({ $field: "/a", like: "x" }), ["/properties/b/x-ui-readonlyWhen/like condition", "/properties/b/x-ui-readonlyWhen condition"]);
  assert.deepEqual(c({ $field: "/a", in: "x" }), ["/properties/b/x-ui-readonlyWhen/in condition"]);
  assert.deepEqual(c({ $field: "/a", empty: "yes" }), ["/properties/b/x-ui-readonlyWhen/empty condition"]);
  assert.deepEqual(c({ $field: "/a", gt: [1] }), ["/properties/b/x-ui-readonlyWhen/gt condition"]);
  assert.deepEqual(c({ eq: 1 }), ["/properties/b/x-ui-readonlyWhen condition"]);
  assert.deepEqual(c("a == 1"), ["/properties/b/x-ui-readonlyWhen condition"], "no expressions");
  assert.deepEqual(c({ fn: "isCompany", $field: "/a" }), ["/properties/b/x-ui-readonlyWhen condition"]);
});

test("named functions must be registered when the registry is given", () => {
  const s = { type: "object", properties: { a: { "x-ui-validate": "nope", "x-ui-visibleWhen": { fn: "nope" } }, t: { "x-ui-compute": { fn: "sum", deps: ["/a", "/zz"] } } } };
  assert.deepEqual(codes(s), ["/properties/t/x-ui-compute/deps/1 field-unknown"], "without a registry only shapes are checked");
  assert.deepEqual(codes(s, { registry }), [
    "/properties/a/x-ui-visibleWhen/fn fn-unknown",
    "/properties/a/x-ui-validate fn-unknown",
    "/properties/t/x-ui-compute/fn fn-unknown",
    "/properties/t/x-ui-compute/deps/1 field-unknown",
  ]);
  assert.deepEqual(codes({ properties: { a: {} }, "x-ui-validate": { fn: "even", fields: ["/a", "/b"] } }, { registry }), ["/x-ui-validate/fields/1 field-unknown"]);
  assert.deepEqual(codes({ "x-ui-validate": 5 }), ["/x-ui-validate fn-name"]);
  assert.deepEqual(codes({ "x-ui-validate": "" }), ["/x-ui-validate fn-name"]);
  assert.deepEqual(codes({ "x-ui-asyncValidate": { fn: "even", debounce: -1 } }), ["/x-ui-asyncValidate/debounce count"]);
  assert.deepEqual(codes({ "x-ui-asyncValidate": "even" }), ["/x-ui-asyncValidate fn-name"]);
  assert.deepEqual(codes({ "x-ui-compute": "sum" }), ["/x-ui-compute fn-name"]);
  assert.deepEqual(codes({ "x-ui-compute": { fn: "sum" } }), ["/x-ui-compute/deps fields"]);
  assert.deepEqual(codes({ "x-ui-validate": { fn: "even", fields: "/a" } }), ["/x-ui-validate/fields fields"]);
});

test("keyword values are checked", () => {
  assert.deepEqual(codes({ type: "text" }), ["/type type"]);
  assert.deepEqual(codes({ type: [] }), ["/type type"]);
  assert.deepEqual(codes({ enum: [] }), ["/enum enum"]);
  assert.deepEqual(codes({ minLength: -1, maxItems: 1.5 }), ["/minLength count", "/maxItems count"]);
  assert.deepEqual(codes({ minimum: "1" }), ["/minimum number"]);
  assert.deepEqual(codes({ minimum: 5, maximum: 1 }), ["/minimum range"]);
  assert.deepEqual(codes({ multipleOf: 0 }), ["/multipleOf number"]);
  assert.deepEqual(codes({ pattern: "([a-z" }), ["/pattern pattern"]);
  assert.deepEqual(codes({ pattern: 5 }), ["/pattern pattern"]);
  assert.deepEqual(codes({ format: "phone" }), ["/format format"]);
  assert.deepEqual(codes({ $ref: "#/$defs/missing" }), ["/$ref ref"]);
  assert.deepEqual(codes({ $ref: "other.json#/x" }), ["/$ref ref"]);
  assert.deepEqual(codes({ properties: [] }), ["/properties schema"]);
  assert.deepEqual(codes({ properties: { a: 5 } }), ["/properties/a schema"]);
  assert.deepEqual(codes({ properties: { a: true } }), [], "true is a schema");
  assert.deepEqual(codes({ properties: { a: {} }, required: ["a", "b"] }), ["/required/1 required"]);
  assert.deepEqual(codes({ required: "a" }), ["/required required"]);
  assert.deepEqual(codes({ additionalProperties: { type: "nope" } }), ["/additionalProperties/type type"]);
  assert.deepEqual(codes({ items: { minItems: -2 } }), ["/items/minItems count"]);
  assert.deepEqual(codes({ $defs: [] }), ["/$defs schema"]);
  assert.deepEqual(codes({ $defs: { a: { type: 1 } } }), ["/$defs/a/type type"]);
  assert.deepEqual(codes({ properties: { "a/b": { type: 1 } } }), ["/properties/a~1b/type type"]);
  assert.deepEqual(codes(5), [" schema"], "the root itself (path \"\")");
});

test("x-ui-range is checked", () => {
  assert.deepEqual(codes({ "x-ui-range": 1 }), ["/x-ui-range range"]);
  assert.deepEqual(codes({ "x-ui-range": { maxSpanDays: 0, openEnded: "yes", min: 5 } }), [
    "/x-ui-range/maxSpanDays range",
    "/x-ui-range/openEnded range",
    "/x-ui-range/min range",
  ]);
  assert.deepEqual(codes({ "x-ui-range": { max: { $field: "/end" } } }), ["/x-ui-range/max/$field field-unknown"]);
});

test("x-ui-tabs: tabs name properties that exist", () => {
  const ok = checkSchema({ type: "object", properties: { a: {}, b: {} }, "x-ui-tabs": [{ title: "One", fields: ["a"] }, { title: "Two", fields: ["b"] }] });
  assert.deepEqual(ok, []);
  const bad = checkSchema({ type: "object", properties: { a: {} }, "x-ui-tabs": [{ title: "One", fields: ["a", "zz"] }, { fields: [] }] });
  assert.deepEqual(bad.map((p) => [p.path, p.code]), [["/x-ui-tabs/0/fields/1", "field-unknown"], ["/x-ui-tabs/1", "tabs"]]);
  assert.deepEqual(checkSchema({ "x-ui-tabs": 3 }).map((p) => p.code), ["tabs"]);
});

test("x-ui-steps: fields exist, conditions are checked, the first step is always taken", () => {
  const props = { a: {}, b: {} };
  assert.deepEqual(checkSchema({ type: "object", properties: props, "x-ui-steps": [{ title: "One", fields: ["a"] }, { title: "Two", fields: ["b"], visibleWhen: { $field: "/a", eq: 1 } }] }), []);
  const bad = checkSchema({
    type: "object",
    properties: props,
    "x-ui-steps": [{ title: "One", fields: ["zz"], visibleWhen: { $field: "/a", eq: 1 } }, { title: "Two", fields: ["b"], visibleWhen: { $field: "a", eq: 1 } }, { fields: [] }],
  });
  assert.deepEqual(bad.map((p) => [p.path, p.code]).slice(0, 2), [["/x-ui-steps/0/fields/0", "field-unknown"], ["/x-ui-steps/0/visibleWhen", "steps"]]);
  assert.ok(bad.some((p) => p.path.startsWith("/x-ui-steps/1/visibleWhen")), "a bad condition is reported");
  assert.ok(bad.some((p) => p.path === "/x-ui-steps/2" && p.code === "steps"));
  assert.deepEqual(checkSchema({ type: "object", properties: props, "x-ui-tabs": [{ title: "T", fields: ["a"] }], "x-ui-steps": [{ title: "S", fields: ["a"] }] }).map((p) => p.code), ["steps"]);
});

test("x-ui-disabledDates is the name of a dates function", () => {
  assert.deepEqual(checkSchema({ type: "string", format: "date", "x-ui-disabledDates": "holidays" }), []);
  assert.deepEqual(checkSchema({ type: "string", format: "date", "x-ui-disabledDates": ["2026-12-25"] }).map((p) => p.code), ["disabled-dates"]);
});

test("x-ui-tabs groups: cols, titles, fields and inner groups are checked", () => {
  const ok = checkSchema({
    type: "object",
    properties: { a: {}, b: {}, c: {} },
    "x-ui-tabs": [{ title: "Pay", groups: [{ cols: 4, fields: ["a"] }, { title: "Commission", groups: [{ fields: ["b"], width: 2 }, { fields: ["c"], width: 1 }] }] }],
  });
  assert.deepEqual(ok, []);
  const bad = checkSchema({
    type: "object",
    properties: { a: {} },
    "x-ui-tabs": [{ title: "Pay", groups: [{ cols: 0, fields: ["a"] }, { title: 3 }, { title: "C", groups: [{ fields: ["zz"] }, { width: "wide" }] }, "x"] }, { title: "Empty" }],
  });
  assert.deepEqual(bad.map((p) => [p.path, p.code]), [
    ["/x-ui-tabs/0/groups/0", "tabs"],
    ["/x-ui-tabs/0/groups/1", "tabs"],
    ["/x-ui-tabs/0/groups/2/groups/0/fields/0", "field-unknown"],
    ["/x-ui-tabs/0/groups/2/groups/1", "tabs"],
    ["/x-ui-tabs/0/groups/3", "tabs"],
    ["/x-ui-tabs/1", "tabs"],
  ]);
});
