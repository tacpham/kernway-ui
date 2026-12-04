import assert from "node:assert/strict";
import { test } from "node:test";
import { cellKey, keyOf, largest, parseValue, pivotFrom, pivotQueries } from "../../src/components/pivot/pivot-model.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

const rows = [
  { id: 1, region: "North", on: "2026-01-05", total: 10 },
  { id: 2, region: "North", on: "2026-02-05", total: 30 },
  { id: 3, region: "South", on: "2026-01-20", total: 5 },
  { id: 4, region: null, on: "2026-02-01", total: 7 },
  { id: 5, region: "South", on: "2026-01-21", total: 15 },
];

test("pivot: cells, row and column totals and the grand total come from the server", async () => {
  const db = new UiMemoryAdapter({ sales: rows });
  const value = parseValue("total:avg");
  const [a, b, c] = pivotQueries({ field: "region" }, { field: "on", bucket: "month" }, value);
  assert.equal(a.limit, 0);
  const p = pivotFrom(await db.list("sales", a), await db.list("sales", b), await db.list("sales", c), value);
  assert.deepEqual(p.rows, [null, "North", "South"]);
  assert.deepEqual(p.columns, ["2026-01", "2026-02"]);
  assert.equal(p.cells.get(cellKey("South", "2026-01")), 10);
  assert.equal(p.cells.get(cellKey("South", "2026-02")), undefined);
  assert.equal(p.rowTotals.get(keyOf("North")), 20);
  assert.equal(p.columnTotals.get(keyOf("2026-01")), 10);
  assert.equal(p.total, 13.4);
  assert.equal(largest(p), 30);
});

test("pivot: count is the row count on the row key", () => {
  assert.deepEqual(parseValue("count"), { field: "id", op: "count" });
  assert.deepEqual(parseValue("count", "code"), { field: "code", op: "count" });
  assert.deepEqual(parseValue("total"), { field: "total", op: "sum" });
});
