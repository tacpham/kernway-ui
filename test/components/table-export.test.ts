import { test } from "node:test";
import assert from "node:assert/strict";
import { gatherRows, guardFormula, toDelimited, toJson, UiExportTooLarge } from "../../src/components/table/table-export.ts";
import { columnsFrom } from "../../src/components/table/table-model.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const schema: UiSchema = {
  type: "object",
  properties: {
    code: { title: "Code", type: "string" },
    note: { title: "Note", type: "string" },
    total: { title: "Total", type: "number", widget: "money" },
    paid: { title: "Paid", type: "boolean" },
    status: { title: "Status", enum: ["new"], "x-ui-options": { labels: { new: "Neu" } } },
    on: { title: "On", type: "string", format: "date" },
  },
};
const cols = columnsFrom(schema);
const rows = [
  { code: "A-1", note: 'say "hi", ok', total: 1234.5, paid: true, status: "new", on: "2026-01-02" },
  { code: "=1+1", note: "two\nlines", total: 0, paid: false, status: "new", on: null },
];

test("guardFormula quotes what a spreadsheet would run", () => {
  assert.equal(guardFormula("=SUM(A1)"), "'=SUM(A1)");
  assert.equal(guardFormula("-5"), "'-5");
  assert.equal(guardFormula("@x"), "'@x");
  assert.equal(guardFormula("plain"), "plain");
});

test("CSV: BOM, quoting, numbers as numbers, labels, guarded formulas", () => {
  const csv = toDelimited(rows, cols, ",");
  assert.ok(csv.startsWith("﻿Code,Note,Total,Paid,Status,On\r\n"));
  const lines = csv.slice(1).split("\r\n");
  assert.equal(lines[1], 'A-1,"say ""hi"", ok",1234.5,true,Neu,2026-01-02');
  assert.equal(lines[2], "'=1+1,\"two\nlines\",0,false,Neu,");
});

test("TSV has no BOM and keeps each row on one line", () => {
  const tsv = toDelimited(rows, cols, "\t");
  assert.equal(tsv.split("\r\n")[2], "'=1+1\ttwo lines\t0\tfalse\tNeu\t");
  assert.ok(!tsv.startsWith("﻿"));
});

test("JSON keeps the raw values of the columns shown", () => {
  const data = JSON.parse(toJson(rows, cols.slice(0, 3))) as unknown[];
  assert.deepEqual(data[0], { code: "A-1", note: 'say "hi", ok', total: 1234.5 });
});

test("gatherRows reads every matching row, or just the selected ones, and stops at the limit", async () => {
  const items = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, code: `R${i + 1}` }));
  const a = new UiMemoryAdapter({ r: items });
  const list = (q: Parameters<typeof a.list>[1]) => a.list("r", q);
  const key = (r: Record<string, unknown>) => r["id"] as number;
  assert.equal((await gatherRows(list, {}, null, key, { chunk: 5 })).length, 23);
  const picked = await gatherRows(list, {}, { ids: [3, "7", 22] }, key, { chunk: 5 });
  assert.deepEqual(picked.map(key), [3, 7, 22]);
  const allBut = await gatherRows(list, {}, { all: true, except: [1, 2] }, key, { chunk: 10 });
  assert.equal(allBut.length, 21);
  await assert.rejects(gatherRows(list, {}, null, key, { chunk: 5, limit: 10 }), UiExportTooLarge);
  await assert.rejects(gatherRows(list, {}, null, key, { total: 23, limit: 10 }), UiExportTooLarge);
  // All matching but some, too many: known from the total, before any read, and counted without them.
  let reads = 0;
  const counted = (q: Parameters<typeof a.list>[1]) => (reads++, a.list("r", q));
  await assert.rejects(gatherRows(counted, {}, { all: true, except: [1, 2] }, key, { total: 23, limit: 10 }), (e: unknown) => e instanceof UiExportTooLarge && e.count === 21);
  assert.equal(reads, 0);
  assert.equal((await gatherRows(counted, {}, { all: true, except: [1, 2] }, key, { total: 23, limit: 30, chunk: 10 })).length, 21, "few enough: read");
});
