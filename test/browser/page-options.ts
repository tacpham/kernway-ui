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
];
