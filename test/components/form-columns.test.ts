import { test } from "node:test";
import assert from "node:assert/strict";
import { columnsAt } from "../../src/components/form/form-columns.ts";

test("x-ui-layout.cols: by step, or the default steps up to a number", () => {
  const cols = { xs: 1, md: 2, xl: 4 };
  assert.deepEqual([20, 40, 60, 72, 120].map((w) => columnsAt(cols, w)), [1, 2, 2, 4, 4]);
  assert.deepEqual([20, 40, 72, 90, 120].map((w) => columnsAt(4, w)), [1, 2, 3, 4, 4]);
  assert.deepEqual([20, 90].map((w) => columnsAt(2, w)), [1, 2]);
});
