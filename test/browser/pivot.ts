// ui-pivot: a value by rows and columns from three grouped requests, totals from the server, the
// selects (from the schema) change the axes and the value, `heat` shades the cells, a native table.
import "../../src/components/pivot/ui-pivot.ts";
import type { UiPivot } from "../../src/components/pivot/ui-pivot.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const pivotTests: [string, () => Promise<void>][] = [
  [
    "ui-pivot: cells and totals by two fields, selects change axes and value, heat shading",
    async () => {
      const sales = [
        { id: 1, region: "North", kind: "Tools", on: "2026-01-05", total: 10 },
        { id: 2, region: "North", kind: "Garden", on: "2026-02-05", total: 30 },
        { id: 3, region: "South", kind: "Tools", on: "2026-01-20", total: 5 },
        { id: 4, region: null, kind: "Garden", on: "2026-02-01", total: 7 },
        { id: 5, region: "South", kind: "Tools", on: "2026-01-21", total: 15 },
      ];
      const pivot = document.createElement("ui-pivot") as UiPivot;
      pivot.setAttribute("lang", "en-US");
      pivot.schema = {
        type: "object",
        properties: {
          region: { type: "string", title: "Region", "x-ui-groupable": true },
          kind: { type: "string", title: "Kind", "x-ui-groupable": true },
          on: { type: "string", format: "date", title: "On", "x-ui-groupable": "month" },
          total: { type: "number", title: "Total" },
        },
      } as never;
      pivot.data = new UiDataClient(new UiMemoryAdapter({ sales }));
      for (const [k, v] of Object.entries({ resource: "sales", rows: "region", columns: "on:month", value: "total:sum", label: "Sales", heat: "" })) pivot.setAttribute(k, v);
      document.getElementById("stage")?.append(pivot);
      const table = (): HTMLTableElement | null => pivot.querySelector("table");
      const grid = (): string[][] => [...(table()?.rows ?? [])].map((r) => [...r.cells].map((c) => c.textContent ?? ""));
      try {
        await until(() => !!table(), "table");
        if (table()!.caption?.textContent !== "Sales · Sum of Total") throw new Error(table()!.caption?.textContent ?? "");
        const g = grid();
        const want = [
          ["Region / On", "Jan 2026", "Feb 2026", "Total"],
          ["No value", "—", "7", "7"],
          ["North", "10", "30", "40"],
          ["South", "20", "—", "20"],
          ["Total", "30", "37", "67"],
        ];
        if (JSON.stringify(g) !== JSON.stringify(want)) throw new Error(JSON.stringify(g));
        if (table()!.querySelectorAll("th[scope=col]").length !== 4 || table()!.querySelectorAll("th[scope=row]").length !== 4) throw new Error("headers");
        const north = table()!.rows[2]!.cells[2] as HTMLElement;
        if (north.style.getPropertyValue("--_share") !== "100%" || !pivot.hasAttribute("data-ui-heat")) throw new Error(`heat: ${north.style.getPropertyValue("--_share")}`);
        // The selects: columns by kind, the value a count.
        const select = (name: string): HTMLSelectElement => [...pivot.querySelectorAll("label")].find((l) => l.textContent?.startsWith(name))!.querySelector("select")!;
        if (select("Columns").value !== "on:month") throw new Error("columns select shows the attribute");
        select("Columns").value = "kind";
        select("Columns").dispatchEvent(new Event("change"));
        select("Value").value = "count";
        select("Value").dispatchEvent(new Event("change"));
        await until(() => table()?.caption?.textContent === "Sales · Number of rows" && grid()[0]?.[1] === "Garden", `by kind, got ${JSON.stringify(grid())}`);
        const counts = grid();
        if (JSON.stringify(counts.at(-1)) !== JSON.stringify(["Total", "2", "3", "5"]) || pivot.getAttribute("value") !== "count") throw new Error(JSON.stringify(counts));
      } finally {
        pivot.remove();
      }
    },
  ],
];
