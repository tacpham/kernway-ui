import { test } from "node:test";
import assert from "node:assert/strict";
import { daysOf, expand, instant, moveAnchor, placeDay, placeRow, snap, viewDays, type UiEvent } from "../../src/components/scheduler/schedule-model.ts";

test("schedule: the days a view shows, and moving through them", () => {
  assert.deepEqual(viewDays("day", "2026-12-04"), ["2026-12-04"]);
  assert.deepEqual(viewDays("week", "2026-12-04"), ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  assert.equal(viewDays("week", "2026-12-04", 6)[0], "2026-11-29");
  const month = viewDays("month", "2026-12-04");
  assert.equal(month[0], "2026-11-30");
  assert.equal(month.at(-1), "2027-01-03");
  assert.equal(month.length % 7, 0);
  assert.equal(viewDays("month", "2027-02-10").length, 28 + 7 * 0 + (viewDays("month", "2027-02-10")[0] === "2027-02-01" ? 0 : 7));
  assert.equal(moveAnchor("month", "2027-01-31", 1), "2027-02-28");
  assert.equal(moveAnchor("week", "2026-12-04", -1), "2026-11-27");
  assert.equal(moveAnchor("month", "2026-12-15", 1), "2027-01-15");
});

test("schedule: single events in a window; a series on its wall clock; all-day dates", () => {
  const events: UiEvent[] = [
    { id: 1, title: "Call", start: "2026-12-02T09:00:00Z", end: "2026-12-02T10:00:00Z" },
    { id: 2, title: "Before", start: "2026-11-01T09:00:00Z", end: "2026-11-01T10:00:00Z" },
    { id: 3, title: "Stand-up", start: "2026-10-19T07:00:00Z", end: "2026-10-19T07:15:00Z", rrule: "FREQ=WEEKLY;BYDAY=MO", tz: "Europe/Berlin", exdates: ["2026-11-02T09:00"] },
    { id: 4, title: "Trip", start: "2026-10-30", end: "2026-11-03", allDay: true },
  ];
  const from = Date.parse("2026-10-26T00:00:00Z");
  const to = Date.parse("2026-11-10T00:00:00Z");
  const got = expand(events, from, to, "UTC");
  // The stand-up stays at 09:00 Berlin: 07:00 UTC in summer time, 08:00 after; 2 November is taken out.
  assert.deepEqual(got.map((o) => o.key), ["3@2026-10-26T09:00", "4", "2", "3@2026-11-09T09:00"]);
  assert.equal(new Date(got[0]!.start).toISOString(), "2026-10-26T08:00:00.000Z");
  assert.deepEqual(daysOf(got[1]!), ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
  // A timed event ending at midnight belongs to its own day only.
  assert.deepEqual(daysOf({ ...got[0]!, start: Date.parse("2026-12-01T22:00:00Z"), end: Date.parse("2026-12-02T00:00:00Z"), allDay: false }, "UTC"), ["2026-12-01"]);
  assert.equal(instant("2026-12-02", "Asia/Ho_Chi_Minh", "09:00"), Date.parse("2026-12-02T02:00:00Z"));
});

test("schedule: overlaps side by side in a day; bars in lanes across a week; snapping", () => {
  const at = (h: number): number => Date.parse("2026-12-02T00:00:00Z") + h * 3_600_000;
  const o = (key: string, s: number, e: number) => ({ event: { id: key, title: key, start: "", end: "" }, start: at(s), end: at(e), allDay: false, key });
  const placed = placeDay([o("a", 9, 11), o("b", 10, 12), o("c", 11, 12), o("d", 13, 14)], at(0), at(24));
  assert.deepEqual(placed.map((p) => [p.o.key, p.col, p.cols]), [["a", 0, 2], ["b", 1, 2], ["c", 0, 2], ["d", 0, 1]]);
  assert.equal(placed[0]!.top, 9 / 24);
  const week = viewDays("week", "2026-12-02");
  const day = (d: string, n = 1) => ({ event: { id: d, title: d, start: "", end: "" }, start: Date.parse(`${d}T00:00:00Z`), end: Date.parse(`${d}T00:00:00Z`) + n * 86_400_000, allDay: true, key: d });
  const bars = placeRow([day("2026-11-29", 3), day("2026-12-01"), day("2026-12-03", 2)], week, "UTC");
  assert.deepEqual(bars.map((b) => [b.o.key, b.col, b.span, b.lane, b.before, b.after]), [["2026-11-29", 0, 2, 0, true, false], ["2026-12-03", 3, 2, 0, false, false], ["2026-12-01", 1, 1, 1, false, false]]);
  assert.equal(snap(Date.parse("2026-12-02T09:08:00Z")), Date.parse("2026-12-02T09:15:00Z"));
});
