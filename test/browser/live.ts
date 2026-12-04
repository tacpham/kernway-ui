// Real time and offline: a table counts records others created ("1 new record", Show reads them);
// ui-page takes someone else's change into an untouched form, keeps unsaved changes and compares
// them (Keep mine / Use theirs), handles a save refused with 409 the same way; ui-offline says
// when the connection goes and comes back, with the writes waiting.
import "../../src/components/table/ui-table.ts";
import "../../src/components/page/ui-page.ts";
import "../../src/components/offline/ui-offline.ts";
import type { UiTable } from "../../src/components/table/ui-table.ts";
import type { UiPage } from "../../src/components/page/ui-page.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { makeConnection, resilient } from "../../src/data/resilient.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const until = async (ok: () => boolean, what: string, ms = 3000): Promise<void> => {
  for (const end = performance.now() + ms; !ok(); await new Promise((r) => setTimeout(r, 25))) if (performance.now() > end) throw new Error(`timed out: ${what}`);
};

const schema = {
  type: "object",
  resource: "notes",
  title: "Notes",
  properties: { id: { type: "integer", title: "ID", readOnly: true }, title: { type: "string", title: "Title" }, body: { type: "string", title: "Body" } },
  "x-ui-table": { columns: [{ field: "title" }, { field: "body" }], rowKey: "id" },
} as unknown as UiSchema;

export const liveTests: [string, () => Promise<void>][] = [
  [
    "real time: a table offers records others created, Show reads them; updates re-read in place",
    async () => {
      const memory = new UiMemoryAdapter({ notes: [{ id: 1, title: "First", body: "a", version: 1 }] });
      const client = new UiDataClient(memory);
      const table = document.createElement("ui-table") as UiTable;
      table.setAttribute("lang", "en-US");
      table.schema = schema;
      table.data = client;
      document.getElementById("stage")?.append(table);
      const rows = (): number => table.querySelectorAll("tbody tr").length;
      const news = (): HTMLElement => table.querySelector<HTMLElement>(".ui-table__news")!;
      try {
        await until(() => rows() === 1, "first rows");
        if (!news().hidden) throw new Error("no news at first");
        // Someone else adds two notes.
        for (const n of [2, 3]) {
          const made = await memory.create("notes", { title: `Note ${n}`, body: "" });
          client.receive({ resource: "notes", op: "create", id: made["id"] as number, version: 1 });
        }
        if (news().hidden || news().textContent !== "2 new record(s)Show" || rows() !== 1) throw new Error(`news: ${news().textContent} rows=${rows()}`);
        news().querySelector("button")!.click();
        await until(() => rows() === 3 && news().hidden === true, "shown");
        // Someone else edits a row: it changes in place, no news.
        const one = await memory.get("notes", 1);
        const edited = await memory.update("notes", 1, { ...one, title: "First, edited" }, 1);
        client.receive({ resource: "notes", op: "update", id: 1, version: edited["version"] as number });
        await until(() => table.querySelector("tbody")!.textContent!.includes("First, edited"), "edited in place");
        if (!news().hidden) throw new Error("an update is no news");
      } finally {
        table.remove();
      }
    },
  ],
  [
    "real time: ui-page takes a change into an untouched form, compares it with unsaved changes, and on 409",
    async () => {
      const memory = new UiMemoryAdapter({ notes: [{ id: 1, title: "Plan", body: "draft", version: 1 }] });
      const client = new UiDataClient(memory);
      const page = document.createElement("ui-page") as UiPage;
      page.setAttribute("lang", "en-US");
      page.schema = schema;
      page.data = client;
      document.getElementById("stage")?.append(page);
      const input = (name: string): HTMLInputElement => page.querySelector<HTMLInputElement>(`ui-text[path="/${name}"] input, [data-ui-path="/${name}"] input`) ?? [...page.querySelectorAll<HTMLInputElement>(".ui-page__detail input")].find((i) => i.closest("[path]")?.getAttribute("path") === `/${name}`)!;
      const notice = (): HTMLElement => page.querySelector<HTMLElement>(".ui-page__notice")!;
      const elsewhere = async (change: Record<string, unknown>, tell = true): Promise<void> => {
        const now = await memory.get("notes", 1);
        const saved = await memory.update("notes", 1, { ...now, ...change }, now["version"] as number);
        if (tell) client.receive({ resource: "notes", op: "update", id: 1, version: saved["version"] as number });
      };
      const type = (name: string, text: string): void => {
        const i = input(name);
        i.value = text;
        i.dispatchEvent(new Event("input", { bubbles: true }));
      };
      try {
        await until(() => page.querySelectorAll("tbody tr").length === 1, "table");
        await page.open(1);
        await until(() => !!input("title"), "form");
        // Untouched: takes the new version.
        await elsewhere({ title: "Plan B" });
        await until(() => input("title").value === "Plan B", "fresh value");
        if (!notice().hidden || page.querySelector(".ui-page__message")?.textContent !== "Showing the latest version of this record.") throw new Error("refreshed quietly");
        // Unsaved changes: kept, compared.
        type("body", "my words");
        await elsewhere({ title: "Plan C" });
        await until(() => !notice().hidden && !!notice().querySelector("ui-diff"), "conflict notice");
        if (input("body").value !== "my words" || !notice().hasAttribute("data-ui-live")) throw new Error("draft kept");
        type("body", "my words!");
        if (notice().hidden) throw new Error("typing keeps the comparison");
        const [keep] = [...notice().querySelectorAll<HTMLButtonElement>(".ui-page__notice-actions button")];
        if (keep!.textContent !== "Keep mine") throw new Error("buttons");
        keep!.click();
        // Saving now replaces theirs.
        page.querySelector<HTMLElement>(".ui-page__detail [data-ui-primary]")!.click();
        let stored: Record<string, unknown> = {};
        for (let i = 0; i < 60 && stored["body"] !== "my words!"; i++, await new Promise((r) => setTimeout(r, 25))) stored = await memory.get("notes", 1);
        // My whole version wins, the title I had included.
        if (stored["body"] !== "my words!" || stored["title"] !== "Plan B") throw new Error(`kept mine: ${JSON.stringify(stored)}`);
        // A save refused with 409 (no event heard): the same comparison; Use theirs.
        type("body", "again");
        await elsewhere({ body: "their body" }, false);
        page.querySelector<HTMLElement>(".ui-page__detail [data-ui-primary]")!.click();
        await until(() => !notice().hidden && !!notice().querySelector("ui-diff"), "409 notice");
        [...notice().querySelectorAll<HTMLButtonElement>(".ui-page__notice-actions button")][1]!.click();
        await until(() => input("body").value === "their body" && notice().hidden === true, "use theirs");
        // Deleted elsewhere.
        await memory.remove("notes", 1, (await memory.get("notes", 1))["version"] as number);
        client.receive({ resource: "notes", op: "delete", id: 1 });
        await until(() => notice().textContent === "Someone else deleted this record.", "deleted notice");
      } finally {
        page.remove();
      }
    },
  ],
  [
    "offline: ui-offline says it, writes wait and go when the connection is back",
    async () => {
      const conn = makeConnection(true);
      const bar = document.createElement("ui-offline");
      bar.setAttribute("lang", "en-US");
      (bar as unknown as { connection: typeof conn }).connection = conn;
      document.getElementById("stage")?.append(bar);
      const memory = new UiMemoryAdapter({ notes: [] });
      const adapter = resilient(memory, { connection: conn, delay: 1 });
      try {
        if (!bar.hidden || bar.getAttribute("role") !== "status") throw new Error("hidden while online");
        conn.online.value = false;
        await until(() => !bar.hidden && bar.textContent!.startsWith("You are offline."), "offline");
        const write = adapter.create("notes", { title: "Later" });
        await until(() => bar.textContent!.endsWith("1 change(s) waiting."), "waiting");
        if (bar.dataset["uiState"] !== "lost") throw new Error("state");
        conn.online.value = true;
        await write;
        await until(() => bar.textContent === "Back online." && bar.dataset["uiState"] === "back", "back");
        if ((await memory.list("notes", {})).items.length !== 1) throw new Error("the write went");
      } finally {
        bar.remove();
      }
    },
  ],
];
