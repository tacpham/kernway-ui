// ui-kanban (components.md 13): tasks from a memory adapter in five columns, two with WIP limits
// (one over it), six cards per read with "Show more"; drag a card, or focus one and use Alt + arrows.
// What the board tells the app is logged below.
import "../../src/components/kanban/ui-kanban.ts";
import type { UiKanban } from "../../src/components/kanban/ui-kanban.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

const titles = [
  "Print price labels", "Count the cold room", "Order shelf brackets", "Call the glass supplier", "Fix the back door lock",
  "Plan the spring window", "Train two new cashiers", "Move returns to aisle 9", "Check fire extinguishers", "Update the opening hours sign",
  "Clean the delivery bay", "Price the clearance rack", "Order paper bags", "Repaint the loading ramp line", "Book the forklift service",
  "Rotate the dairy stock", "Archive last year's invoices", "Test the backup scale",
];
const people = ["Ann", "Ben", "Cara", "Dan"];
const status = ["backlog", "backlog", "backlog", "backlog", "backlog", "backlog", "backlog", "backlog", "todo", "todo", "doing", "doing", "doing", "doing", "review", "done", "done", "done"];

export const tasks = titles.map((title, i) => ({ id: i + 1, version: 1, title, status: status[i], rank: i, assignee: people[i % 4], due: `2027-03-${String(8 + (i % 20)).padStart(2, "0")}` }));

export const columns = [
  { value: "backlog", label: "Backlog" },
  { value: "todo", label: "To do", limit: 4 },
  { value: "doing", label: "In progress", limit: 3 },
  { value: "review", label: "Review" },
  { value: "done", label: "Done" },
];

export function render(frame: HTMLElement): void {
  const log = document.createElement("output");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Board events");
  const board = document.createElement("ui-kanban") as UiKanban;
  for (const [k, v] of Object.entries({ resource: "tasks", group: "status", order: "rank", "card-fields": "assignee,due", "page-size": "6", label: "Store tasks" })) board.setAttribute(k, v);
  board.columns = columns;
  board.data = new UiDataClient(new UiMemoryAdapter({ tasks: structuredClone(tasks) }, { latency: 100 }));
  for (const name of ["ui-card-open", "ui-card-move"]) {
    board.addEventListener(name, (e) => {
      const d = (e as CustomEvent<Record<string, unknown>>).detail;
      log.textContent = `${name}: ${JSON.stringify({ ...d, record: (d["record"] as { title?: string }).title })}`;
    });
  }
  const note = document.createElement("p");
  note.textContent = "Drag a card to any place in any column (on touch: hold, then drag). Arrows go from card to card; Alt + Up/Down move a card in its column, Alt + Left/Right to the next column.";
  frame.append(note, board, log);
}
