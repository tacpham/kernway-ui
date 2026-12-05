// ui-page and bulk actions: a selection's button the app does not take runs on the server
// (POST /{resource}/actions/{name}); the list is read again, the selection cleared, the outcome said
// (with the rows that failed). An app that calls preventDefault keeps the action to itself.
import "../../src/components/page/ui-page.ts";
import type { UiPage } from "../../src/components/page/ui-page.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 120; i++) {
    if (ok()) return;
    await tick(25);
  }
  throw new Error(`timed out: ${what}`);
};

export const bulkTests: [string, () => Promise<void>][] = [
  [
    "ui-page: bulk actions run on the server, the list read again, the outcome said; preventDefault keeps one",
    async () => {
      const rows = Array.from({ length: 4 }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, status: "active", version: 1 }));
      const memory = new UiMemoryAdapter({ products: rows }, {
        actions: {
          archive: (r) => {
            if (r["id"] === 2) throw new Error("in an open order");
            return { ...r, status: "archived" };
          },
        },
      });
      const page = document.createElement("ui-page") as UiPage;
      page.template = "list";
      page.data = new UiDataClient(memory);
      page.schema = {
        type: "object",
        resource: "products",
        title: "Products",
        properties: { name: { type: "string" }, status: { type: "string" } },
        "x-ui-table": { selection: "multi", columns: [{ field: "name" }, { field: "status" }], bulkActions: [{ name: "archive", label: "Archive" }, { name: "label", label: "Print labels" }] },
      } as unknown as UiSchema;
      document.getElementById("stage")!.append(page);
      const taken: string[] = [];
      page.addEventListener("ui-bulk-action", (e) => {
        const name = (e as CustomEvent<{ name: string }>).detail.name;
        if (name === "label") {
          e.preventDefault();
          taken.push(name);
        }
      });
      const button = (label: string): HTMLButtonElement => [...page.querySelectorAll<HTMLButtonElement>(".ui-table__bulk button")].find((x) => x.textContent === label)!;
      const statuses = (): string => [...page.querySelectorAll("tbody tr[data-index]")].map((r) => r.textContent?.includes("archived") ? "a" : "-").join("");
      try {
        await until(() => page.querySelectorAll("tbody tr[data-index]").length === 4, "the list");
        page.querySelector<HTMLInputElement>("thead .ui-table__check")!.click();
        await until(() => !!button("Archive"), "the selection bar");
        button("Print labels").click();
        await tick(50);
        if (taken.join() !== "label" || statuses() !== "----") throw new Error(`the app's own action: ${taken} ${statuses()}`);
        button("Archive").click();
        await until(() => statuses() === "a-aa", `archived but row 2: ${statuses()}`);
        const message = page.querySelector<HTMLElement>("[role=status]")!;
        await until(() => message.textContent === "Done for 3 row(s); 1 could not be changed.", `said: ${message.textContent}`);
        if (message.dataset["uiTone"] !== "danger") throw new Error("a partial failure is a danger tone");
        if (page.querySelector("tbody .ui-table__check:checked")) throw new Error("selection cleared");
      } finally {
        page.remove();
      }
    },
  ],
];
