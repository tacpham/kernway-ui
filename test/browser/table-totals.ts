// ui-table totals row: the server's totals over every matching row (not the page), following the
// filter, in pages and virtual mode.
import "../../src/components/table/ui-table.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const tableTotalsTests: [string, () => Promise<void>][] = [
  [
    "ui-table totals: the server's, over every matching row, in pages and virtual mode",
    async () => {
      const rows = Array.from({ length: 300 }, (_, i) => ({ id: i + 1, code: `C${i + 1}`, kind: i % 3 === 0 ? "a" : "b", amount: i + 1 }));
      const asked: string[] = [];
      const db = new UiMemoryAdapter({ rows }, { onRequest: (c) => asked.push(JSON.stringify(c.query?.aggregate ?? null)) });
      const table = document.createElement("ui-table") as UiTable;
      table.schema = {
        resource: "rows",
        type: "object",
        properties: { code: { type: "string", "x-ui-filterable": "text" }, kind: { type: "string" }, amount: { type: "integer" } },
        "x-ui-table": {
          pageSize: 10,
          columns: [{ field: "code", "x-ui-filterable": "text" }, { field: "kind", aggregate: "count" }, { field: "amount", aggregate: "sum" }],
        },
      } as never;
      table.data = new UiDataClient(db);
      document.getElementById("stage")?.append(table);
      const foot = () => [...table.querySelectorAll<HTMLElement>("tfoot td")].map((td) => td.textContent).join("|");
      try {
        await until(() => foot() === "Totals|300|45,150", `totals of all 300 rows, got ${foot()}`);
        const sum = table.querySelector<HTMLElement>("tfoot td:last-child")!;
        if (sum.title !== "Amount · Sum") throw new Error(`title ${sum.title}`);
        // A filter changes the totals (one read: rows and totals together).
        const n = asked.length;
        const box = table.querySelector<HTMLInputElement>("input[type=search][data-field], .ui-table__filters input")!;
        box.value = "C29";
        box.dispatchEvent(new Event("input", { bubbles: true }));
        // C29, C290..C299: 11 rows, 29 + 2945 = 2974.
        await until(() => foot() === "Totals|11|2,974", `filtered totals, got ${foot()}`);
        if (asked.length - n !== 1) throw new Error(`one read for rows and totals: ${asked.slice(n).join(" ")}`);

        // Virtual: the totals come with the first block only.
        asked.length = 0;
        table.mode = "virtual";
        await until(() => foot() === "Totals|11|2,974" && asked.length > 0, `virtual totals, got ${foot()}`);
        if (asked.slice(1).some((a) => a !== "null")) throw new Error(`totals asked once: ${asked.join(" ")}`);
      } finally {
        table.remove();
      }
    },
  ],
];
