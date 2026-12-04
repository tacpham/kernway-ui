// ui-table in-cell editing: double click or F2 opens the field's widget; the schema's rules keep an
// invalid value in the editor; row mode saves on Enter (the server's field errors reopen the cell),
// Escape puts the old value back; batch mode marks changed cells, keeps them across redraws, and
// saves or discards them together.
import "../../src/components/table/ui-table.ts";
import "../../src/components/text/ui-text.ts";
import "../../src/components/checkbox/ui-checkbox.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { UiProblem } from "../../src/core/problem.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiAdapter } from "../../src/data/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};
const type = (input: HTMLInputElement, value: string): void => {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
const key = (target: Element, k: string, shiftKey = false): void => void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true }));

const people = (): Record<string, unknown>[] => [
  { id: 1, version: 1, code: "C1", customer: "Ann", paid: false },
  { id: 2, version: 1, code: "C2", customer: "Ben", paid: true },
  { id: 3, version: 1, code: "C3", customer: "Cat", paid: false },
];

const setup = async (edit: "row" | "batch", adapter?: (db: UiMemoryAdapter) => UiAdapter): Promise<{ table: UiTable; db: UiMemoryAdapter }> => {
  const db = new UiMemoryAdapter({ people: people() });
  const table = document.createElement("ui-table") as UiTable;
  table.setAttribute("lang", "en-US");
  table.schema = {
    resource: "people",
    type: "object",
    required: ["customer"],
    properties: {
      code: { type: "string", title: "Code", readOnly: true, "x-ui-sortable": true },
      customer: { type: "string", title: "Customer", minLength: 2 },
      paid: { type: "boolean", title: "Paid" },
    },
    "x-ui-table": { pageSize: 10, edit },
  } as never;
  table.data = new UiDataClient(adapter ? adapter(db) : db);
  document.getElementById("stage")?.append(table);
  await until(() => table.querySelectorAll("tbody tr").length === 3, "rows");
  return { table, db };
};
const cell = (table: UiTable, row: number, field: string): HTMLElement => table.querySelector<HTMLElement>(`tbody tr[data-key="${row}"] td[data-field="${field}"]`)!;
const editor = (td: HTMLElement): HTMLInputElement | null => td.querySelector<HTMLInputElement>(".ui-table__editor input");
const note = (table: UiTable): string => table.querySelector(".ui-table__note")?.textContent ?? "";
const open = async (td: HTMLElement): Promise<HTMLInputElement> => {
  td.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  await until(() => !!editor(td) && document.activeElement === editor(td), "editor focused");
  return editor(td)!;
};

export const tableEditTests: [string, () => Promise<void>][] = [
  [
    "ui-table editing, row mode: rules keep a bad value, Enter saves, Escape restores, server errors reopen the cell",
    async () => {
      const { table, db } = await setup("row", (db) => ({
        list: (r, q, o) => db.list(r, q, o),
        get: (r, id, o) => db.get(r, id, o),
        create: (r, d) => db.create(r, d),
        update: (r, id, d, v) => (d["customer"] === "Taken" ? Promise.reject(new UiProblem(422, [{ path: "/customer", code: "taken" }], "Refused")) : db.update(r, id, d, v)),
        remove: (r, id, v) => db.remove(r, id, v),
      }));
      try {
        // Read-only and key columns do not open.
        cell(table, 1, "code").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 50));
        if (cell(table, 1, "code").querySelector(".ui-table__editor")) throw new Error("read-only column opened");
        const td = cell(table, 1, "customer");
        let input = await open(td);
        if (input.value !== "Ann" || td.querySelector(".ui-field__label")?.textContent?.trim().startsWith("Customer") !== true) throw new Error("editor shows the value and the column title");
        type(input, "A");
        key(input, "Enter");
        await until(() => !!td.querySelector(".ui-field__error")?.textContent, "rule message");
        if (!editor(td)) throw new Error("invalid value closed the editor");
        type(input, "Anna");
        key(input, "Enter");
        await until(() => note(table) === "Row saved.", `saved note, got "${note(table)}"`);
        await until(() => cell(table, 1, "customer").textContent === "Anna", "row shows the change");
        if ((await db.get("people", 1))["customer"] !== "Anna") throw new Error("not saved");
        // Escape: the old value back, nothing sent.
        const td2 = cell(table, 2, "customer");
        input = await open(td2);
        type(input, "Zed");
        key(input, "Escape");
        if (td2.textContent !== "Ben" || editor(td2)) throw new Error(`escape: ${td2.textContent}`);
        // F2 opens too; a value the server refuses comes back with its message.
        const td3 = cell(table, 3, "customer");
        td3.tabIndex = 0;
        td3.focus();
        key(td3, "F2");
        await until(() => !!editor(td3) && document.activeElement === editor(td3), "F2 opens");
        type(editor(td3)!, "Taken");
        key(editor(td3)!, "Enter");
        await until(() => note(table).startsWith("The row could not be saved:"), `refused note, got "${note(table)}"`);
        const again = cell(table, 3, "customer");
        await until(() => !!editor(again) && !!again.querySelector(".ui-field__error")?.textContent, "refused cell reopens with the message");
        key(editor(cell(table, 3, "customer"))!, "Escape");
        await until(() => cell(table, 3, "customer").textContent === "Cat", "escape goes back to the saved value");
        if ((await db.get("people", 3))["customer"] !== "Cat") throw new Error("refused value stored");
      } finally {
        table.remove();
      }
    },
  ],
  [
    "ui-table editing, batch mode: changes are marked, survive a redraw, Tab moves on, Discard and Save changes",
    async () => {
      const { table, db } = await setup("batch");
      const bar = (): HTMLElement => table.querySelector<HTMLElement>(".ui-table__edits")!;
      try {
        await until(() => !!bar(), "bar");
        if (!bar().hidden) throw new Error("bar shown with no changes");
        const td = cell(table, 1, "customer");
        const input = await open(td);
        type(input, "Bo Bo");
        key(input, "Tab");
        const paid = cell(table, 1, "paid");
        await until(() => !!paid.querySelector(".ui-table__editor input[type=checkbox]"), "Tab edits the next cell");
        key(paid.querySelector(".ui-table__editor input")!, "Escape");
        if (!cell(table, 1, "customer").hasAttribute("data-ui-changed")) throw new Error("changed cell not marked");
        if (bar().hidden || !bar().textContent?.includes("Changed rows: 1")) throw new Error(`bar: ${bar().textContent}`);
        // A redraw (sorted) keeps the draft on its row.
        const sort = [...table.querySelectorAll<HTMLElement>("thead th button")].find((b) => b.textContent?.includes("Code"))!;
        sort.click();
        sort.click();
        await until(() => table.querySelector("tbody tr")?.getAttribute("data-key") === "3", "sorted descending");
        await until(() => cell(table, 1, "customer").textContent === "Bo Bo" && cell(table, 1, "customer").hasAttribute("data-ui-changed"), "draft kept after redraw");
        [...bar().querySelectorAll("button")].find((b) => b.textContent === "Discard changes")!.click();
        if (cell(table, 1, "customer").textContent !== "Ann" || !bar().hidden) throw new Error("discard");
        const td1 = cell(table, 1, "customer");
        type(await open(td1), "Bo Bo");
        key(editor(td1)!, "Enter");
        [...bar().querySelectorAll("button")].find((b) => b.textContent === "Save changes")!.click();
        await until(() => note(table) === "Saved rows: 1.", `saved, got "${note(table)}"`);
        if ((await db.get("people", 1))["customer"] !== "Bo Bo" || !bar().hidden) throw new Error("batch save");
      } finally {
        table.remove();
      }
    },
  ],
];
