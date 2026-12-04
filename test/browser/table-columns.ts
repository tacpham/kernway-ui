// ui-table column layout: drag a grip to resize, pinned columns stick, the layout is kept.
import "../../src/components/table/ui-table.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { memoryAdapter } from "../../src/testing/index.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};
const near = (a: number, b: number, what: string): void => {
  if (Math.abs(a - b) > 1.5) throw new Error(`${what}: expected ${b}, got ${a}`);
};

export const tableColumnTests: [string, () => Promise<void>][] = [
  [
    "ui-table columns: a grip drag resizes, pins stick, the layout is kept",
    async () => {
      const saved = new Map<string, unknown>();
      const store = { get: (k: string) => saved.get(k), set: (k: string, v: unknown) => (v === undefined ? saved.delete(k) : saved.set(k, v)) };
      const rows = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, code: `C${i + 1}`, name: `Name ${i + 1}`, city: "Lyon", total: i * 10 }));
      const table = document.createElement("ui-table") as UiTable;
      table.stateStore = store;
      table.style.inlineSize = "40rem";
      table.schema = {
        resource: "people",
        type: "object",
        properties: { code: { type: "string" }, name: { type: "string" }, city: { type: "string" }, total: { type: "number" } },
        "x-ui-table": { selection: "multi" },
      } as never;
      table.data = new UiDataClient(memoryAdapter({ people: rows }));
      document.getElementById("stage")?.append(table);
      const th = (field: string) => table.querySelector<HTMLElement>(`th[data-field="${field}"]`)!;
      try {
        await until(() => table.querySelectorAll("tbody tr[data-index]").length === 5, "rows");
        // Drag the grip of "name" 60 px wider.
        const cell = th("name");
        const grip = cell.querySelector<HTMLElement>(".ui-table__grip")!;
        const from = cell.getBoundingClientRect().width;
        const box = grip.getBoundingClientRect();
        const at = (x: number) => ({ bubbles: true, pointerId: 1, button: 0, clientX: x, clientY: box.top + 2 });
        grip.dispatchEvent(new PointerEvent("pointerdown", at(box.left)));
        cell.dispatchEvent(new PointerEvent("pointermove", at(box.left + 60)));
        cell.dispatchEvent(new PointerEvent("pointerup", at(box.left + 60)));
        await until(() => Math.abs(th("name").getBoundingClientRect().width - (from + 60)) < 1.5, `name 60 px wider than ${from}`).catch((e: Error) => {
          const heads = [...table.querySelectorAll<HTMLElement>("thead tr:first-child th")];
          throw new Error(`${e.message}: widths ${heads.map((h) => `${h.dataset["field"] ?? "-"}=${Math.round(h.getBoundingClientRect().width)}/${h.style.inlineSize}`).join(" ")}, saved ${JSON.stringify(saved.get("ui-table:people:columns"))}, table ${Math.round(table.querySelector("table")!.getBoundingClientRect().width)} sized=${table.querySelector("table")!.hasAttribute("data-ui-sized")}`);
        });
        const kept = saved.get("ui-table:people:columns") as { widths: Record<string, number> };
        near(kept.widths["name"]!, from + 60, "kept width");
        if (Object.keys(kept.widths).length !== 4) throw new Error("every column frozen at its width");

        // Pin "total" to the start: it comes first after the selection box and sticks.
        table.stateStore = { get: () => ({ ...kept, pinned: { total: "start" } }), set: store.set };
        await until(() => th("total").dataset["uiPin"] === "start", "total pinned");
        const heads = [...table.querySelectorAll<HTMLElement>("thead tr:first-child th")];
        if (heads[1]?.dataset["field"] !== "total") throw new Error(`order: ${heads.map((h) => h.dataset["field"]).join()}`);
        near(parseFloat(th("total").style.insetInlineStart), heads[0]!.getBoundingClientRect().width, "sticks after the selection box");
        const cellPin = table.querySelector<HTMLElement>("tbody tr[data-index] td:nth-child(2)")!;
        if (cellPin.dataset["uiPin"] !== "start" || getComputedStyle(cellPin).position !== "sticky") throw new Error("body cells stick too");

        // A right click on a title opens its menu; "Pin to end" moves the column to the end.
        table.stateStore = store;
        th("code").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
        let item: HTMLElement | undefined;
        await until(() => !!(item = [...document.querySelectorAll<HTMLElement>("[role=menuitemradio]")].find((b) => b.textContent?.includes("Pin to end") && b.checkVisibility())), "the column menu");
        item!.click();
        await until(() => th("code").dataset["uiPin"] === "end", "code pinned to the end");
        const last = [...table.querySelectorAll<HTMLElement>("thead tr:first-child th[data-field]")].at(-1);
        if (last?.dataset["field"] !== "code") throw new Error("code is the last column");
        if ((saved.get("ui-table:people:columns") as { pinned: Record<string, string> }).pinned["code"] !== "end") throw new Error("the pin is kept");

        // Drag the "city" title before "name" (code is pinned to the end now: name, city, total | code).
        const order = () => [...table.querySelectorAll<HTMLElement>("thead tr:first-child th[data-field]")].map((h) => h.dataset["field"]).join();
        const sorted = table.querySelector("[aria-sort]:not([aria-sort=none])");
        const city = th("city").getBoundingClientRect();
        const name = th("name").getBoundingClientRect();
        const y = city.top + city.height / 2;
        const p = (x: number) => ({ bubbles: true, pointerId: 2, button: 0, clientX: x, clientY: y });
        th("city").dispatchEvent(new PointerEvent("pointerdown", p(city.left + 10)));
        th("city").dispatchEvent(new PointerEvent("pointermove", p(city.left + 4)));
        th("city").dispatchEvent(new PointerEvent("pointermove", p(name.left + 4)));
        th("city").dispatchEvent(new PointerEvent("pointerup", p(name.left + 4)));
        th("city").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        await until(() => order() === "city,name,total,code", `city before name, got ${order()}`);
        if (table.querySelector("[aria-sort]:not([aria-sort=none])") !== sorted) throw new Error("the drag's click sorted");
      } finally {
        table.remove();
      }
    },
  ],
];
