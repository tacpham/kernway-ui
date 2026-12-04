// ui-table: the app sets rows per page (to fit its screen) over the schema's pageSize.
import "../../src/components/table/ui-table.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { memoryAdapter } from "../../src/testing/index.ts";

const equal = (actual: unknown, expected: unknown, what: string): void => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
};
const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const tableSizeTests: [string, () => Promise<void>][] = [
  [
    "ui-table pageSize: the app's size wins over the schema's",
    async () => {
      const rows = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}` }));
      const table = document.createElement("ui-table") as UiTable;
      table.schema = { resource: "items", type: "object", properties: { name: { type: "string", title: "Name" } }, "x-ui-table": { pageSize: 10 } } as never;
      table.data = new UiDataClient(memoryAdapter({ items: rows }));
      document.getElementById("stage")?.append(table);
      const shown = () => table.querySelectorAll("tbody tr[data-ui-key], tbody tr[aria-rowindex]").length || table.querySelectorAll("tbody tr").length;
      try {
        await until(() => shown() === 10, "10 rows from the schema");
        equal(table.pageSize, 10, "the schema's size");
        table.pageSize = 7;
        await until(() => shown() === 7, "7 rows once the app sets it");
        equal(table.pageSize, 7, "the app's size");
      } finally {
        table.remove();
      }
    },
  ],
];
