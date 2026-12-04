import { test } from "node:test";
import assert from "node:assert/strict";
import { areaPath, bands, bucketLabel, chartFromGroups, extent, fillBuckets, labelStep, linePath, nextBucket, niceTicks, parseAxis, parseMeasure, stack } from "../../src/components/chart/chart-model.ts";

test("chart: nice ticks", () => {
  assert.deepEqual(niceTicks(0, 87, 5).ticks, [0, 20, 40, 60, 80, 100]);
  assert.deepEqual(niceTicks(-3, 7, 5).ticks, [-4, -2, 0, 2, 4, 6, 8]);
  assert.deepEqual(niceTicks(0, 0.3, 3).ticks, [0, 0.1, 0.2, 0.3]);
  assert.deepEqual(niceTicks(5, 5).ticks.slice(0, 2), [0, 1]);
  assert.deepEqual(niceTicks(0, 0).ticks, [0, 1]);
});

test("chart: bands, stacking, extent, paths", () => {
  const b = bands(4, 0, 100, 0.2);
  assert.equal(b.width, 20);
  assert.equal(b.at(1), 27.5);
  const s = stack([{ name: "a", values: [1, -2, null] }, { name: "b", values: [3, -1, 4] }]);
  assert.deepEqual(s, [[[0, 1], [0, -2], [0, 0]], [[1, 4], [-2, -3], [0, 4]]]);
  assert.deepEqual(extent({ categories: ["x", "y"], series: [{ name: "a", values: [1, -2] }, { name: "b", values: [3, -1] }] }, true), [-3, 4]);
  assert.deepEqual(extent({ categories: ["x"], series: [{ name: "a", values: [5] }] }, false), [0, 5]);
  assert.equal(linePath([[0, 0], [10, 5.555], null, [20, 1], [30, 2]]), "M0 0L10 5.56M20 1L30 2");
  assert.equal(areaPath([[0, 1], [10, 2]], [[0, 9], [10, 9]]), "M0 1L10 2L10 9L0 9Z");
  assert.equal(labelStep(12, 300, 60), 3);
  assert.equal(labelStep(3, 300, 60), 1);
});

test("chart: buckets follow on, gaps are filled, labels read well", () => {
  assert.equal(nextBucket("2026-12", "month"), "2027-01");
  assert.equal(nextBucket("2026-Q4", "quarter"), "2027-Q1");
  assert.equal(nextBucket("2026-02-28", "day"), "2026-03-01");
  assert.equal(nextBucket("2026-W52", "week"), "2026-W53");
  assert.equal(nextBucket("2026-W53", "week"), "2027-W01");
  assert.equal(nextBucket("2027-W01", "week"), "2027-W02");
  assert.deepEqual(fillBuckets(["2026-03", "2026-01"], "month"), ["2026-01", "2026-02", "2026-03"]);
  assert.equal(bucketLabel("2026-03", "month", "en-US"), "Mar 2026");
  assert.equal(bucketLabel("2026-Q1", "quarter", "en-US"), "Q1 2026");
  assert.equal(bucketLabel("North", undefined, "en-US"), "North");
  assert.deepEqual(parseAxis("createdAt:month"), { field: "createdAt", bucket: "month" });
  assert.deepEqual(parseMeasure("qty"), { field: "qty", op: "sum" });
});

test("chart: grouped totals become categories and series", () => {
  const one = chartFromGroups(
    [
      { key: ["2026-01"], aggregates: { total: { sum: 10 }, total2: { avg: 2 } } },
      { key: ["2026-03"], aggregates: { total: { sum: 7 }, total2: { avg: 3 } } },
    ],
    [{ field: "total", op: "sum" }, { field: "total2", op: "avg" }],
    "month",
    ["Total"],
  );
  assert.deepEqual(one, { categories: ["2026-01", "2026-02", "2026-03"], series: [{ name: "Total", values: [10, 0, 7] }, { name: "total2", values: [2, null, 3] }] });
  const two = chartFromGroups(
    [
      { key: ["North", "A"], aggregates: { qty: { sum: 1 } } },
      { key: ["North", "B"], aggregates: { qty: { sum: 2 } } },
      { key: ["South", "A"], aggregates: { qty: { sum: 3 } } },
    ],
    [{ field: "qty", op: "sum" }],
  );
  assert.deepEqual(two, { categories: ["North", "South"], series: [{ name: "A", values: [1, 3] }, { name: "B", values: [2, 0] }] });
});

test("chart: pie slices and arcs", async () => {
  const { slices, arcPath } = await import("../../src/components/chart/chart-model.ts");
  const s = slices([1, 3, null, -2]);
  assert.deepEqual(s.map((p) => p.share), [0.25, 0.75, 0, 0]);
  assert.equal(s[1]!.a1, Math.PI * 2);
  assert.equal(arcPath(50, 50, 10, 0, 0, Math.PI / 2), "M50 40A10 10 0 0 1 60 50L50 50Z");
  assert.match(arcPath(50, 50, 10, 5, 0, Math.PI * 2), /^M50 40A.*ZM50 45A.*Z$/);
  assert.equal(arcPath(0, 0, 10, 5, 0, Math.PI * 1.5).includes(" 0 1 1 "), true);
});

test("chart: rows become scatter points, sorted, numbers only", async () => {
  const { pointsFromRows } = await import("../../src/components/chart/chart-model.ts");
  const d = pointsFromRows([{ p: 3, r: "4.5", k: "a", n: "x" }, { p: 1, r: 2, k: "b" }, { p: null, r: 1, k: "a" }, { p: "", r: 1 }], "p", "r", "k", "n");
  assert.deepEqual(d, { categories: [], series: [{ name: "a", values: [] }, { name: "b", values: [] }], points: [{ x: 1, y: 2, series: 1 }, { x: 3, y: 4.5, series: 0, label: "x" }] });
  assert.deepEqual(pointsFromRows([{ p: 1, r: 1 }], "p", "r").series, [{ name: "r", values: [] }]);
});

test("chart: meter states as <meter> reads them", async () => {
  const { meterState } = await import("../../src/components/chart/chart-model.ts");
  const o = { min: 0, max: 100, low: 30, high: 70, optimum: 90 };
  assert.equal(meterState(80, o), "good");
  assert.equal(meterState(50, o), "fair");
  assert.equal(meterState(10, o), "poor");
  assert.equal(meterState(10, { ...o, optimum: 0 }), "good");
  assert.equal(meterState(50, { ...o, optimum: 50 }), "good");
  assert.equal(meterState(90, { ...o, optimum: 50 }), "fair");
  assert.equal(meterState(50, { min: 0, max: 100 }), "neutral");
});
