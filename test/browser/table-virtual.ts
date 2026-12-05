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
    "ui-table virtual: the header box selects every matching row (named so), and a bulk export asks for all of them",
    async () => {
      const total = 1_000_000;
      const adapter: UiAdapter = {
        list: async (_r, q) => {
          const offset = q.offset ?? 0;
          return { items: Array.from({ length: Math.min(q.limit ?? 100, total - offset) }, (_, k) => ({ id: offset + k + 1, code: `R${offset + k + 1}` })), total };
        },
        get: () => Promise.reject(new Error("no")),
        create: () => Promise.reject(new Error("no")),
        update: () => Promise.reject(new Error("no")),
        remove: () => Promise.reject(new Error("no")),
      };
      const table = document.createElement("ui-table") as UiTable;
      table.schema = { resource: "rows", type: "object", properties: { code: { type: "string", title: "Code" } }, "x-ui-table": { mode: "virtual", selection: "multi", bulkActions: ["export"] } } as never;
      table.data = new UiDataClient(adapter);
      table.style.inlineSize = "48rem";
      document.getElementById("stage")?.append(table);
      try {
        await until(() => table.querySelectorAll("tbody tr[data-index]").length > 0, "the first rows");
        const box = table.querySelector<HTMLInputElement>("thead [data-ui-action='select-page']")!;
        await until(() => !box.disabled, "the header box on");
        if (box.getAttribute("aria-label") !== "Select all matching rows") throw new Error(`label ${box.getAttribute("aria-label")}`);
        box.click();
        await until(() => box.checked && /1,000,000/.test(table.querySelector(".ui-table__count")?.textContent ?? ""), "all matching selected", () => table.querySelector(".ui-table__count")?.textContent ?? "no count");
        const req = table.selection.request();
        if (!("all" in req) || req.except.length) throw new Error(`request ${JSON.stringify(req)}`);
        table.querySelector<HTMLInputElement>("tbody tr[data-index] input[type=checkbox]")!.click();
        await until(() => box.indeterminate, "one row left out: some");
        box.click();
        await until(() => box.checked && !box.indeterminate, "all again");
        box.click();
        await until(() => !box.checked && !table.querySelector(".ui-table__count"), "none");
      } finally {
        table.remove();
      }
    },
  ],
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
      // Wide enough for the grid layout (the card layout hides plain titles; checked at the end).
      table.style.inlineSize = "48rem";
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

        // Grid keys past the drawn rows: Ctrl+Home, Ctrl+End, PageUp scroll to the row and focus it.
        const press = (key: string, ctrlKey = false): void => {
          document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey, bubbles: true, cancelable: true }));
        };
        const focused = (): number => Number(document.activeElement?.closest("tr")?.getAttribute("aria-rowindex") ?? 0) - 1;
        scroll.scrollTop = 0;
        await until(() => ids()[0] === 1, "back at the top", state);
        // Tab reaches the grid: one tab stop, in the header while no cell had focus.
        const stop = table.querySelectorAll<HTMLElement>("table [tabindex='0']");
        if (stop.length !== 1 || !stop[0]!.closest("thead")) throw new Error(`one tab stop in the header, got ${stop.length}`);
        stop[0]!.focus();
        press("ArrowDown");
        await until(() => focused() === 1, `ArrowDown from the header to row 1, at ${focused()}`, state);
        press("End", true);
        await until(() => focused() === total, `Ctrl+End to the last row, at ${focused()}`, state);
        press("PageUp");
        await until(() => focused() > total - 30 && focused() < total, `PageUp, at ${focused()}`, state);
        press("Home", true);
        await until(() => !!document.activeElement?.closest("thead") && ids()[0] === 1, "Ctrl+Home to the header", state);

        // The card layout hides a plain title: the tab stop moves to a cell that is shown.
        (document.activeElement as HTMLElement).blur();
        table.style.inlineSize = "20rem";
        scroll.scrollTop = 200;
        const shownStop = (): boolean => {
          const all = table.querySelectorAll<HTMLElement>("table [tabindex='0']");
          return all.length === 1 && all[0]!.checkVisibility();
        };
        await until(shownStop, "one tab stop, shown, in the card layout", state);
      } finally {
        table.remove();
      }
    },
  ],
];
