import { test } from "node:test";
import assert from "node:assert/strict";
import { isPeriod, limitDay, periodAllowed, periodEnd, periodLabel, periodOf, periodPage, periodRangeOf, periodRangeValue, periodStart, stepPage, stepPeriod } from "../../src/components/period/period-model.ts";

test("period: ISO codes, checked", () => {
  assert.ok(isPeriod("month", "2026-12"));
  assert.ok(!isPeriod("month", "2026-13"));
  assert.ok(isPeriod("quarter", "2026-Q4"));
  assert.ok(!isPeriod("quarter", "2026-Q5"));
  assert.ok(isPeriod("year", "2026"));
  assert.ok(isPeriod("week", "2026-W53"));
  assert.ok(!isPeriod("week", "2027-W53"));
  assert.ok(!isPeriod("week", 2026));
});

test("period: the period of a day, its first day and the day after", () => {
  assert.equal(periodOf("quarter", "2026-11-20"), "2026-Q4");
  assert.equal(periodOf("week", "2027-01-01"), "2026-W53");
  assert.equal(periodStart("quarter", "2026-Q2"), "2026-04-01");
  assert.equal(periodEnd("quarter", "2026-Q4"), "2027-01-01");
  assert.equal(periodStart("week", "2026-W01"), "2025-12-29");
  assert.equal(periodEnd("week", "2026-W53"), "2027-01-04");
  assert.equal(periodEnd("year", "2026"), "2027-01-01");
  assert.equal(stepPeriod("month", "2026-12", 1), "2027-01");
  assert.equal(stepPeriod("week", "2026-W53", 1), "2027-W01");
  assert.equal(stepPeriod("quarter", "2026-Q1", -1), "2025-Q4");
});

test("period: labels in the locale", () => {
  assert.equal(periodLabel("month", "2026-12", "en-US"), "December 2026");
  assert.equal(periodLabel("quarter", "2026-Q4", "en-US"), "Q4 2026");
  assert.equal(periodLabel("week", "2026-W09", "en-US"), "W09 2026");
  assert.equal(periodLabel("year", "2026", "en-US"), "2026");
});

test("period: pages of the picker", () => {
  const months = periodPage("month", "2026-05");
  assert.equal(months.rows.length, 4);
  assert.deepEqual(months.rows[0], ["2026-01", "2026-02", "2026-03"]);
  assert.equal(stepPage("month", months, 1).rows[0]![0], "2027-01");
  assert.deepEqual(periodPage("quarter", "2026-Q2").rows, [["2026-Q1", "2026-Q2", "2026-Q3", "2026-Q4"]]);
  const years = periodPage("year", "2026");
  assert.equal(years.rows[0]![0], "2016");
  assert.equal(years.rows.at(-1)!.at(-1), "2027");
  assert.equal(stepPage("year", years, -1).rows[0]![0], "2004");
  // December 2026 has days in weeks 49 to 53.
  const weeks = periodPage("week", "2026-W50");
  assert.equal(weeks.key, "2026-12");
  assert.deepEqual(weeks.rows.map((r) => r[0]), ["2026-W49", "2026-W50", "2026-W51", "2026-W52", "2026-W53"]);
  const jan = stepPage("week", weeks, 1);
  assert.equal(jan.key, "2027-01");
  assert.equal(jan.rows[0]![0], "2027-W01");
});

test("period: a range stored half-open, read back; limits", () => {
  assert.deepEqual(periodRangeValue("month", "2026-03", "2026-01"), { from: "2026-01-01", to: "2026-04-01" });
  assert.deepEqual(periodRangeOf("month", { from: "2026-01-01", to: "2026-04-01" }), { from: "2026-01", to: "2026-03" });
  assert.deepEqual(periodRangeValue("week", "2026-W53", "2026-W53"), { from: "2026-12-28", to: "2027-01-04" });
  assert.deepEqual(periodRangeOf("week", { from: "2026-12-28", to: "2027-01-04" }), { from: "2026-W53", to: "2026-W53" });
  assert.equal(limitDay("month", "2026-02", "max"), "2026-02-28");
  assert.equal(limitDay("month", "2026-02-10", "min"), "2026-02-10");
  assert.ok(periodAllowed("month", "2026-03", "2026-03-01", "2026-12-31"));
  assert.ok(!periodAllowed("month", "2026-02", "2026-02-10"));
});
