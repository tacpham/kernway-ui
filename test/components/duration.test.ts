import { test } from "node:test";
import assert from "node:assert/strict";
import { durationOf, durationValue, orderParts, parseIso, splitDuration, toIso } from "../../src/components/duration/duration-model.ts";
import { zoneLabel, zoneMinutes, zoneOptions } from "../../src/components/timezone/zones.ts";

test("duration: ISO 8601 read and written, days of 24 hours", () => {
  assert.equal(parseIso("PT2H30M"), 9000);
  assert.equal(parseIso("P1DT4H"), 100_800);
  assert.equal(parseIso("PT0.5H"), 1800);
  assert.equal(parseIso("P1M"), null);
  assert.equal(parseIso("P"), null);
  assert.equal(parseIso("PT"), null);
  assert.equal(toIso(9000), "PT2H30M");
  assert.equal(toIso(100_800), "P1DT4H");
  assert.equal(toIso(86_400), "P1D");
  assert.equal(toIso(0), "PT0S");
});

test("duration: split into the parts shown, the largest takes the rest", () => {
  assert.deepEqual(orderParts(["minute", "hour", "nonsense"]), ["hour", "minute"]);
  assert.deepEqual(orderParts([]), ["hour", "minute"]);
  const s = splitDuration(100_800 + 59, ["hour", "minute"]);
  assert.equal(s.hour, 28);
  assert.equal(s.minute, 1);
  assert.equal(splitDuration(5400, ["minute"]).minute, 90);
  assert.deepEqual(splitDuration(93_784, ["day", "hour", "minute", "second"]), { day: 1, hour: 2, minute: 3, second: 4 });
});

test("duration: stored as a count of the unit or as ISO", () => {
  assert.equal(durationOf(150, false), 9000);
  assert.equal(durationOf(2, false, "hour"), 7200);
  assert.equal(durationOf("PT1H", true), 3600);
  assert.equal(durationOf("1h", true), null);
  assert.equal(durationOf(undefined, false), null);
  assert.equal(durationValue(9000, false), 150);
  assert.equal(durationValue(9000, true), "PT2H30M");
  assert.equal(durationValue(5400, false, "hour"), 2);
});

test("timezone: offsets now, labels, order", () => {
  const jan = Date.UTC(2027, 0, 15);
  const jul = Date.UTC(2027, 6, 15);
  assert.equal(zoneMinutes("UTC", jan), 0);
  assert.equal(zoneMinutes("Asia/Ho_Chi_Minh", jan), 420);
  assert.equal(zoneMinutes("Asia/Kolkata", jan), 330);
  assert.equal(zoneMinutes("Europe/Berlin", jan), 60);
  assert.equal(zoneMinutes("Europe/Berlin", jul), 120);
  assert.equal(zoneMinutes("Not/AZone", jan), null);
  assert.equal(zoneLabel("America/New_York", jan), "(UTC-05:00) America/New York");
  assert.deepEqual(zoneOptions(["Asia/Tokyo", "Not/AZone", "America/New_York", "UTC"], jan).map((o) => o.id), ["America/New_York", "UTC", "Asia/Tokyo"]);
});
