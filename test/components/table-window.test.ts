import { test } from "node:test";
import assert from "node:assert/strict";
import { rowWindow, scrollToRow, UiBlockCache } from "../../src/components/table/table-window.ts";

test("rowWindow: rows at a scroll position, plain heights", () => {
  const w = rowWindow(4000, 400, 40, 1000);
  assert.equal(w.height, 40_000);
  assert.deepEqual([w.start, w.count], [95, 21], "row 100 at the top: 11 rows in view, 5 of overscan each side");
  assert.equal(w.before, 95 * 40);
  assert.equal(w.before + w.count * 40 + w.after, w.height);
});

test("rowWindow: the top and the end", () => {
  const top = rowWindow(0, 400, 40, 1000);
  assert.deepEqual([top.start, top.before], [0, 0]);
  const end = rowWindow(1e9, 400, 40, 1000);
  assert.equal(end.start + end.count, 1000, "the last row is drawn");
  assert.equal(end.after, 0);
});

test("rowWindow: a million rows squeeze into the height limit, and the scrollbar reaches every row", () => {
  const total = 1_000_000;
  const w = rowWindow(0, 600, 40, total, 5, 8_000_000);
  assert.equal(w.height, 8_000_000);
  const end = rowWindow(8_000_000 - 600, 600, 40, total, 5, 8_000_000);
  assert.equal(end.start + end.count, total);
  assert.equal(end.after, 0);
  // 90% down the scrollbar shows row ~900,000, drawn where the viewport is.
  const at = 0.9 * (8_000_000 - 600);
  const mid = rowWindow(at, 600, 40, total, 5, 8_000_000);
  const first = mid.start + 5;
  assert.ok(Math.abs(first - 900_000) < 20, `first row ${first}`);
  assert.ok(mid.before <= at && at <= mid.before + mid.count * 40, "the drawn rows cover the viewport's top");
});

test("rowWindow: no rows", () => {
  assert.deepEqual(rowWindow(0, 400, 40, 0), { start: 0, count: 0, before: 0, after: 0, height: 0 });
});

test("UiBlockCache: rows by index, missing blocks with a buffer, least recently used dropped", () => {
  const c = new UiBlockCache<number>(10, 3);
  assert.deepEqual(c.missing(25, 35, 100), [1, 2, 3, 4]);
  c.put(2, Array.from({ length: 10 }, (_, i) => 20 + i));
  c.put(3, Array.from({ length: 10 }, (_, i) => 30 + i));
  assert.equal(c.row(27), 27);
  assert.equal(c.row(45), undefined);
  assert.deepEqual(c.missing(25, 35, 100), [1, 4]);
  assert.deepEqual(c.missing(0, 5, 100), [0, 1], "no block before the first");
  assert.deepEqual(c.missing(95, 100, 100).filter((b) => b > 9), [], "none past the last");
  c.row(20); // block 2 used last
  c.put(5, []);
  c.put(6, []);
  assert.equal(c.blocks, 3);
  assert.ok(c.has(2) && !c.has(3), "block 3, least recently used, went first");
});

test("scrollToRow: least movement, the same mapping as rowWindow", () => {
  assert.equal(scrollToRow(0, 3, 400, 40, 100), 0, "already in view");
  assert.equal(scrollToRow(0, 20, 400, 40, 100), 440, "below: to the bottom edge");
  assert.equal(scrollToRow(1000, 2, 400, 40, 100), 80, "above: to the top edge");
  // A million rows, squeezed: the row the position shows is the one asked for.
  const at = scrollToRow(0, 999_999, 400, 40, 1_000_000);
  const w = rowWindow(at, 400, 40, 1_000_000);
  assert.ok(w.start + w.count === 1_000_000, "the last row is drawn");
  const mid = scrollToRow(0, 500_000, 400, 40, 1_000_000);
  const m = rowWindow(mid, 400, 40, 1_000_000);
  assert.ok(m.start <= 500_000 && 500_000 < m.start + m.count);
  assert.equal(scrollToRow(5, 0, 400, 40, 5), 0, "fits: no scroll");
});
