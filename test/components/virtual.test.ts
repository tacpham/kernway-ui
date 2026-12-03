import assert from "node:assert/strict";
import { test } from "node:test";
import { UiRowHeights } from "../../src/components/list/virtual.ts";

test("estimated rows: offsets, total and the row at a position", () => {
  const h = new UiRowHeights(100, 20);
  assert.equal(h.total, 2000);
  assert.equal(h.offset(0), 0);
  assert.equal(h.offset(10), 200);
  assert.equal(h.indexAt(0), 0);
  assert.equal(h.indexAt(19.9), 0);
  assert.equal(h.indexAt(20), 1);
  assert.equal(h.indexAt(1999), 99);
  assert.equal(h.indexAt(5000), 99);
  assert.equal(h.indexAt(-5), 0);
});

test("measured heights move the rows after them", () => {
  const h = new UiRowHeights(10, 20);
  assert.equal(h.set(2, 50), 30);
  assert.equal(h.set(2, 50), 0);
  assert.equal(h.offset(2), 40);
  assert.equal(h.offset(3), 90);
  assert.equal(h.total, 230);
  assert.equal(h.indexAt(89), 2);
  assert.equal(h.indexAt(90), 3);
  assert.equal(h.set(-1, 10) + h.set(10, 10), 0);
});

test("range adds overscan and stays inside the list", () => {
  const h = new UiRowHeights(1000, 10);
  assert.deepEqual(h.range(0, 100, 2), { start: 0, end: 13 });
  assert.deepEqual(h.range(5000, 100, 2), { start: 498, end: 513 });
  assert.deepEqual(h.range(9990, 100, 2), { start: 997, end: 1000 });
  assert.deepEqual(new UiRowHeights(0, 10).range(0, 100), { start: 0, end: 0 });
});

test("resize keeps known heights and a million rows stay fast", () => {
  const h = new UiRowHeights(3, 10);
  h.set(1, 30);
  h.resize(5);
  assert.equal(h.total, 70);
  h.resize(1);
  assert.equal(h.total, 10);
  const big = new UiRowHeights(1_000_000, 32);
  const t0 = performance.now();
  for (let i = 0; i < 10_000; i++) big.set((i * 7919) % 1_000_000, 40);
  const mid = big.indexAt(big.total / 2);
  assert.ok(mid > 0 && mid < 1_000_000);
  assert.equal(big.total, 1_000_000 * 32 + 10_000 * 8);
  assert.ok(performance.now() - t0 < 500);
});
