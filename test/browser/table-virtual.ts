// ui-table virtual mode with a million rows: the DOM stays small, the scrollbar reaches every row,
// and only the blocks in view are read.
import "../../src/components/table/ui-table.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { UiDataClient } from "../../src/data/client.ts";
import type { UiAdapter } from "../../src/data/types.ts";

const until = async (ok: () => boolean, what: string, state: () => string = () => ""): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what} ${state()}`);
};

export const tableVirtualTests: [string, () => Promise<void>][] = [
  [
    "ui-table virtual: a million rows, small DOM, any row by the scrollbar",
    async () => {
      const total = 1_000_000;
      const offsets: number[] = [];
      const adapter: UiAdapter = {
        list: async (_r, q) => {
          offsets.push(q.offset ?? -1);
          const offset = q.offset ?? 0;
          return { items: Array.from({ length: Math.min(q.limit ?? 100, total - offset) }, (_, k) => ({ id: offset + k + 1, code: `R${offset + k + 1}` })), total };
        },
        get: () => Promise.reject(new Error("no")),
        create: () => Promise.reject(new Error("no")),
        update: () => Promise.reject(new Error("no")),
        remove: () => Promise.reject(new Error("no")),
      };
      const table = document.createElement("ui-table") as UiTable;
      table.schema = { resource: "rows", type: "object", properties: { code: { type: "string", title: "Code" } }, "x-ui-table": { mode: "virtual" } } as never;
      table.data = new UiDataClient(adapter);
      document.getElementById("stage")?.append(table);
      const scroll = table.querySelector<HTMLElement>(".ui-table__scroll")!;
      const grid = table.querySelector("table")!;
      const ids = (): number[] => [...table.querySelectorAll<HTMLElement>("tbody tr[data-index]")].map((tr) => Number(tr.getAttribute("aria-rowindex")) - 1);
      try {
        await until(() => ids()[0] === 1, "the first rows");
        if (grid.getAttribute("aria-rowcount") !== String(total + 1)) throw new Error(`aria-rowcount ${grid.getAttribute("aria-rowcount")}`);
        await new Promise((r) => setTimeout(r, 200));
        if (offsets[0] !== 0 || offsets.some((o) => o > 100)) throw new Error(`first reads, the top blocks only: ${offsets.join()}`);

        offsets.length = 0;
        scroll.scrollTop = 0.9 * (scroll.scrollHeight - scroll.clientHeight);
        const state = (): string => `(rows ${ids()[0]}..${ids().at(-1)}, top ${scroll.scrollTop}, height ${scroll.scrollHeight}, view ${scroll.clientHeight}, reads ${offsets.join()})`;
        await until(() => ids().length > 0 && Math.abs(ids()[0]! - 900_000) < 30, "rows near 900,000", state);
        if (table.querySelectorAll("tbody tr").length > 100) throw new Error("more than 100 rows in the DOM");
        if (offsets.length > 4 || offsets.some((o) => Math.abs(o - 900_000) > 200)) throw new Error(`reads near 900,000 only: ${offsets.join()}`);

        scroll.scrollTop = scroll.scrollHeight;
        await until(() => ids().at(-1) === total, "the last row", state);
      } finally {
        table.remove();
      }
    },
  ],
];
