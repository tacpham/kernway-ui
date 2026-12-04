// ui-table row grouping: Group lists the groupable columns; grouped, the table reads only the groups
// (count and subtotals), opens one to read its rows a page at a time, keeps it open across a data
// change, and goes back to plain rows with "No grouping".
import "../../src/components/table/ui-table.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiListQuery } from "../../src/data/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const tableGroupTests: [string, () => Promise<void>][] = [
  [
    "ui-table grouping: groups with counts and subtotals, opened lazily, Show more, closed by No grouping",
    async () => {
      const statuses = ["new", "paid", "paid", "shipped", null];
      const rows = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, version: 1, code: `R${String(i + 1).padStart(2, "0")}`, status: statuses[i % 5], total: 10 * (i + 1), on: `2026-0${1 + (i % 3)}-1${i % 9}` }));
      const asked: UiListQuery[] = [];
      const db = new UiMemoryAdapter({ rows }, { onRequest: (c) => void (c.query && asked.push(c.query)) });
      const client = new UiDataClient(db);
      const table = document.createElement("ui-table") as UiTable;
      table.setAttribute("lang", "en-US");
      table.schema = {
        resource: "rows",
        type: "object",
        properties: {
          code: { type: "string", title: "Code", "x-ui-sortable": true },
          status: { type: "string", title: "Status", enum: ["new", "paid", "shipped"], "x-ui-options": { labels: { new: "New", paid: "Paid", shipped: "Shipped" } } },
          total: { type: "number", title: "Total" },
          on: { type: "string", format: "date", title: "On" },
        },
        "x-ui-table": {
          pageSize: 5,
          columns: [{ field: "code", "x-ui-sortable": true }, { field: "status", "x-ui-groupable": true }, { field: "total", aggregate: "sum" }, { field: "on", "x-ui-groupable": "month" }],
        },
      } as never;
      table.data = client;
      document.getElementById("stage")?.append(table);
      const menu = (): HTMLElement => document.querySelector<HTMLElement>("body > ui-menu")!;
      const pickMenu = async (text: string): Promise<void> => {
        await new Promise((r) => setTimeout(r, 350));
        table.querySelector<HTMLButtonElement>(".ui-table__group-by")!.click();
        await until(() => !!menu()?.matches(":popover-open"), "group menu");
        const item = [...menu().querySelectorAll<HTMLElement>("[role^=menuitem]")].find((i) => i.textContent?.includes(text));
        if (!item) throw new Error(`no "${text}" in ${menu().textContent}`);
        item.click();
      };
      const toggles = (): HTMLButtonElement[] => [...table.querySelectorAll<HTMLButtonElement>(".ui-table__group-toggle")];
      try {
        await until(() => table.querySelectorAll("tbody tr").length === 5, "plain rows");
        const button = table.querySelector<HTMLButtonElement>(".ui-table__group-by")!;
        if (button.hidden || button.textContent !== "Group") throw new Error("group button");
        asked.length = 0;
        await pickMenu("Status");
        await until(() => toggles().length === 4, `4 groups, got ${toggles().length}`);
        if ((button.textContent as string) !== "Group: Status") throw new Error(button.textContent ?? "");
        const q = asked.at(-1)!;
        if (q.limit !== 0 || JSON.stringify(q.group) !== JSON.stringify([{ field: "status" }]) || !q.aggregate?.some((a) => a.field === "id" && a.op === "count")) throw new Error(`groups query: ${JSON.stringify(q)}`);
        // No value first, then by key; each with its count and its subtotal under Total.
        const names = toggles().map((b) => b.getAttribute("aria-label"));
        if (JSON.stringify(names) !== JSON.stringify(["No value, 5 rows", "New, 5 rows", "Paid, 10 rows", "Shipped, 5 rows"])) throw new Error(JSON.stringify(names));
        const paidRow = toggles()[2]!.closest("tr")!;
        const paidSum = rows.filter((r) => r.status === "paid").reduce((s, r) => s + r.total, 0);
        if (!paidRow.textContent?.includes(new Intl.NumberFormat("en-US").format(paidSum))) throw new Error(`subtotal: ${paidRow.textContent}`);
        if (!(table.querySelector(".ui-table__pager") as HTMLElement | null)?.hidden) throw new Error("pager shown while grouped");
        // Open Paid: its first 5 rows, then Show more.
        toggles()[2]!.click();
        await until(() => table.querySelectorAll("tbody tr[data-index]").length === 5, "paid rows");
        if (toggles()[2]!.getAttribute("aria-expanded") !== "true") throw new Error("expanded state");
        const read = asked.at(-1)!;
        if (read.page !== 1 || read.size !== 5 || JSON.stringify(read.filter) !== JSON.stringify({ status: "paid" })) throw new Error(`group rows query: ${JSON.stringify(read)}`);
        const more = table.querySelector<HTMLButtonElement>("[data-ui-action='group-more']")!;
        if (more.textContent !== "Show more (5 of 10)") throw new Error(more.textContent ?? "");
        more.click();
        await until(() => table.querySelectorAll("tbody tr[data-index]").length === 10 && !table.querySelector("[data-ui-action='group-more']"), "all paid rows");
        // The rows are the table's own: indexes run through the drawn rows.
        const indexes = [...table.querySelectorAll<HTMLElement>("tbody tr[data-index]")].map((tr) => tr.dataset["index"]).join(",");
        if (indexes !== "0,1,2,3,4,5,6,7,8,9") throw new Error(indexes);
        // A data change keeps Paid open and reads it again.
        const first = rows.find((r) => r.status === "paid")!;
        await client.patch("rows", first, { status: "new" });
        await until(() => table.querySelectorAll("tbody tr[data-index]").length === 9 && toggles()[2]?.getAttribute("aria-label") === "Paid, 9 rows", "re-read after a change");
        // Closing it, then month buckets on a date column.
        toggles()[2]!.click();
        await until(() => !table.querySelector("tbody tr[data-index]"), "closed");
        await pickMenu("On");
        await until(() => toggles().length === 3 && toggles()[0]!.textContent?.startsWith("January 2026") === true, `months, got ${toggles()[0]?.textContent}`);
        toggles()[1]!.click();
        await until(() => table.querySelectorAll("tbody tr[data-index]").length === 5, "february rows");
        if (JSON.stringify(asked.at(-1)!.filter) !== JSON.stringify({ on: { gte: "2026-02-01", lt: "2026-03-01" } })) throw new Error(JSON.stringify(asked.at(-1)!.filter));
        await pickMenu("No grouping");
        await until(() => !toggles().length && table.querySelectorAll("tbody tr[data-index]").length === 5, "plain rows again");
        if ((button.textContent as string) !== "Group") throw new Error("button text back");
      } finally {
        menu()?.hidePopover?.();
        table.remove();
      }
    },
  ],
];
