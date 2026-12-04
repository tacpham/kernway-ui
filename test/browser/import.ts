// ui-import end to end: a CSV file, its columns matched by name, an invalid cell fixed in the
// preview, duplicates overwritten through a server job, the report in the file's row numbers.
import "../../src/components/import/ui-import.ts";
import type { UiImport } from "../../src/components/import/ui-import.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiAdapter, UiImportRequest } from "../../src/data/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const importTests: [string, () => Promise<void>][] = [
  [
    "ui-import: file, mapping, a fixed cell, a server job with duplicates, the report",
    async () => {
      const sent: UiImportRequest[] = [];
      const memory = new UiMemoryAdapter({ customers: [] });
      const adapter: UiAdapter = {
        list: (r, q, o) => memory.list(r, q, o),
        get: (r, id, o) => memory.get(r, id, o),
        create: (r, d) => memory.create(r, d),
        update: (r, id, d, v) => memory.update(r, id, d, v),
        remove: (r, id, v) => memory.remove(r, id, v),
        startImport: async (_r, request) => (sent.push(request), { jobId: "j1" }),
        job: async () => ({ status: "done", progress: 1, result: { url: "https://files.test/failed.csv", report: { done: 2, failed: [{ row: 3, path: "/email", code: "format", params: { format: "email" } }] } } }),
      };
      const client = new UiDataClient(adapter);
      const imp = document.createElement("ui-import") as UiImport;
      imp.schema = {
        resource: "customers",
        type: "object",
        required: ["code", "name"],
        properties: {
          code: { type: "string", title: "Code", "x-ui-unique": true },
          name: { type: "string", title: "Name", minLength: 2 },
          email: { type: "string", title: "Email" },
        },
      } as never;
      imp.data = client;
      const stage = document.getElementById("stage")!;
      stage.append(imp);
      let done: unknown = null;
      imp.addEventListener("ui-import-done", (e) => (done = (e as CustomEvent).detail.report));
      const revision = client.revision("customers").peek();
      const button = (text: string): HTMLButtonElement | undefined => [...imp.querySelectorAll("button")].find((b) => b.textContent?.startsWith(text));
      try {
        await imp.load(new File(["Code,Full name,E-mail,Notes\nC1,Ann Lee,ann@x.test,a\nC2,B,bo@x.test,b\nC3,Cy Ode,bad,c\n"], "c.csv"));
        const selects = [...imp.querySelectorAll<HTMLSelectElement>(".ui-import__field")].map((s) => s.value);
        if (selects.join() !== "code,name,email,") throw new Error(`guessed mapping: ${selects.join()}`);
        button("Next")!.click();
        await until(() => !!imp.querySelector(".ui-import__preview"), "the preview");
        const name = imp.querySelector<HTMLInputElement>("input[aria-label='Name, row 2']")!;
        if (name.getAttribute("aria-invalid") !== "true" || !name.getAttribute("aria-describedby")) throw new Error("row 2's name is marked invalid");
        if (!button("Import 2 rows (1 with errors left out)")) throw new Error(`send button: ${imp.querySelector("[data-ui-primary]")?.textContent}`);
        name.value = "Bo Chen";
        name.dispatchEvent(new Event("change"));
        if (name.hasAttribute("aria-invalid") || !button("Import 3 rows")) throw new Error("fixed in place");
        const overwrite = imp.querySelector<HTMLInputElement>("input[type=radio][value=overwrite]")!;
        overwrite.click();
        button("Import 3 rows")!.click();
        await until(() => done !== null, "the report");
        const r = sent[0]!;
        if (JSON.stringify(r) !== JSON.stringify({ rows: [{ code: "C1", name: "Ann Lee", email: "ann@x.test" }, { code: "C2", name: "Bo Chen", email: "bo@x.test" }, { code: "C3", name: "Cy Ode", email: "bad" }], duplicates: "overwrite", key: "code" })) {
          throw new Error(`request ${JSON.stringify(r)}`);
        }
        const text = imp.textContent ?? "";
        if (!text.includes("2 rows imported.") || !text.includes("Row 3 · Email")) throw new Error(`report: ${text}`);
        if (imp.querySelector<HTMLAnchorElement>(".ui-import__download")?.href !== "https://files.test/failed.csv") throw new Error("failed rows file");
        if (client.revision("customers").peek() === revision) throw new Error("the resource is read again");
      } finally {
        imp.remove();
      }
    },
  ],
];
