import assert from "node:assert/strict";
import { test } from "node:test";
import { conflicts, outline, range, shift, shownRows, taskOf, ticks, type UiTask } from "../../src/components/gantt/gantt-model.ts";

const tasks: UiTask[] = [
  { id: 1, name: "Plan", start: "2027-03-01", end: "2027-03-12" },
  { id: 2, name: "Research", start: "2027-03-01", end: "2027-03-04", progress: 100, parent: 1 },
  { id: 3, name: "Design", start: "2027-03-04", end: "2027-03-12", progress: 50, parent: 1, dependsOn: [2] },
  { id: 4, name: "Build", start: "2027-03-15", end: "2027-03-26", dependsOn: [3] },
  { id: 5, name: "Launch", start: "2027-03-29", end: "2027-03-29", milestone: true, dependsOn: [4] },
];

test("taskOf: fields, a missing or earlier end, progress kept between 0 and 100", () => {
  assert.deepEqual(taskOf({ id: 7, title: "X", from: "2027-01-05T00:00:00Z", to: "2027-01-01", done: 140, after: [1] }, { name: "title", start: "from", end: "to", progress: "done", dependsOn: "after", parent: "p", milestone: "m" }), { id: 7, name: "X", start: "2027-01-05", end: "2027-01-05", progress: 100, dependsOn: [1] });
  assert.equal(taskOf({ id: 1, name: "no start" }), null);
});

test("outline: children under parents, summaries span them, loops and missing parents go to the top", () => {
  const rows = outline(tasks);
  assert.deepEqual(rows.map((r) => [r.task.id, r.depth, r.children]), [[1, 0, [2, 3]], [2, 1, []], [3, 1, []], [4, 0, []], [5, 0, []]]);
  // Research 4 days at 100%, Design 9 days at 50%: (4 + 4.5) / 13.
  assert.deepEqual([rows[0]!.task.start, rows[0]!.task.end, rows[0]!.task.progress], ["2027-03-01", "2027-03-12", 65]);
  const odd = outline([{ id: "a", name: "A", start: "2027-01-01", end: "2027-01-01", parent: "b" }, { id: "b", name: "B", start: "2027-01-01", end: "2027-01-01", parent: "a" }, { id: "c", name: "C", start: "2027-01-01", end: "2027-01-01", parent: "zz" }]);
  assert.deepEqual(odd.map((r) => r.depth), [0, 0, 0]);
  assert.deepEqual(shownRows(rows, new Set([1])).map((r) => r.task.id), [1, 4, 5]);
});

test("range and ticks: whole weeks for weeks, months for months; header lines", () => {
  assert.deepEqual(range(tasks, "day", "2027-03-10"), { from: "2027-02-27", to: "2027-04-05" });
  assert.deepEqual(range(tasks, "week", "2027-03-10"), { from: "2027-02-22", to: "2027-04-18" });
  assert.deepEqual(range(tasks, "month", "2027-03-10"), { from: "2027-02-01", to: "2027-04-30" });
  const [months, days] = ticks("2027-02-27", "2027-03-02", "day", "en-US");
  assert.deepEqual(months.map((m) => [m.at, m.days, m.label]), [[0, 2, "February 2027"], [2, 2, "March 2027"]]);
  assert.deepEqual(days.map((d) => d.label), ["27", "28", "1", "2"]);
  assert.equal(days[0]!.title, "Saturday, February 27, 2027");
  const [, weeks] = ticks("2027-02-22", "2027-03-07", "week", "en-US");
  assert.deepEqual(weeks.map((w) => [w.at, w.days, w.label]), [[0, 7, "Feb 22"], [7, 7, "Mar 1"]]);
  const [years, ms] = ticks("2027-12-01", "2028-01-31", "month", "en-US");
  assert.deepEqual([years.map((y) => y.label), ms.map((m) => [m.label, m.days])], [["2027", "2028"], [["Dec", 31], ["Jan", 31]]]);
});

test("conflicts and shift: a task starting before what it depends on ends; moves and end changes", () => {
  // Design starts on the day Research ends.
  assert.deepEqual([...conflicts(tasks)], [[3, [2]]]);
  assert.deepEqual(shift(tasks[1]!, 2, "move"), { start: "2027-03-03", end: "2027-03-06" });
  assert.deepEqual(shift(tasks[1]!, -9, "end"), { start: "2027-03-01", end: "2027-03-01" });
  assert.deepEqual(shift(tasks[4]!, 1, "end"), { start: "2027-03-30", end: "2027-03-30" });
});
