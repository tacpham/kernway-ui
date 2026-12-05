import { test } from "node:test";
import assert from "node:assert/strict";
import { backwards, differs, sameAs, weekOf } from "../../src/components/week-hours/week-hours-model.ts";

test("week hours: seven days from any value, bad times replaced", () => {
  const week = weekOf([{ day: 3, enabled: true, start: "08:00", end: "12:30" }, { day: 9, enabled: true }, { day: 1, enabled: true, start: "25:00", end: "x" }], "10:00", "18:00");
  assert.equal(week.length, 7);
  assert.deepEqual(week[2], { day: 3, enabled: true, start: "08:00", end: "12:30" });
  assert.deepEqual(week[0], { day: 1, enabled: true, start: "10:00", end: "18:00" });
  assert.deepEqual(week[6], { day: 7, enabled: false, start: "10:00", end: "18:00" });
  assert.equal(weekOf("nonsense").length, 7);
});

test("week hours: same as a day, differences, backwards", () => {
  const week = weekOf([{ day: 1, enabled: true, start: "08:00", end: "16:00" }]);
  assert.ok(sameAs(week, week[0]!).every((d, i) => d.day === i + 1 && d.enabled && d.start === "08:00" && d.end === "16:00"));
  const closed = { day: 2, enabled: false, start: "01:00", end: "02:00" };
  assert.equal(differs(closed, { day: 2, enabled: false, start: "09:00", end: "17:00" }), false);
  assert.equal(differs({ ...closed, enabled: true }, { day: 2, enabled: true, start: "01:00", end: "03:00" }), true);
  assert.equal(differs(closed, undefined), false);
  assert.equal(backwards({ day: 1, enabled: true, start: "10:00", end: "09:00" }), true);
  assert.equal(backwards({ day: 1, enabled: false, start: "10:00", end: "09:00" }), false);
});
