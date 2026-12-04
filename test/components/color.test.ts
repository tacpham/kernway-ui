import { test } from "node:test";
import assert from "node:assert/strict";
import { contrast, inkOn, normalizeColor } from "../../src/components/color/color-model.ts";

test("color: codes typed in the usual forms become #rrggbb", () => {
  assert.equal(normalizeColor("#F0A"), "#ff00aa");
  assert.equal(normalizeColor("0f766e"), "#0f766e");
  assert.equal(normalizeColor("rgb(15, 118, 110)"), "#0f766e");
  assert.equal(normalizeColor("rgb(15 118 110 / 50%)"), "#0f766e");
  assert.equal(normalizeColor("rgb(100%, 0%, 0%)"), "#ff0000");
  assert.equal(normalizeColor("hsl(120, 100%, 25%)"), "#008000");
  assert.equal(normalizeColor("hsl(0deg 0% 100%)"), "#ffffff");
  assert.equal(normalizeColor("#12"), null);
  assert.equal(normalizeColor("teal"), null);
});

test("color: contrast and the ink that reads on a colour", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
  assert.equal(contrast("#777777", "#777777"), 1);
  assert.equal(inkOn("#ffff00"), "#000000");
  assert.equal(inkOn("#1e3a8a"), "#ffffff");
});
