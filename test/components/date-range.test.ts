import { test } from "node:test";
import assert from "node:assert/strict";
import { fromValue, pickLimits, presetRange, toValue, today } from "../../src/components/date-range/range-model.ts";
import { validate } from "../../src/schema/validate.ts";

const ZONES = { plus7: "Asia/Bangkok", utc: "UTC", minus5: "America/New_York" };

test("C4: 'to Dec 5' is stored half-open: to = Dec 6, as a date or as 00:00 in the display zone in UTC", () => {
  const r = { from: "2026-12-01", to: "2026-12-05" };
  assert.deepEqual(toValue(r), { from: "2026-12-01", to: "2026-12-06" });
  assert.deepEqual(toValue(r, true, ZONES.plus7), { from: "2026-11-30T17:00:00.000Z", to: "2026-12-05T17:00:00.000Z" });
  assert.deepEqual(toValue(r, true, ZONES.utc), { from: "2026-12-01T00:00:00.000Z", to: "2026-12-06T00:00:00.000Z" });
  assert.deepEqual(toValue(r, true, ZONES.minus5), { from: "2026-12-01T05:00:00.000Z", to: "2026-12-06T05:00:00.000Z" });
  assert.deepEqual(toValue({ from: "2026-12-01" }), { from: "2026-12-01" }, "open-ended");
  assert.equal(toValue({}), undefined);
  // and back to what people read
  for (const zone of Object.values(ZONES)) assert.deepEqual(fromValue(toValue(r, true, zone), true, zone), r, zone);
  assert.deepEqual(fromValue(toValue(r)), r);
  assert.deepEqual(fromValue("nope"), {});
});

test("C4: clock-change days in New York are 23 and 25 hours long", () => {
  const spring = toValue({ from: "2026-03-08", to: "2026-03-08" }, true, ZONES.minus5)!;
  assert.equal((Date.parse(spring.to!) - Date.parse(spring.from!)) / 3_600_000, 23);
  const fall = toValue({ from: "2026-11-01", to: "2026-11-01" }, true, ZONES.minus5)!;
  assert.equal((Date.parse(fall.to!) - Date.parse(fall.from!)) / 3_600_000, 25);
});

test("C4: presets in the display zone (3 zones, the same instant)", () => {
  // 2026-12-03 02:30 UTC: Dec 3 in Bangkok and UTC, still Dec 2 in New York
  const now = Date.UTC(2026, 11, 3, 2, 30);
  assert.equal(today(ZONES.plus7, now), "2026-12-03");
  assert.equal(today(ZONES.utc, now), "2026-12-03");
  assert.equal(today(ZONES.minus5, now), "2026-12-02");
  assert.deepEqual(presetRange("yesterday", ZONES.minus5, now), { from: "2026-12-01", to: "2026-12-01" });
  assert.deepEqual(presetRange("last7", ZONES.plus7, now), { from: "2026-11-27", to: "2026-12-03" });
  assert.deepEqual(presetRange("last30", ZONES.utc, now), { from: "2026-11-04", to: "2026-12-03" });
  assert.deepEqual(presetRange("thisMonth", ZONES.plus7, now), { from: "2026-12-01", to: "2026-12-03" });
  assert.deepEqual(presetRange("lastMonth", ZONES.utc, now), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(presetRange("thisQuarter", ZONES.utc, now), { from: "2026-10-01", to: "2026-12-03" });
  assert.deepEqual(presetRange("thisYear", ZONES.minus5, now), { from: "2026-01-01", to: "2026-12-02" });
  // 2026-12-03 is a Thursday: the week began Monday Nov 30, or Sunday Nov 29
  assert.deepEqual(presetRange("thisWeek", ZONES.utc, now), { from: "2026-11-30", to: "2026-12-03" });
  assert.deepEqual(presetRange("thisWeek", ZONES.utc, now, 7), { from: "2026-11-29", to: "2026-12-03" });
  // January: last month is December of the year before
  assert.deepEqual(presetRange("lastMonth", ZONES.utc, Date.UTC(2027, 0, 15)), { from: "2026-12-01", to: "2026-12-31" });
  // a preset on the spring-forward day keeps whole days
  assert.deepEqual(presetRange("today", ZONES.minus5, Date.UTC(2026, 2, 8, 12)), { from: "2026-03-08", to: "2026-03-08" });
});

test("C4: the pickers cannot reach from > to or too long a span; the validator agrees at the edge", () => {
  assert.deepEqual(pickLimits({ from: "2026-12-01" }, "to", { maxSpanDays: 30 }), { min: "2026-12-01", max: "2026-12-30" });
  assert.deepEqual(pickLimits({ to: "2026-12-30" }, "from", { maxSpanDays: 30, min: "2026-01-01" }), { min: "2026-12-01", max: "2026-12-30" });
  assert.deepEqual(pickLimits({}, "from", { max: "2027-01-01" }), { max: "2027-01-01" });
  const schema = { type: "object" as const, properties: { period: { type: "object" as const, "x-ui-range": { maxSpanDays: 30 } } } };
  const longest = toValue({ from: "2026-12-01", to: "2026-12-30" });
  assert.deepEqual(validate(schema, { period: longest }), [], "the longest pickable range is valid");
  const tooLong = toValue({ from: "2026-12-01", to: "2026-12-31" });
  assert.equal(validate(schema, { period: tooLong })[0]?.code, "x-ui-range", "one day more is not");
  assert.equal(validate(schema, { period: toValue({ from: "2026-12-05", to: "2026-12-01" }) })[0]?.code, "x-ui-range", "from > to");
});
