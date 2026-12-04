// ui-table's export menu: Print builds its own document (text only, cells as the table shows them),
// and a format an app registers is listed. Nothing is printed or downloaded here.
import { openExportMenu } from "../../src/components/table/table-menus.ts";
import { printContent } from "../../src/components/table/table-print.ts";
import { registerExporter } from "../../src/components/table/table-exporters.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

export const tablePrintTests: [string, () => Promise<void>][] = [
  [
    "ui-table export: the print document, and a registered format in the menu",
    async () => {
      const columns = [
        { field: "code", title: "Code", schema: { type: "string" } },
        { field: "total", title: "Total", schema: { type: "number", widget: "money" } },
      ] as never;
      const doc = document.implementation.createHTMLDocument("print");
      const parts = printContent(doc, [{ code: "<b>C1</b>", total: 1234.5 }], columns, "en-US", "Orders", ["Yes", "No"]);
      doc.body.append(...parts);
      const cells = [...doc.querySelectorAll("td")].map((td) => `${td.textContent}${td.className ? `.${td.className}` : ""}`);
      if (doc.querySelector("h1")?.textContent !== "Orders" || doc.querySelector("b")) throw new Error(`title, text only: ${doc.body.innerHTML}`);
      if (cells.join("|") !== "<b>C1</b>|1,234.50.num") throw new Error(`cells: ${cells.join("|")}`);
      if ([...doc.querySelectorAll("thead th")].map((th) => th.textContent).join() !== "Code,Total") throw new Error("header row");

      registerExporter("test-xml", { label: "XML (test)", extension: "xml", type: "application/xml", write: () => "<rows/>" });
      const anchor = document.createElement("button");
      const note = document.createElement("span");
      document.getElementById("stage")?.append(anchor, note);
      try {
        openExportMenu(
          {
            element: anchor,
            locale: "en",
            resource: "orders",
            client: new UiDataClient(new UiMemoryAdapter({ orders: [] })),
            columns,
            rows: [],
            selected: 0,
            selection: { ids: [] },
            base: {},
            key: () => 1,
            note,
          },
          anchor,
        );
        await new Promise((r) => setTimeout(r, 50));
        const labels = [...document.querySelectorAll("[role=menuitem]")].map((i) => i.textContent?.trim());
        for (const want of ["Excel (XLSX)", "XML (test)", "Print"]) if (!labels.includes(want)) throw new Error(`menu has ${want}: ${labels.join(" | ")}`);
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      } finally {
        await new Promise((r) => setTimeout(r, 50));
        document.querySelectorAll("ui-menu").forEach((m) => m.remove());
        anchor.remove();
        note.remove();
      }
    },
  ],
];
