// ui-table condition builder: Filter opens it, conditions on filterable columns (a value input by
// kind), all / any, a group inside; Apply sends $and / $or; the button counts them; clearing drops them.
import "../../src/components/table/ui-table.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

const pick = (select: HTMLSelectElement, value: string): void => {
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
};
const type = (input: HTMLInputElement, value: string): void => {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

export const tableWhereTests: [string, () => Promise<void>][] = [
  [
    "ui-table conditions: built all / any with a group, sent as $and / $or, counted, cleared",
    async () => {
      const rows = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, code: `C${i + 1}`, status: ["new", "paid", "sent"][i % 3]!, total: (i + 1) * 10, vip: i % 4 === 0 }));
      const sent: string[] = [];
      const db = new UiMemoryAdapter({ rows }, { onRequest: (c) => sent.push(JSON.stringify(c.query?.filter ?? null)) });
      const table = document.createElement("ui-table") as UiTable;
      table.setAttribute("lang", "en-US");
      table.schema = {
        resource: "rows",
        type: "object",
        properties: {
          code: { type: "string", title: "Code", "x-ui-filterable": "text" },
          status: { enum: ["new", "paid", "sent"], title: "Status", "x-ui-filterable": "enum" },
          total: { type: "integer", title: "Total", "x-ui-filterable": "range" },
          vip: { type: "boolean", title: "VIP", "x-ui-filterable": "boolean" },
        },
        "x-ui-table": { pageSize: 50 },
      } as never;
      table.data = new UiDataClient(db);
      document.getElementById("stage")?.append(table);
      const codes = (): string => [...table.querySelectorAll("tbody tr")].map((r) => r.querySelector("td")?.textContent).join(",");
      try {
        await until(() => table.querySelectorAll("tbody tr").length === 40, "rows");
        const button = table.querySelector<HTMLButtonElement>(".ui-table__where")!;
        if (button.hidden || button.textContent !== "Filter") throw new Error("button");
        button.click();
        await until(() => !!table.querySelector(".ui-where:not([hidden])"), "panel opens");
        const panel = table.querySelector<HTMLElement>(".ui-where")!;
        if (button.getAttribute("aria-expanded") !== "true" || button.getAttribute("aria-controls") !== panel.id) throw new Error("expanded");
        // status is paid
        panel.querySelector<HTMLButtonElement>(".ui-where__adds .ui-button")!.click();
        let row = panel.querySelector(".ui-where__row")!;
        if (document.activeElement !== row.querySelector(".ui-where__field")) throw new Error("focus on the new row");
        pick(row.querySelector<HTMLSelectElement>(".ui-where__field")!, "status");
        row = panel.querySelector(".ui-where__row")!;
        if ([...row.querySelector<HTMLSelectElement>(".ui-where__op")!.options].map((o) => o.value).join() !== "eq,ne,in,empty,filled") throw new Error("choice ops");
        pick(row.querySelector<HTMLSelectElement>(".ui-where__value")!, JSON.stringify("paid"));
        // AND (total at least 300 OR vip is Yes)
        [...panel.querySelectorAll<HTMLButtonElement>(".ui-where__adds .ui-button")].find((b) => b.textContent === "Add group")!.click();
        const group = panel.querySelector<HTMLElement>(".ui-where__group")!;
        if (group.getAttribute("aria-label") !== "Group 2" || group.querySelector<HTMLSelectElement>(".ui-where__match")!.value !== "any") throw new Error("group");
        let inner = group.querySelector(".ui-where__row")!;
        pick(inner.querySelector<HTMLSelectElement>(".ui-where__field")!, "total");
        inner = panel.querySelector(".ui-where__group .ui-where__row")!;
        pick(inner.querySelector<HTMLSelectElement>(".ui-where__op")!, "gte");
        inner = panel.querySelector(".ui-where__group .ui-where__row")!;
        const value = inner.querySelector<HTMLInputElement>(".ui-where__value")!;
        if (value.type !== "number") throw new Error("number input");
        type(value, "300");
        panel.querySelector<HTMLElement>(".ui-where__group")!.querySelector<HTMLButtonElement>(".ui-where__adds .ui-button")!.click();
        const second = panel.querySelectorAll(".ui-where__group .ui-where__row")[1]!;
        pick(second.querySelector<HTMLSelectElement>(".ui-where__field")!, "vip");
        const n = sent.length;
        [...panel.querySelectorAll<HTMLButtonElement>(".ui-where__actions .ui-button")].find((b) => b.textContent === "Apply")!.click();
        // paid: i % 3 == 1 → ids 2, 5, 8, …; total >= 300 → id >= 30; vip: i % 4 == 0 → ids 1, 5, 9, …
        await until(() => codes() === "C5,C17,C29,C32,C35,C38", `matching rows, got ${codes()}`);
        if (sent[n] !== JSON.stringify({ $and: [{ status: "paid" }, { $or: [{ total: { gte: 300 } }, { vip: true }] }] })) throw new Error(`sent ${sent[n]}`);
        if ((button.textContent as string) !== "Filter (3)") throw new Error(`count: ${button.textContent}`);
        const clear = table.querySelector<HTMLButtonElement>(".ui-table__toolbar .ui-table__button:not(.ui-table__where):not(.ui-table__columns):not(.ui-table__export)")!;
        if (clear.hidden || clear.textContent !== "Clear filters (3)") throw new Error(`clear: ${clear.textContent}`);
        // Closing keeps them; the clear button drops them, and the panel's draft too.
        button.click();
        if (!panel.hidden) throw new Error("closes");
        clear.click();
        await until(() => table.querySelectorAll("tbody tr").length === 40, "all rows again");
        if ((button.textContent as string) !== "Filter") throw new Error("count gone");
        button.click();
        await until(() => !panel.hidden, "reopens");
        if (panel.querySelectorAll(".ui-where__row").length !== 0) throw new Error("draft cleared");
      } finally {
        table.remove();
      }
    },
  ],
];
