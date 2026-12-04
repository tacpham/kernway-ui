// ui-gantt (components.md 15): a shop refit plan from a memory adapter: two phases with their tasks,
// links (one task starts too early and is marked), a milestone. Drag a bar or its end, or focus one
// and use Alt + arrows; Up/Down go from task to task. What the chart tells the app is logged below.
import "../../src/components/gantt/ui-gantt.ts";
import type { UiGantt } from "../../src/components/gantt/ui-gantt.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

export const plan = [
  { id: 1, version: 1, name: "Prepare", start: "2027-03-01", end: "2027-03-01" },
  { id: 2, version: 1, name: "Measure the floor", start: "2027-03-01", end: "2027-03-03", progress: 100, parent: 1 },
  { id: 3, version: 1, name: "Draw the new layout", start: "2027-03-04", end: "2027-03-10", progress: 60, parent: 1, dependsOn: [2] },
  { id: 4, version: 1, name: "Order shelving", start: "2027-03-08", end: "2027-03-12", progress: 20, parent: 1, dependsOn: [3] },
  { id: 5, version: 1, name: "Refit", start: "2027-03-15", end: "2027-03-15" },
  { id: 6, version: 1, name: "Clear the sales floor", start: "2027-03-15", end: "2027-03-16", parent: 5, dependsOn: [4] },
  { id: 7, version: 1, name: "Fit the shelving", start: "2027-03-17", end: "2027-03-23", parent: 5, dependsOn: [6] },
  { id: 8, version: 1, name: "Repaint the walls", start: "2027-03-17", end: "2027-03-20", parent: 5, dependsOn: [6] },
  { id: 9, version: 1, name: "Restock", start: "2027-03-24", end: "2027-03-26", parent: 5, dependsOn: [7, 8] },
  { id: 10, version: 1, name: "Reopening", start: "2027-03-29", end: "2027-03-29", milestone: true, dependsOn: [9] },
];

export function render(frame: HTMLElement): void {
  const log = document.createElement("output");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Chart events");
  const gantt = document.createElement("ui-gantt") as UiGantt;
  for (const [k, v] of Object.entries({ resource: "tasks", scale: "day", today: "2027-03-09", label: "Shop refit", editable: "" })) gantt.setAttribute(k, v);
  gantt.data = new UiDataClient(new UiMemoryAdapter({ tasks: structuredClone(plan) }, { latency: 100 }));
  for (const name of ["ui-task-open", "ui-task-change"]) {
    gantt.addEventListener(name, (e) => {
      const d = (e as CustomEvent<Record<string, unknown>>).detail;
      log.textContent = `${name}: ${JSON.stringify({ ...d, task: (d["task"] as { name: string }).name, record: undefined })}`;
    });
  }
  frame.append(gantt, log);
}
