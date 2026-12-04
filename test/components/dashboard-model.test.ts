import assert from "node:assert/strict";
import { test } from "node:test";
import { merge, move, step, update, type UiTileLayout } from "../../src/components/dashboard/dashboard-model.ts";

const declared: UiTileLayout[] = [
  { id: "sales", span: 8, rows: 2 },
  { id: "orders", span: 4, rows: 1 },
  { id: "stock", span: 4, rows: 1 },
];

test("merge: saved order and sizes, new tiles after, gone ones dropped, sizes kept in the grid", () => {
  const out = merge(declared, [{ id: "stock", span: 20, rows: 9, hidden: true }, { id: "gone", span: 2, rows: 1 }, { id: "sales", span: 6, rows: 2 }, { id: "sales", span: 1, rows: 1 }], 12);
  assert.deepEqual(out, [{ id: "stock", span: 12, rows: 6, hidden: true }, { id: "sales", span: 6, rows: 2 }, { id: "orders", span: 4, rows: 1 }]);
  assert.deepEqual(merge(declared, null, 12), declared);
  assert.deepEqual(merge(declared, "junk" as never, 4)[0], { id: "sales", span: 4, rows: 2 });
});

test("move, step over hidden tiles, update", () => {
  assert.deepEqual(move(declared, "stock", 0).map((t) => t.id), ["stock", "sales", "orders"]);
  const withHidden = update(declared, "orders", { hidden: true }, 12);
  assert.deepEqual(step(withHidden, "stock", -1).map((t) => t.id), ["stock", "sales", "orders"]);
  assert.deepEqual(step(withHidden, "sales", 1).map((t) => t.id), ["orders", "stock", "sales"]);
  assert.deepEqual(step(declared, "sales", -1), declared);
  assert.deepEqual(update(declared, "sales", { span: 0 }, 12)[0], { id: "sales", span: 1, rows: 2 });
});
