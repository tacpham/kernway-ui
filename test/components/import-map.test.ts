import { test } from "node:test";
import assert from "node:assert/strict";
import { coerceCell, decimalMark, guessMapping, importFields, importRows, mappingTemplate, parseNumber, unmappedRequired } from "../../src/components/import/import-map.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const schema: UiSchema = {
  type: "object",
  required: ["code", "name"],
  properties: {
    id: { type: "integer", readOnly: true },
    code: { type: "string", title: "Customer code", maxLength: 6 },
    name: { type: "string", title: "Name" },
    kind: { type: "string", enum: ["person", "company"], "x-ui-options": { labels: { person: "Person", company: "Company" } } },
    creditLimit: { type: "number", title: "Credit limit", minimum: 0 },
    vip: { type: "boolean", title: "VIP" },
    since: { type: "string", format: "date" },
    address: { type: "object", properties: {} },
  },
} as UiSchema;

test("import fields: plain, not read-only; required marked", () => {
  assert.deepEqual(importFields(schema).map((f) => `${f.field}${f.required ? "*" : ""}`), ["code*", "name*", "kind", "creditLimit", "vip", "since"]);
});

test("mapping: by name or title, then partly; a field once; a template first", () => {
  const fields = importFields(schema);
  const headers = ["CODE", "Customer name", "Credit-Limit (EUR)", "Kind", "Notes", "name"];
  const m = guessMapping(headers, fields);
  assert.deepEqual(m, ["code", null, "creditLimit", "kind", null, "name"]);
  const template = mappingTemplate(headers, ["code", "name", "creditLimit", "kind", null, null]);
  assert.deepEqual(guessMapping(["customer NAME", "code"], fields, template), ["name", "code"]);
  assert.deepEqual(unmappedRequired(fields, [null, "code"]).map((f) => f.field), ["name"]);
});

test("numbers: either decimal mark, grouping, spaces", () => {
  const cases: [string, number][] = [["1.234,5", 1234.5], ["1,234.5", 1234.5], ["1,234", 1234], ["1,5", 1.5], ["1.234.567", 1234567], ["12 345,6", 12345.6], ["-3e2", -300], ["1'234", 1234]];
  for (const [text, n] of cases) assert.equal(parseNumber(text), n, text);
  for (const bad of ["", "abc", "1,2,3.4.5", "12x"]) assert.ok(Number.isNaN(parseNumber(bad)), bad);
  assert.deepEqual(["25.000", "1.500,00"].map((t) => parseNumber(t, decimalMark(["25.000", "1.500,00"]))), [25000, 1500]);
  assert.deepEqual(["25,000", "12.5"].map((t) => parseNumber(t, decimalMark(["25,000", "12.5"]))), [25000, 12.5]);
  assert.equal(decimalMark(["1.000", "2.000.000"]), null);
});

test("cells: to the field's type; unreadable text kept for the schema to report", () => {
  const p = schema.properties!;
  assert.equal(coerceCell("Company", p["kind"]!), "company");
  assert.equal(coerceCell(" 1.500,25 ", p["creditLimit"]!), 1500.25);
  assert.equal(coerceCell("lots", p["creditLimit"]!), "lots");
  assert.deepEqual(["yes", "N", "X", "Ja", true].map((c) => coerceCell(c, p["vip"]!, ["Ja", "Nein"])), [true, false, true, true, true]);
  assert.equal(coerceCell("2024-03-01T10:00:00", p["since"]!), "2024-03-01");
  assert.equal(coerceCell(42, p["code"]!), "42");
  assert.equal(coerceCell("  ", p["code"]!), undefined);
});

test("rows: records of the mapped fields, with the schema's errors per field", () => {
  const rows = importRows(schema, { headers: ["Code", "Name", "Limit", "VIP"], rows: [["C1", "Ann", "100", "yes"], ["TOO-LONG", null, "-5", "maybe"]] }, ["code", "name", "creditLimit", "vip"]);
  assert.deepEqual(rows[0], { record: { code: "C1", name: "Ann", creditLimit: 100, vip: true }, errors: [] });
  assert.deepEqual(rows[1]!.record, { code: "TOO-LONG", creditLimit: -5, vip: "maybe" });
  assert.deepEqual(rows[1]!.errors.map((e) => `${e.path} ${e.code}`).sort(), ["/code maxLength", "/creditLimit minimum", "/name required", "/vip type"]);
  const de = importRows(schema, { headers: ["Code", "Name", "Limit"], rows: [["C1", "Ann", "1.500,00"], ["C2", "Bo", "25.000"]] }, ["code", "name", "creditLimit"]);
  assert.deepEqual(de.map((r) => r.record["creditLimit"]), [1500, 25000], "the column's decimal mark");
});
