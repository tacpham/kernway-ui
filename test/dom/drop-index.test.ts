import assert from "node:assert/strict";
import { test } from "node:test";
import { dropIndex, edgeScroll } from "../../src/dom/drop-index.ts";

test("drop index: how many other items lie before the dragged centre", () => {
  const others = [10, 30, 50];
  assert.equal(dropIndex(others, 0), 0);
  assert.equal(dropIndex(others, 20), 1);
  assert.equal(dropIndex(others, 30), 1);
  assert.equal(dropIndex(others, 31), 2);
  assert.equal(dropIndex(others, 99), 3);
  assert.equal(dropIndex([], 5), 0);
});

test("edge scroll: faster nearer the edge, nothing in the middle", () => {
  assert.equal(edgeScroll(500, 0, 1000), 0);
  assert.equal(edgeScroll(0, 0, 1000), -16);
  assert.equal(edgeScroll(24, 0, 1000), -8);
  assert.equal(edgeScroll(1000, 0, 1000), 16);
  assert.equal(edgeScroll(976, 0, 1000), 8);
  assert.equal(edgeScroll(-50, 0, 1000), -16);
});
