// ui-table row expansion: a nested table read once per row, → / ← on the ▸ button, an app's
// renderer with one row open at a time, and a virtual table whose scroll does not move.
import "../../src/components/table/ui-table.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { registerRowRenderer } from "../../src/dom/index.ts";
import { UiDataClient } from "../../src/data/client.ts";
import type { UiAdapter, UiRecord } from "../../src/data/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

/** An adapter over `rows(resource)`, counting the reads of each resource. */
function counting(rows: (resource: string) => UiRecord[]): { adapter: UiAdapter; reads: Map<string, number> } {
  const reads = new Map<string, number>();
  const no = (): Promise<never> => Promise.reject(new Error("no"));
  return {
    reads,
    adapter: {
      list: async (resource, q) => {
        reads.set(resource, (reads.get(resource) ?? 0) + 1);
        const all = rows(resource);
        const offset = q.offset ?? ((q.page ?? 1) - 1) * (q.size ?? 20);
        return { items: all.slice(offset, offset + (q.limit ?? q.size ?? 20)), total: all.length };
      },
      get: no,
      create: no,
      update: no,
      remove: no,
    },
  };
}

function mount(schema: unknown, adapter: UiAdapter): UiTable {
  const table = document.createElement("ui-table") as UiTable;
  table.schema = schema as never;
  table.data = new UiDataClient(adapter);
  document.getElementById("stage")?.append(table);
  return table;
}

export const tableExpandTests: [string, () => Promise<void>][] = [
  [
    "ui-table expand: a nested table read once per row, → and ← on the button",
    async () => {
      const { adapter, reads } = counting((r) =>
        r === "orders" ? [1, 2, 3].map((id) => ({ id, code: `O${id}` })) : [1, 2].map((n) => ({ id: n, item: `${r} item ${n}` })),
      );
      const table = mount(
        {
          resource: "orders",
          type: "object",
          properties: { code: { type: "string" } },
          "x-ui-table": { expand: { type: "table", resource: "orders/{id}/lines", schema: { properties: { item: { type: "string", "x-ui-sortable": true } } } } },
        },
        adapter,
      );
      const button = (id: number) => table.querySelector<HTMLElement>(`tr[data-key="${id}"] .ui-table__expander`)!;
      const details = () => table.querySelectorAll(".ui-table__grid > tbody > .ui-table__detail");
      try {
        await until(() => !!button(1), "rows");
        button(1).click();
        await until(() => details().length === 1 && details()[0]!.textContent!.includes("orders/1/lines item 2"), "row 1's lines");
        if (button(1).getAttribute("aria-expanded") !== "true") throw new Error("aria-expanded true");
        if (document.getElementById(button(1).getAttribute("aria-controls") ?? "") !== details()[0]!.firstElementChild) throw new Error("aria-controls names the details");
        // A click in the nested table (its sort) is its own: the outer table reads nothing.
        const outer = reads.get("orders");
        details()[0]!.querySelector<HTMLElement>("[data-ui-action=sort]")!.click();
        await until(() => (reads.get("orders/1/lines") ?? 0) === 2, "the nested table sorted");
        if (reads.get("orders") !== outer) throw new Error("the outer table read again");

        button(1).click();
        await until(() => details().length === 0, "row 1 closed");
        button(1).click();
        await until(() => details().length === 1, "row 1 open again");
        if (reads.get("orders/1/lines") !== 2) throw new Error(`no new read on opening again: ${reads.get("orders/1/lines")}`);

        button(2).focus();
        button(2).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
        await until(() => details().length === 2, "→ opens row 2");
        button(2).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }));
        await until(() => details().length === 1, "← closes row 2");
        if (document.activeElement !== button(2)) throw new Error("focus stays on the button");
      } finally {
        table.remove();
      }
    },
  ],
  [
    "ui-table expand: an app's renderer, one row at a time; a virtual table keeps its scroll",
    async () => {
      let made = 0;
      registerRowRenderer("test-note", (host, row) => {
        made++;
        const p = document.createElement("p");
        p.textContent = `note ${String(row["id"])}`;
        p.style.blockSize = "120px";
        host.append(p);
      });
      const { adapter } = counting(() => Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, code: `R${i + 1}` })));
      const table = mount(
        { resource: "rows", type: "object", properties: { code: { type: "string" } }, "x-ui-table": { mode: "virtual", rowClick: "expand", expand: { type: "test-note", single: true } } },
        adapter,
      );
      const scroll = table.querySelector<HTMLElement>(".ui-table__scroll")!;
      const row = (id: number) => table.querySelector<HTMLElement>(`tr[data-key="${id}"]`);
      const notes = () => [...table.querySelectorAll(".ui-table__detail")].map((d) => d.textContent);
      try {
        await until(() => !!row(1), "rows");
        scroll.scrollTop = 300 * 40;
        await until(() => [...table.querySelectorAll<HTMLElement>("tr[data-key]")].length > 5 && !row(1), "scrolled");
        const first = table.querySelectorAll<HTMLElement>("tbody tr[data-key]")[6]!;
        const id = Number(first.dataset["key"]);
        const top = scroll.scrollTop;
        const height = scroll.scrollHeight;
        first.querySelector("td:last-child")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await until(() => notes().join() === `note ${id}`, `row ${id} open by a row click`);
        await new Promise((r) => setTimeout(r, 100));
        if (Math.abs(scroll.scrollTop - top) > 1 || Math.abs(scroll.scrollHeight - height) > 1) {
          throw new Error(`the scroll moved: top ${top} → ${scroll.scrollTop}, height ${height} → ${scroll.scrollHeight}`);
        }
        row(id + 1)!.querySelector(".ui-table__expander")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await until(() => notes().join() === `note ${id + 1}`, "single: the other row closes");
        row(id)!.querySelector(".ui-table__expander")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await until(() => notes().join() === `note ${id}`, "row reopened");
        if (made !== 2) throw new Error(`the renderer runs once per row: ${made}`);
      } finally {
        table.remove();
      }
    },
  ],
];
