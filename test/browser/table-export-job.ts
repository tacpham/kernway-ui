// ui-table export past the client limit: a server job (backend-contract.md 9) with progress and
// Cancel, then a Download link; Cancel cancels the job on the server.
import { runExport } from "../../src/components/table/table-menus.ts";
import { UiDataClient } from "../../src/data/client.ts";
import type { UiAdapter, UiExportRequest, UiJob } from "../../src/data/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const tableExportJobTests: [string, () => Promise<void>][] = [
  [
    "ui-table export: past the limit, a server job with progress, Download, and Cancel",
    async () => {
      const total = 25_000;
      const asked: UiExportRequest[] = [];
      const cancelled: string[] = [];
      let states: UiJob[] = [];
      const adapter: UiAdapter = {
        list: async () => ({ items: [{ id: 1, code: "C1" }], total }),
        get: () => Promise.reject(new Error("no")),
        create: () => Promise.reject(new Error("no")),
        update: () => Promise.reject(new Error("no")),
        remove: () => Promise.reject(new Error("no")),
        startExport: async (_r, request) => (asked.push(request), { jobId: `j${asked.length}` }),
        job: async () => states.shift() ?? { status: "running", progress: 0.5 },
        cancelJob: async (id) => void cancelled.push(id),
      };
      const note = document.createElement("span");
      document.getElementById("stage")?.append(note);
      const host = {
        element: note,
        locale: "en",
        resource: "orders",
        client: new UiDataClient(adapter),
        columns: [{ field: "code", title: "Code", schema: { type: "string" } }] as never,
        rows: [{ id: 1, code: "C1" }],
        total,
        selected: 0,
        selection: { ids: [] },
        base: { sort: "-code", q: "c", filter: { status: "paid" } },
        key: (r: Record<string, unknown>) => r["id"] as number,
        note,
      };
      try {
        states = [{ status: "queued" }, { status: "running", progress: 0.42 }, { status: "done", progress: 1, result: { url: "https://files.test/e.csv" } }];
        const run = runExport(host, "csv", "all");
        await until(() => note.textContent?.includes("42%") === true && !!note.querySelector("[data-ui-action=cancel-export]"), `progress, got ${note.textContent}`);
        await run;
        const link = note.querySelector<HTMLAnchorElement>("a.ui-table__download");
        if (link?.href !== "https://files.test/e.csv") throw new Error(`download link: ${note.innerHTML}`);
        const r = asked[0]!;
        if (JSON.stringify(r) !== JSON.stringify({ format: "csv", columns: ["code"], sort: "-code", selection: { all: true, q: "c", filter: { status: "paid" }, except: [] }, locale: "en" })) {
          throw new Error(`request ${JSON.stringify(r)}`);
        }

        // Cancel: the job is cancelled on the server.
        states = [];
        const second = runExport(host, "json", "all");
        await until(() => !!note.querySelector("[data-ui-action=cancel-export]"), "a Cancel button");
        note.querySelector<HTMLButtonElement>("[data-ui-action=cancel-export]")!.click();
        await second;
        if (note.textContent !== "Export cancelled." || cancelled.join() !== "j2") throw new Error(`cancelled: ${note.textContent} ${cancelled.join()}`);
      } finally {
        note.remove();
      }
    },
  ],
];
