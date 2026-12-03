import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDate, formatDateTime, localToUtc, utcToLocal, zoneOffset } from "../../src/components/date/date-format.ts";
import { formatPercent, percentDigits } from "../../src/components/percent/percent-format.ts";

test("date-time: UTC in, wall clock of a fixed zone out, and back", () => {
  assert.equal(utcToLocal("2026-12-02T07:30:00Z", "Asia/Bangkok"), "2026-12-02T14:30");
  assert.equal(localToUtc("2026-12-02T14:30", "Asia/Bangkok"), "2026-12-02T07:30:00.000Z");
  assert.equal(localToUtc("2026-12-02T14:30", "UTC"), "2026-12-02T14:30:00.000Z");
  assert.equal(localToUtc("2026-07-01T09:00", "America/New_York"), "2026-07-01T13:00:00.000Z", "summer time");
  assert.equal(localToUtc("2026-01-01T09:00", "America/New_York"), "2026-01-01T14:00:00.000Z", "winter time");
  assert.equal(zoneOffset(Date.UTC(2026, 0, 1), "Asia/Bangkok"), 7 * 3600_000);
  assert.equal(utcToLocal("nope", "UTC"), "");
  assert.equal(localToUtc("2026-12-02", "UTC"), undefined);
});

test("date-time: clock changes in New York (2026-03-08 spring forward, 2026-11-01 fall back)", () => {
  // 02:30 does not exist on the spring day: it lands after the gap
  assert.equal(localToUtc("2026-03-08T02:30", "America/New_York"), "2026-03-08T07:30:00.000Z");
  // 01:30 happens twice on the fall day: the first (still summer time, UTC-4)
  assert.equal(localToUtc("2026-11-01T01:30", "America/New_York"), "2026-11-01T05:30:00.000Z");
  // and the round trip of the second one keeps its wall time
  assert.equal(utcToLocal("2026-11-01T06:30:00Z", "America/New_York"), "2026-11-01T01:30");
});

test("dates and times shown per locale", () => {
  assert.equal(formatDate("2026-12-02", "en-US", "short"), "12/2/26");
  assert.equal(formatDate("2026-12-02", "de-DE"), "02.12.2026");
  assert.equal(formatDate("soon", "en"), "soon");
  assert.match(formatDateTime("2026-12-02T07:30:00Z", "en-US", "UTC"), /Dec 2, 2026.*7:30/);
});

test("percent: the percent number, the locale's pattern", () => {
  assert.equal(formatPercent(12.5, "en-US", 2), "12.5%");
  assert.equal(formatPercent(12.5, "de-DE", 2).replace(/\s/g, " "), "12,5 %");
  assert.equal(formatPercent(7.25, "en-US", 1), "7.25%", "the stored digits are never hidden");
  assert.equal(formatPercent(7, "en-US", 2), "7%");
  assert.equal(percentDigits({ "x-ui-options": { fractionDigits: 0 } }), 0);
  assert.equal(percentDigits(undefined), 2);
});
