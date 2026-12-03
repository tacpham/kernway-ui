import { test } from "node:test";
import assert from "node:assert/strict";
import { changeOf, formatFigure } from "../../src/components/card/stat-format.ts";

test("stat: figures follow the locale and turn compact past a million", () => {
  assert.equal(formatFigure(48200, "en"), "48,200");
  assert.equal(formatFigure(48200.5, "de"), "48.200,5");
  assert.equal(formatFigure(4_250_000, "en"), "4.3M");
  assert.equal(formatFigure(48200, "en", { format: "money", currency: "EUR" }), "€48,200.00");
  assert.equal(formatFigure(0.256, "en", { format: "percent" }), "25.6%");
});

test("stat: the change is a share of the previous figure; none without a base", () => {
  assert.equal(changeOf(110, 100), 0.1);
  assert.equal(changeOf(90, 100), -0.1);
  assert.equal(changeOf(-50, -100), 0.5, "a smaller loss is an improvement");
  assert.equal(changeOf(10, 0), null);
  assert.equal(changeOf(Number.NaN, 5), null);
});
