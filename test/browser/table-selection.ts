// ui-table selection when the search or filter changes (components.md 2.5): rows picked by id stay
// and the bar asks whether to keep them; "all matching" is dropped, and Undo brings back both it and
// the filter it was made under.
import "../../src/components/table/ui-table.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const tableSelectionTests: [string, () => Promise<void>][] = [
  [
    "ui-table selection: a filter change asks about picked rows, drops all matching with an undo",
    async () => {
      const rows = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, code: `C${i + 1}` }));
      const table = document.createElement("ui-table") as UiTable;
      table.schema = {
        resource: "rows",
        type: "object",
        properties: { code: { type: "string" } },
        "x-ui-table": { pageSize: 10, selection: "multi", columns: [{ field: "code", "x-ui-filterable": "text" }] },
      } as never;
      table.data = new UiDataClient(new UiMemoryAdapter({ rows }));
      document.getElementById("stage")?.append(table);
      const bar = (): HTMLElement => table.querySelector<HTMLElement>(".ui-table__bulk")!;
      const action = (name: string): HTMLButtonElement | null => bar().querySelector<HTMLButtonElement>(`[data-ui-action="${name}"]`);
      const filter = (text: string): void => {
        const box = table.querySelector<HTMLInputElement>(".ui-table__filters input")!;
        box.value = text;
        box.dispatchEvent(new Event("input", { bubbles: true }));
      };
      const rowCount = (): number => table.querySelectorAll("tbody tr[data-index]").length;
      try {
        await until(() => rowCount() === 10, "first page");
        table.querySelector<HTMLInputElement>("tbody .ui-table__check")!.click();
        await until(() => !bar().hidden && !action("keep-selection"), "one row selected, no question");

        // Picked rows: kept, and asked about.
        filter("C2");
        await until(() => rowCount() === 10 && !!action("keep-selection"), "asked after the filter changed");
        if (!bar().textContent?.includes("1 selected")) throw new Error(`still selected: ${bar().textContent}`);
        action("keep-selection")!.click();
        await until(() => !action("keep-selection") && !bar().hidden, "kept, question gone");

        // All matching: dropped, then undone with its filter.
        table.querySelector<HTMLInputElement>("thead .ui-table__check")!.click();
        await until(() => !!action("select-matching"), "offer to select all matching");
        action("select-matching")!.click();
        await until(() => !!bar().textContent?.includes("All 11"), `all matching selected: ${bar().textContent}`);
        filter("C");
        await until(() => rowCount() === 10 && !!action("undo-filter"), "all matching dropped");
        if (table.querySelector("tbody .ui-table__check:checked")) throw new Error("no row stays checked");
        action("undo-filter")!.click();
        await until(() => rowCount() === 10 && !!bar().textContent?.includes("All 11"), `undone: ${bar().textContent}`);
        const box = table.querySelector<HTMLInputElement>(".ui-table__filters input")!;
        if (box.value !== "C2") throw new Error(`filter box back to C2: ${box.value}`);
        if (action("undo-filter")) throw new Error("the question is answered");
      } finally {
        table.remove();
      }
    },
  ],
];
