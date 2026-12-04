import { test } from "node:test";
import assert from "node:assert/strict";
import { clampZoom, fitted, NO_ZOOM, panBy, zoomAt } from "../../src/components/image-view/zoom.ts";

test("zoom: fitted, kept within reach, zoomed at a point, panned", () => {
  assert.deepEqual(fitted(400, 300, 800, 400), { w: 400, h: 200 });
  assert.deepEqual(fitted(400, 300, 100, 50, false), { w: 100, h: 50 });
  // A 400 × 200 picture in a 400 × 300 box, doubled at its centre: 800 wide, 400 high.
  const z = zoomAt(NO_ZOOM, 2, 0, 0, 400, 300, 400, 200);
  assert.deepEqual(z, { scale: 2, x: 0, y: 0 });
  // Zoom at the right edge: the point under the pointer stays (100 → 200 from the centre, so x -100).
  assert.deepEqual(zoomAt(NO_ZOOM, 2, 100, 0, 400, 300, 400, 200), { scale: 2, x: -100, y: 0 });
  // Panning stops at the picture's edges: 800 wide in 400 → ±200; 400 high in 300 → ±50.
  assert.deepEqual(panBy(z, 999, -999, 400, 300, 400, 200), { scale: 2, x: 200, y: -50 });
  // Never below 1 nor above the max; at 1 it is centred.
  assert.deepEqual(clampZoom({ scale: 0.5, x: 30, y: 30 }, 400, 300, 400, 200), { scale: 1, x: 0, y: 0 });
  assert.equal(zoomAt(z, 100, 0, 0, 400, 300, 400, 200).scale, 8);
});
