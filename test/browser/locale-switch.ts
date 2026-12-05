// A language change in place: a record's form being edited (typed text, dirty, the open tab) and a
// table keep their state while every schema text (titles, option labels, tabs, columns, quick filter
// "all", record actions) and framework text is written again; ui-locale-switch sets `lang`.
import "../../src/components/page/ui-record.ts";
import "../../src/components/table/ui-table.ts";
import "../../src/components/locale-switch/ui-locale-switch.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { addMessages } from "../../src/dom/i18n.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 120; i++) {
    if (ok()) return;
    await tick(25);
  }
  throw new Error(`timed out: ${what}`);
};
const check = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

export const localeTests: [string, () => Promise<void>][] = [
  [
    "language in place: a dirty form keeps its text, tab and state; schema and framework texts change; ui-locale-switch",
    async () => {
      addMessages("en", { "t.name": "Name", "t.kind": "Kind", "t.kind.a": "Alpha", "t.tab.main": "Main", "t.tab.more": "More", "t.note": "Note", "t.reset": "Reset password", "t.all": "All kinds" });
      addMessages("fr", { "t.name": "Nom", "t.kind": "Genre", "t.kind.a": "Alpha FR", "t.tab.main": "Principal", "t.tab.more": "Plus", "t.note": "Remarque", "t.reset": "Nouveau mot de passe", "t.all": "Tous les genres", "ui.form.save": "Enregistrer", "ui.record.back": "Retour" });
      const box = document.createElement("div");
      box.lang = "en";
      document.getElementById("stage")!.append(box);
      const memory = new UiMemoryAdapter({ items: [{ id: 1, name: "One", kind: "a", note: "n", version: 1 }] });
      const schema = {
        type: "object",
        resource: "items",
        properties: {
          id: { type: "integer", readOnly: true },
          name: { type: "string", title: "t.name" },
          kind: { title: "t.kind", enum: ["a", "b"], "x-ui-options": { labels: { a: "t.kind.a" } } },
          note: { type: "string", title: "t.note" },
        },
        "x-ui-tabs": [{ title: "t.tab.main", fields: ["name", "kind"] }, { title: "t.tab.more", fields: ["note"] }],
        "x-ui-page": { recordActions: [{ name: "reset", label: "t.reset" }] },
        "x-ui-table": { columns: [{ field: "name" }, { field: "kind" }], quickFilters: [{ field: "kind", all: "t.all" }] },
      } as unknown as UiSchema;
      const record = document.createElement("ui-record") as HTMLElement & { schema: UiSchema; data: UiDataClient; recordId: number | null; discard(): void; dirty: boolean };
      record.schema = schema;
      record.data = new UiDataClient(memory);
      record.recordId = 1;
      const table = document.createElement("ui-table") as HTMLElement & { schema: UiSchema; data: UiDataClient };
      table.schema = schema;
      table.data = new UiDataClient(memory);
      box.append(record, table);
      try {
        await until(() => !!record.querySelector("ui-text input") && table.querySelectorAll("tbody tr[data-index]").length === 1, "record and table");
        const name = (): HTMLInputElement => record.querySelector<HTMLInputElement>("ui-text[path='/name'] input")!;
        name().value = "Typed";
        name().dispatchEvent(new Event("input", { bubbles: true }));
        const tabs = record.querySelector("ui-tabs") as HTMLElement & { selected: number };
        tabs.selected = 1;
        check(record.dirty, "dirty before");
        box.lang = "fr";
        await until(() => !!record.querySelector(".ui-field__label")?.textContent?.startsWith("Nom") || [...record.querySelectorAll(".ui-field__label")].some((l) => l.textContent?.startsWith("Remarque")), "labels in the new language");
        const labels = [...record.querySelectorAll(".ui-field__label")].map((l) => l.textContent ?? "");
        check(labels.some((l) => l.startsWith("Nom")) && labels.some((l) => l.startsWith("Remarque")), `labels: ${labels}`);
        check(name().value === "Typed" && record.dirty, "the typed text and dirty kept");
        check((record.querySelector("ui-tabs") as HTMLElement & { selected: number }).selected === 1, "the open tab kept");
        check(record.textContent!.includes("Alpha FR") && record.textContent!.includes("Principal"), "option label and tab title");
        check(record.querySelector("button[type='submit']")?.textContent === "Enregistrer", "framework text");
        check(record.querySelector(".ui-page__record-action")?.textContent === "Nouveau mot de passe", "record action");
        check(record.querySelector(".ui-record__back")?.textContent === "Retour", "the way back");
        await until(() => [...table.querySelectorAll("thead th")].some((th) => th.textContent?.includes("Nom")), "column title");
        check(table.querySelector("tbody td[data-field='kind']")?.textContent === "Alpha FR", "a cell's option label");
        check(table.querySelector(".ui-table__quick-button")?.textContent === "Tous les genres", "quick filter all");
        box.lang = "en";
        await until(() => [...record.querySelectorAll(".ui-field__label")].some((l) => l.textContent?.startsWith("Name")), "back to English");
        check(name().value === "Typed" && record.dirty, "still kept");
        // The switch: buttons named in their own language, the pick sets lang and is kept.
        const sw = document.createElement("ui-locale-switch") as HTMLElement & { pick(l: string): void };
        sw.setAttribute("locales", "en,fr");
        sw.setAttribute("storage-key", "ui-test-locale");
        const before = document.documentElement.lang;
        box.append(sw);
        const buttons = [...sw.querySelectorAll<HTMLButtonElement>("button")];
        check(buttons.map((b) => b.textContent).join() === "EN,FR" && buttons[1]!.getAttribute("aria-label") !== "fr", `switch: ${buttons.map((b) => b.getAttribute("aria-label"))}`);
        buttons[1]!.click();
        check(document.documentElement.lang === "fr" && localStorage.getItem("ui-test-locale") === "fr", "picked and kept");
        document.documentElement.lang = before;
        localStorage.removeItem("ui-test-locale");
      } finally {
        record.discard();
        box.remove();
      }
    },
  ],
  [
    "ui-table given its schema before it is on the page: titles and quick filter names in the page's language",
    async () => {
      addMessages("fr", { "t2.name": "Nom (fr)", "t2.kind": "Genre (fr)" });
      const table = document.createElement("ui-table") as HTMLElement & { schema: UiSchema; data: UiDataClient };
      // Set while detached: the page's language is not known yet.
      table.schema = {
        type: "object",
        resource: "things2",
        properties: { id: { type: "integer" }, name: { type: "string", title: "t2.name" }, kind: { type: "string", title: "t2.kind", enum: ["a", "b"] } },
        "x-ui-table": { columns: [{ field: "name" }, { field: "kind" }], quickFilters: [{ field: "kind" }] },
      } as unknown as UiSchema;
      table.data = new UiDataClient(new UiMemoryAdapter({ things2: [{ id: 1, name: "One", kind: "a" }] }));
      const box = document.createElement("div");
      box.lang = "fr";
      box.append(table);
      document.getElementById("stage")!.append(box);
      try {
        await until(() => !!table.querySelector("tbody tr td"), "rows");
        const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent ?? "");
        check(heads.some((h) => h.includes("Nom (fr)")) && heads.some((h) => h.includes("Genre (fr)")) && !heads.some((h) => h.includes("t2.")), `titles in the page's language: ${heads.join(" | ")}`);
        await until(() => !!table.querySelector(".ui-table__quick-button")?.getAttribute("aria-label"), "the quick filter");
        const quick = table.querySelector(".ui-table__quick-button")!.getAttribute("aria-label")!;
        check(quick.startsWith("Genre (fr):"), `quick filter named in the page's language: ${quick}`);
      } finally {
        box.remove();
      }
    },
  ],
];
