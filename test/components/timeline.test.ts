import { test } from "node:test";
import assert from "node:assert/strict";
import { dayOf, daysFrom, groupByDay } from "../../src/components/timeline/timeline-model.ts";

test("timeline: the day of an instant depends on the time zone", () => {
  assert.equal(dayOf("2026-12-04T23:30:00Z", "UTC"), "2026-12-04");
  assert.equal(dayOf("2026-12-04T23:30:00Z", "Asia/Ho_Chi_Minh"), "2026-12-05");
  assert.equal(dayOf("2026-12-04T02:00:00Z", "America/New_York"), "2026-12-03");
  assert.equal(dayOf("2026-12-04", "Pacific/Auckland"), "2026-12-04", "a bare date is its own day");
});

test("timeline: grouped by day, newest first, or oldest first", () => {
  const items = [
    { at: "2026-12-03T09:00:00Z", title: "Created" },
    { at: "2026-12-04T10:00:00Z", title: "Paid" },
    { at: "2026-12-04T08:00:00Z", title: "Approved" },
    { at: "2026-12-02", title: "Drafted" },
    { at: "not a date", title: "Dropped" },
  ];
  const desc = groupByDay(items, "UTC");
  assert.deepEqual(desc.map((d) => [d.day, d.items.map((i) => i.title)]), [
    ["2026-12-04", ["Paid", "Approved"]],
    ["2026-12-03", ["Created"]],
    ["2026-12-02", ["Drafted"]],
  ]);
  const asc = groupByDay(items, "UTC", true);
  assert.deepEqual(asc.map((d) => d.items.map((i) => i.title)).flat(), ["Drafted", "Created", "Approved", "Paid"]);
});

test("timeline: days from today", () => {
  assert.equal(daysFrom("2026-12-04", "2026-12-03"), -1);
  assert.equal(daysFrom("2026-12-04", "2026-12-04"), 0);
  assert.equal(daysFrom("2027-03-29", "2027-03-27"), -2, "across a DST change elsewhere");
});
