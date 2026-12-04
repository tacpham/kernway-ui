import { test } from "node:test";
import assert from "node:assert/strict";
import { addMonths, dayAllowed, isoWeek, isoWeekStart, monthWeeks, moveDay, shiftMonths, weekStartOf, weekday } from "../../src/components/calendar/calendar-model.ts";

test("calendar: six weeks from the locale's first day", () => {
  const mon = monthWeeks("2026-12-15", 1);
  assert.equal(mon.length, 6);
  assert.deepEqual(mon[0], ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  const sun = monthWeeks("2026-12-01", 7);
  assert.equal(sun[0]![0], "2026-11-29");
  assert.equal(weekday(sun[0]![0]!), 7);
  // A month starting on the first weekday has no days of the month before in its first row.
  assert.equal(monthWeeks("2027-02-01", 1)[0]![0], "2027-02-01");
});

test("calendar: months add and keep the day inside the month", () => {
  assert.equal(addMonths("2026-12-15", 1), "2027-01-01");
  assert.equal(addMonths("2026-01-31", -1), "2025-12-01");
  assert.equal(shiftMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(shiftMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(shiftMonths("2026-03-15", -12), "2025-03-15");
});

test("calendar: ISO week numbers across the year's ends", () => {
  assert.deepEqual(isoWeek("2026-12-31"), { year: 2026, week: 53 });
  assert.deepEqual(isoWeek("2027-01-01"), { year: 2026, week: 53 });
  assert.deepEqual(isoWeek("2027-01-04"), { year: 2027, week: 1 });
  assert.deepEqual(isoWeek("2025-12-29"), { year: 2026, week: 1 });
  assert.equal(isoWeekStart(2026, 1), "2025-12-29");
  assert.equal(isoWeekStart(2026, 53), "2026-12-28");
});

test("calendar: keys move the keyboard day as the WAI-ARIA date grid does", () => {
  const d = "2026-12-02"; // a Wednesday
  assert.equal(moveDay(d, "ArrowRight"), "2026-12-03");
  assert.equal(moveDay(d, "ArrowRight", { rtl: true }), "2026-12-01");
  assert.equal(moveDay(d, "ArrowDown"), "2026-12-09");
  assert.equal(moveDay(d, "Home", { weekStart: 1 }), "2026-11-30");
  assert.equal(moveDay(d, "End", { weekStart: 1 }), "2026-12-06");
  assert.equal(moveDay(d, "Home", { weekStart: 7 }), "2026-11-29");
  assert.equal(moveDay(d, "PageDown"), "2027-01-02");
  assert.equal(moveDay(d, "PageUp", { shift: true }), "2025-12-02");
  assert.equal(moveDay(d, "Enter"), null);
});

test("calendar: days outside min/max or blocked cannot be chosen; week start from the locale", () => {
  const rules = { min: "2026-12-02", max: "2026-12-20", blocked: (x: string) => x === "2026-12-25" || x === "2026-12-10" };
  assert.equal(dayAllowed("2026-12-01", rules), false);
  assert.equal(dayAllowed("2026-12-02", rules), true);
  assert.equal(dayAllowed("2026-12-10", rules), false);
  assert.equal(dayAllowed("2026-12-21", rules), false);
  assert.ok([1, 7].includes(weekStartOf("en-US")));
  assert.equal(weekStartOf("de-DE"), 1);
  assert.equal(weekStartOf("not a locale!"), 1);
});
