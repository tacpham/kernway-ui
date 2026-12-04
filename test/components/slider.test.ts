import { test } from "node:test";
import assert from "node:assert/strict";
import { percentOf, snap, ticksOf } from "../../src/components/slider/slider-model.ts";

test("slider: values snap to the step grid inside the scale", () => {
  assert.equal(snap(0.30000000000000004, 0, 1, 0.1), 0.3);
  assert.equal(snap(47, 0, 100, 5), 45);
  assert.equal(snap(48, 0, 100, 5), 50);
  assert.equal(snap(-3, 0, 100, 5), 0);
  assert.equal(snap(99, 0, 98, 5), 95, "the last step below max");
  assert.equal(snap(7, 1, 10, 3), 7);
  assert.equal(percentOf(25, 0, 50), 50);
  assert.equal(percentOf(3, 3, 3), 0);
});

test("slider: ticks every step up to a limit, or the values given", () => {
  assert.deepEqual(ticksOf(0, 1, 0.25, true), [0, 0.25, 0.5, 0.75, 1]);
  assert.deepEqual(ticksOf(0, 100, 1, true), [], "too many");
  assert.deepEqual(ticksOf(0, 100, 1, [0, 50, 100, 150]), [0, 50, 100]);
  assert.deepEqual(ticksOf(0, 100, 10, undefined), []);
});
