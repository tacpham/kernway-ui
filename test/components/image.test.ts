import { test } from "node:test";
import assert from "node:assert/strict";
import { aspectOf, centreCrop, cropPixels, fitSize, moveCrop, outputType, resizeCrop, turnedSize } from "../../src/components/image/image-model.ts";

test("image: aspect, turned size, fit without enlarging", () => {
  assert.equal(aspectOf("16:9"), 16 / 9);
  assert.equal(aspectOf("1/1"), 1);
  assert.equal(aspectOf("free"), null);
  assert.equal(aspectOf("0:1"), null);
  assert.deepEqual(turnedSize(400, 200, 1), { w: 200, h: 400 });
  assert.deepEqual(turnedSize(400, 200, 2), { w: 400, h: 200 });
  assert.deepEqual(fitSize(4000, 3000, 2048, 2048), { w: 2048, h: 1536 });
  assert.deepEqual(fitSize(800, 600, 2048, 2048), { w: 800, h: 600 });
  assert.deepEqual(fitSize(1000, 4000, 2048, 1000), { w: 250, h: 1000 });
});

test("image: a centred crop of an aspect, moved and resized inside the picture", () => {
  const c = centreCrop(400, 200, 1);
  assert.deepEqual(c, { x: 0.25, y: 0, w: 0.5, h: 1 });
  assert.deepEqual(centreCrop(400, 200, null), { x: 0, y: 0, w: 1, h: 1 });
  assert.deepEqual(moveCrop(c, 1, 0), { x: 0.5, y: 0, w: 0.5, h: 1 });
  assert.deepEqual(moveCrop(c, -1, -1), { x: 0, y: 0, w: 0.5, h: 1 });
  // Square in pixels: shrinking the width shrinks the height to match.
  const small = resizeCrop(c, -0.25, 0, 400, 200, 1);
  assert.equal(small.w, 0.25);
  assert.equal(small.h, 0.5);
  // Growing stops at the bottom edge, the width following.
  const big = resizeCrop({ x: 0, y: 0.5, w: 0.1, h: 0.2 }, 0.5, 0, 400, 200, 1);
  assert.equal(big.h, 0.5);
  assert.equal(big.w, 0.25);
  // Free: each side on its own, never below the minimum.
  assert.deepEqual(resizeCrop({ x: 0.9, y: 0, w: 0.1, h: 0.5 }, -1, 0.2, 400, 200, null), { x: 0.9, y: 0, w: 0.05, h: 0.7 });
});

test("image: crop in pixels, the type sent", () => {
  assert.deepEqual(cropPixels({ x: 0.25, y: 0, w: 0.5, h: 1 }, 400, 200), { x: 100, y: 0, w: 200, h: 200 });
  assert.deepEqual(cropPixels({ x: 0.999, y: 0, w: 0.5, h: 1 }, 400, 200), { x: 399, y: 0, w: 1, h: 200 });
  assert.equal(outputType("image/heic"), "image/jpeg");
  assert.equal(outputType("image/png"), "image/png");
  assert.equal(outputType("image/png", "image/webp"), "image/webp");
});
