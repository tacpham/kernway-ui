// Labels written once when an element connects follow the texts and the language afterwards
// (addMessages after the element is on the page, a lang changed on an ancestor); ui-page for a fixed
// list (x-ui-page create/delete false).
import "../../src/components/shell/ui-shell.ts";
import "../../src/components/inplace/ui-inplace.ts";
import "../../src/components/table/ui-table.ts";
import "../../src/components/page/ui-page.ts";
import type { UiPage } from "../../src/components/page/ui-page.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiSchema } from "../../src/schema/types.ts";
import { addMessages } from "../../src/dom/i18n.ts";

const stage = (): HTMLElement => document.getElementById("stage")!;
const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const check = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

export const pageOptionTests: [string, () => Promise<void>][] = [
  [
    "relabel: addMessages after connect and a lang change rewrite fixed labels",
    async () => {
      const box = document.createElement("div");
      box.lang = "eo";
      box.innerHTML = `<ui-shell nav="full"><span data-ui-slot="brand">B</span><p>Screen</p></ui-shell><ui-inplace label="Name" value="A"></ui-inplace>`;
      stage().append(box);
      try {
        await tick();
        const skip = box.querySelector<HTMLElement>(".ui-shell__skip")!;
        const menu = box.querySelector<HTMLElement>(".ui-shell__toggle")!;
        check(skip.textContent === "Skip to content", `english first: ${skip.textContent}`);
        addMessages("eo", { "ui.shell.skip": "Go to the screen", "ui.shell.menu": "Open the menu", "ui.inplace.save": "Keep" });
        await tick();
        check(skip.textContent === "Go to the screen", `after addMessages: ${skip.textContent}`);
        check(menu.getAttribute("aria-label") === "Open the menu", `aria-label: ${menu.getAttribute("aria-label")}`);
        const save = box.querySelector<HTMLElement>("ui-inplace [data-ui-text='ui.inplace.save']");
        check(!save || save.textContent === "Keep", `inplace save: ${save?.textContent}`);
        box.lang = "en";
        await tick();
        check(skip.textContent === "Skip to content", `after lang change: ${skip.textContent}`);
      } finally {
        box.remove();
      }
    },
  ],
  [
    "ui-page: x-ui-page create/delete false leave out New and Delete; the record still opens and saves",
    async () => {
      const memory = new UiMemoryAdapter({ kinds: [{ id: 1, name: "Visit", version: 1 }] });
      const page = document.createElement("ui-page") as UiPage;
      page.schema = {
        type: "object",
        resource: "kinds",
        title: "Kinds",
        properties: { id: { type: "integer", title: "ID", readOnly: true }, name: { type: "string", title: "Name" } },
        "x-ui-table": { columns: [{ field: "name" }], rowKey: "id" },
        "x-ui-page": { create: false, delete: false },
      } as unknown as UiSchema;
      page.data = new UiDataClient(memory);
      stage().append(page);
      try {
        for (let i = 0; i < 100 && page.querySelectorAll("tbody tr").length !== 1; i++) await tick(25);
        const add = page.querySelector<HTMLButtonElement>(".ui-page__head .ui-button")!;
        check(add.hidden === true, "New is left out");
        check(await page.open(1), "opens");
        await tick(50);
        check(page.querySelector<HTMLElement>(".ui-page__delete")!.hidden === true, "Delete is left out");
        page.table.dispatchEvent(new CustomEvent("ui-row-action", { bubbles: true, detail: { name: "delete", id: 1, row: { id: 1, name: "Visit", version: 1 } } }));
        await tick(50);
        check((await memory.list("kinds", {})).items.length === 1, "a delete row action is ignored");
      } finally {
        page.remove();
      }
    },
  ],
  [
    "ui-page inline toolbar: New and Refresh in the table's toolbar, row buttons with Duplicate, a ✓/✗ column",
    async () => {
      const memory = new UiMemoryAdapter({ kinds: [{ id: 1, name: "Visit", active: true, version: 1 }] });
      const page = document.createElement("ui-page") as UiPage;
      page.schema = {
        type: "object",
        resource: "kinds",
        title: "Kinds",
        properties: { id: { type: "integer", title: "ID", readOnly: true }, name: { type: "string", title: "Name" }, active: { type: "boolean", title: "Active" } },
        "x-ui-table": {
          columns: [{ field: "name" }, { field: "active", widget: "check" }],
          rowKey: "id",
          refresh: true,
          rowActions: [{ name: "duplicate", label: "ui.action.duplicate", icon: "⧉", inline: true }, { name: "edit", label: "ui.action.edit", icon: "✎", inline: true }, { name: "delete", label: "ui.action.delete", danger: true }],
        },
        "x-ui-page": { toolbar: "inline", title: false },
      } as unknown as UiSchema;
      page.data = new UiDataClient(memory);
      stage().append(page);
      try {
        const rows = (): number => page.querySelectorAll("tbody tr[data-index]").length;
        for (let i = 0; i < 100 && rows() !== 1; i++) await tick(25);
        const toolbar = page.querySelector<HTMLElement>(".ui-table__toolbar")!;
        check(!!toolbar.querySelector(".ui-table__lead [data-ui-primary]"), "New is in the table's toolbar");
        check(page.querySelector(".ui-page__head")!.classList.contains("ui-visually-hidden"), "the header is for screen readers only");
        check(page.querySelector("ui-table")!.getAttribute("data-ui-search") === "end", "search at the end");
        const mark = page.querySelector<HTMLElement>(".ui-table__mark")!;
        check(mark.textContent === "✓" && mark.getAttribute("aria-label") === "Yes", `check column: ${mark.textContent} ${mark.getAttribute("aria-label")}`);
        const [dup, edit] = [...page.querySelectorAll<HTMLButtonElement>("tbody .ui-table__do")];
        check(dup?.getAttribute("aria-label") === "Duplicate, Visit" && dup.title === "Duplicate", `inline label: ${dup?.getAttribute("aria-label")}`);
        check(!!page.querySelector("tbody .ui-table__more"), "the rest stay in the ⋯ menu");
        const acts = page.querySelector<HTMLElement>("tbody td.ui-table__actions")!;
        check(page.querySelector(".ui-table__grid")!.getBoundingClientRect().width < 576 || getComputedStyle(acts).position === "sticky", "the actions stay in sight at the end");
        dup!.focus();
        dup!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
        check(document.activeElement === edit, "→ goes to the next button of the cell");
        // Refresh reads again: a record added behind the table's back shows up.
        await memory.create("kinds", { name: "Check-up", active: false });
        const refresh = toolbar.querySelector<HTMLButtonElement>(".ui-table__refresh")!;
        check(!refresh.hidden && refresh.textContent === "Refresh", "Refresh shown");
        refresh.click();
        for (let i = 0; i < 100 && rows() !== 2; i++) await tick(25);
        check(rows() === 2, "refresh read the new record");
        check(page.querySelectorAll<HTMLElement>(".ui-table__mark")[1]?.getAttribute("aria-label") === "No", "✗ reads No");
        // Duplicate: a new record filled from the row, without its id.
        page.querySelector<HTMLButtonElement>("tbody tr[data-index='0'] .ui-table__do")!.click();
        for (let i = 0; i < 100 && !page.querySelector(".ui-page__detail ui-form"); i++) await tick(25);
        await tick(50);
        const name = [...page.querySelectorAll<HTMLInputElement>(".ui-page__detail input")].find((x) => x.value === "Visit" || x.value === "Check-up");
        check(!!name, "the copy is filled from the row");
        check(page.querySelector(".ui-page__detail-title")!.textContent === "New record", `a new record: ${page.querySelector(".ui-page__detail-title")!.textContent}`);
      } finally {
        page.remove();
      }
    },
  ],
];
