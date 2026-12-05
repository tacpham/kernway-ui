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
          columnsButton: false,
          export: false,
          filterButton: false,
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
        const shownButtons = [...toolbar.querySelectorAll<HTMLElement>("button")].filter((b) => !b.hidden && !b.closest("[hidden]")).map((b) => b.textContent);
        check(!toolbar.querySelector<HTMLElement>(".ui-table__columns:not([hidden]), .ui-table__export:not([hidden])") && !shownButtons.includes("Filter"), `built-in buttons left out: ${shownButtons.join(", ")}`);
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
  [
    "ui-table pageSize fit: as many rows as the height holds, fewer when it shrinks or rows wrap, the first row kept",
    async () => {
      const items = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}`, version: 1 }));
      const memory = new UiMemoryAdapter({ items });
      const box = document.createElement("div");
      box.style.cssText = "block-size: 360px; inline-size: 640px; display: flex; flex-direction: column";
      const table = document.createElement("ui-table") as HTMLElement & { schema: UiSchema; data: UiDataClient; pageSize: number };
      table.schema = {
        type: "object",
        resource: "items",
        properties: { id: { type: "integer", title: "ID" }, name: { type: "string", title: "Name" } },
        "x-ui-table": { rowKey: "id", pageSize: "fit" },
      } as unknown as UiSchema;
      table.data = new UiDataClient(memory);
      box.append(table);
      stage().append(box);
      const scroll = (): HTMLElement => table.querySelector<HTMLElement>(".ui-table__scroll")!;
      const fits = (): boolean => scroll().scrollHeight <= scroll().clientHeight + 1;
      const rows = (): number => table.querySelectorAll("tbody tr[data-index]").length;
      const settle = async (): Promise<void> => {
        let last = -1;
        for (let i = 0; i < 60; i++) {
          await tick(50);
          if (rows() === last && rows() === table.pageSize && fits()) return;
          last = rows();
        }
      };
      try {
        await settle();
        const many = table.pageSize;
        check(table.hasAttribute("data-ui-fit") && many >= 3 && many !== 20 && fits(), `fitted: ${many} rows, fits ${fits()}`);
        // Narrow names wrap: the rows grow taller, fewer fit.
        box.style.blockSize = "240px";
        await settle();
        check(table.pageSize < many && fits(), `smaller box: ${table.pageSize} rows, fits ${fits()}`);
        check(!location.search.includes("size="), "the fitted size is not written in the address");
      } finally {
        box.remove();
      }
    },
  ],
  [
    "ui-page create list: a New button per entry, each opening a new record with its preset over the defaults",
    async () => {
      const memory = new UiMemoryAdapter({ items: [{ id: 1, name: "Latte", kind: "product", version: 1 }] });
      const page = document.createElement("ui-page") as UiPage;
      page.schema = {
        type: "object",
        resource: "items",
        title: "Items",
        properties: { id: { type: "integer", readOnly: true }, name: { type: "string", title: "Name", default: "Untitled" }, kind: { type: "string", title: "Kind", enum: ["product", "service"] } },
        "x-ui-table": { rowKey: "id", columns: [{ field: "name" }] },
        "x-ui-page": { create: [{ label: "New service", icon: "+", preset: { kind: "service" } }, { label: "New product", preset: { kind: "product" } }] },
      } as unknown as UiSchema;
      page.data = new UiDataClient(memory);
      stage().append(page);
      try {
        for (let i = 0; i < 100 && !page.querySelector("tbody tr[data-index]"); i++) await tick(25);
        const creates = [...page.querySelectorAll<HTMLButtonElement>(".ui-page__create")];
        const plain = [...page.querySelectorAll<HTMLButtonElement>(".ui-page__head > button")].filter((b) => !b.classList.contains("ui-page__create") && !b.hidden);
        check(creates.map((b) => b.textContent).join("|") === "New service|New product" && plain.length === 0 && creates[0]!.hasAttribute("data-ui-primary"), `buttons: ${creates.map((b) => b.textContent)}`);
        creates[0]!.click();
        for (let i = 0; i < 100 && !page.querySelector(".ui-page__detail ui-form"); i++) await tick(25);
        await tick(50);
        const form = page.querySelector(".ui-page__detail ui-form") as unknown as { value: Record<string, unknown> };
        check(form.value["kind"] === "service" && form.value["name"] === "Untitled", `preset over defaults: ${JSON.stringify(form.value)}`);
      } finally {
        page.remove();
      }
    },
  ],
  [
    "ui-table quickFilters: a button per field (enum and resource), a pick is an exact filter, All clears it",
    async () => {
      const memory = new UiMemoryAdapter({
        categories: [{ id: 1, name: "Drinks" }, { id: 2, name: "Food" }],
        items: [{ id: 1, name: "Latte", kind: "product", categoryId: 1 }, { id: 2, name: "Cake", kind: "product", categoryId: 2 }, { id: 3, name: "Delivery", kind: "service", categoryId: 2 }],
      });
      const table = document.createElement("ui-table") as HTMLElement & { schema: UiSchema; data: UiDataClient };
      table.schema = {
        type: "object",
        resource: "items",
        properties: {
          id: { type: "integer" },
          name: { type: "string", title: "Name" },
          kind: { type: "string", title: "Kind", enum: ["product", "service"], "x-ui-options": { labels: { product: "Product", service: "Service" } } },
          categoryId: { type: "integer", title: "Category" },
        },
        "x-ui-table": { rowKey: "id", columns: [{ field: "name" }], quickFilters: [{ field: "kind", all: "All kinds" }, { field: "categoryId", resource: "categories", labelField: "name" }] },
      } as unknown as UiSchema;
      table.data = new UiDataClient(memory);
      stage().append(table);
      const names = (): string => [...table.querySelectorAll("tbody tr[data-index]")].map((r) => r.textContent?.trim()).join(",");
      const pick = async (button: HTMLElement, label: string): Promise<void> => {
        button.click();
        const item = (): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>("ui-menu [role='menuitemradio']")].find((x) => x.textContent?.trim() === label);
        for (let i = 0; i < 40 && !item(); i++) await tick(25);
        item()!.click();
      };
      try {
        for (let i = 0; i < 100 && names() !== "Latte,Cake,Delivery"; i++) await tick(25);
        const [kind, category] = [...table.querySelectorAll<HTMLButtonElement>(".ui-table__quick-button")];
        check(kind?.textContent === "All kinds" && category?.textContent === "All" && kind.getAttribute("aria-label") === "Kind: All kinds", `buttons: ${kind?.textContent} ${category?.textContent}`);
        await pick(kind!, "Product");
        for (let i = 0; i < 100 && names() !== "Latte,Cake"; i++) await tick(25);
        check(names() === "Latte,Cake" && kind!.textContent === "Product" && kind!.hasAttribute("data-ui-picked"), `kind product: ${names()}`);
        await pick(category!, "Food");
        for (let i = 0; i < 100 && names() !== "Cake"; i++) await tick(25);
        check(names() === "Cake" && category!.textContent === "Food", `and food: ${names()} ${category!.textContent}`);
        await pick(kind!, "All kinds");
        for (let i = 0; i < 100 && names() !== "Cake,Delivery"; i++) await tick(25);
        check(names() === "Cake,Delivery" && kind!.textContent === "All kinds", `All clears: ${names()}`);
      } finally {
        table.remove();
      }
    },
  ],
  [
    "ui-table toolbar as the schema sets it: parts in order, signs, signs alone (text kept as the name); a quick filter with its field's name",
    async () => {
      const memory = new UiMemoryAdapter({ items: [{ id: 1, name: "Latte", kind: "product" }, { id: 2, name: "Delivery", kind: "service" }] });
      const table = document.createElement("ui-table") as HTMLElement & { schema: UiSchema; data: UiDataClient };
      table.schema = {
        type: "object",
        resource: "items",
        properties: { id: { type: "integer" }, name: { type: "string", title: "Name" }, kind: { type: "string", title: "Kind", enum: ["product", "service"] } },
        "x-ui-table": {
          rowKey: "id", refresh: true, columns: [{ field: "name" }],
          quickFilters: [{ field: "kind", label: true }],
          toolbar: ["refresh", "columns", "lead", "quick", "search"],
          icons: { refresh: "⟳", columns: "⊞" },
          iconOnly: ["columns"],
        },
      } as unknown as UiSchema;
      table.data = new UiDataClient(memory);
      table.style.inlineSize = "60rem";
      stage().append(table);
      try {
        for (let i = 0; i < 100 && !table.querySelector("tbody tr[data-index]"); i++) await tick(25);
        const bar = table.querySelector<HTMLElement>(".ui-table__toolbar")!;
        // The app's own element in the lead takes the lead's place.
        const own = document.createElement("button");
        own.className = "app-own";
        own.textContent = "Day";
        bar.querySelector(".ui-table__lead")!.append(own);
        const x = (sel: string): number => bar.querySelector(sel)!.getBoundingClientRect().left;
        const order = [".ui-table__refresh", ".ui-table__columns", ".app-own", ".ui-table__quick-button", ".ui-table__search", ".ui-table__export"].map(x);
        check(order.every((v, i) => i === 0 || v > order[i - 1]!), `order on screen: ${order.map(Math.round).join(" < ")}`);
        const columns = bar.querySelector<HTMLElement>(".ui-table__columns")!;
        check(columns.dataset["uiIcon"] === "⊞" && columns.hasAttribute("data-ui-icon-only") && columns.textContent === "Columns", `columns: ${columns.textContent}`);
        check(columns.getBoundingClientRect().width < 60, `the sign alone: ${columns.getBoundingClientRect().width}px`);
        const refresh = bar.querySelector<HTMLElement>(".ui-table__refresh")!;
        check(refresh.dataset["uiIcon"] === "⟳" && !refresh.hasAttribute("data-ui-icon-only"), "refresh keeps its text");
        const quick = bar.querySelector<HTMLElement>(".ui-table__quick-button")!;
        check(quick.querySelector(".ui-table__quick-label")?.textContent === "Kind" && quick.querySelector(".ui-table__quick-value")?.textContent === "All", `quick: ${quick.innerHTML}`);
        check(quick.getAttribute("aria-label") === "Kind: All", `quick name: ${quick.getAttribute("aria-label")}`);
      } finally {
        table.remove();
      }
    },
  ],
  [
    "ui-table with every column's width: the grid is their sum, each column exactly its width (long content or a wide frame); fill stretches it",
    async () => {
      const memory = new UiMemoryAdapter({ items: [{ id: 1, name: "A name far longer than its column could ever show in one line", kind: "product" }, { id: 2, name: "Cake", kind: "service" }] });
      const make = (fill: boolean): HTMLElement & { schema: UiSchema; data: UiDataClient } => {
        const table = document.createElement("ui-table") as HTMLElement & { schema: UiSchema; data: UiDataClient };
        table.schema = {
          type: "object",
          resource: "items",
          properties: { id: { type: "integer", title: "No" }, name: { type: "string", title: "Name" }, kind: { type: "string", title: "Kind" } },
          "x-ui-table": { rowKey: "id", selection: "multi", fill, columns: [{ field: "id", width: 80 }, { field: "name", width: 150 }, { field: "kind", width: 120 }] },
        } as unknown as UiSchema;
        table.data = new UiDataClient(memory);
        table.style.inlineSize = "60rem";
        return table;
      };
      const exact = make(false);
      const filled = make(true);
      stage().append(exact, filled);
      try {
        for (let i = 0; i < 100 && [exact, filled].some((t) => t.querySelectorAll("tbody tr[data-index]").length !== 2); i++) await tick(25);
        await tick(50);
        const heads = (t: HTMLElement): number[] => [...t.querySelectorAll<HTMLElement>("thead tr:first-child th")].map((th) => Math.round(th.getBoundingClientRect().width));
        const grid = (t: HTMLElement): number => Math.round(t.querySelector(".ui-table__grid")!.getBoundingClientRect().width);
        const h = heads(exact);
        check(h.slice(1).join(",") === "80,150,120", `each column its width: ${h.join(",")}`);
        check(grid(exact) === h.reduce((a, b) => a + b, 0) && grid(exact) < 450, `the grid their sum: ${grid(exact)} vs ${h.join("+")}`);
        const frame = Math.round(filled.querySelector(".ui-table__scroll")!.getBoundingClientRect().width);
        check(Math.abs(grid(filled) - frame) <= 2, `fill: the grid as wide as its frame: ${grid(filled)} vs ${frame}`);
      } finally {
        exact.remove();
        filled.remove();
      }
    },
  ],
  [
    "ui-table cells: amounts at the end, a column's align (over a number's end), a column's starting width, avatar and swatch widgets; the compact pager",
    async () => {
      const memory = new UiMemoryAdapter({
        staff: Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: i === 0 ? "" : `Person ${i + 1}`, photo: i === 1 ? "data:image/gif;base64,R0lGODlhAQABAAAAACw=" : "", pay: 1000 + i, color: "#0f766e", fore: "#ffffff", code: `C${i}` })),
      });
      const table = document.createElement("ui-table") as HTMLElement & { schema: UiSchema; data: UiDataClient };
      table.schema = {
        type: "object",
        resource: "staff",
        properties: {
          id: { type: "integer" },
          photo: { type: "string", title: "Photo", widget: "avatar" },
          name: { type: "string", title: "Name" },
          pay: { type: "number", title: "Pay", widget: "money" },
          color: { type: "string", title: "Colour" },
          code: { type: "string", title: "Code" },
        },
        "x-ui-table": {
          rowKey: "id",
          pageSize: 10,
          pager: "compact",
          columns: [{ field: "photo", "x-ui-options": { nameField: "name" } }, { field: "name" }, { field: "pay" }, { field: "color", widget: "swatch", "x-ui-options": { fore: "fore", text: "Text" } }, { field: "code", align: "center" }, { field: "id", title: "Ticket", width: 200, align: "start", "x-ui-sortable": true }],
        },
      } as unknown as UiSchema;
      table.data = new UiDataClient(memory);
      stage().append(table);
      try {
        for (let i = 0; i < 100 && table.querySelectorAll("tbody tr[data-index]").length !== 10; i++) await tick(25);
        const row = (i: number): HTMLTableRowElement => table.querySelectorAll<HTMLTableRowElement>("tbody tr[data-index]")[i]!;
        const align = (el: Element): string => getComputedStyle(el).textAlign;
        const payHead = [...table.querySelectorAll("thead th")].find((th) => th.textContent?.includes("Pay"))!;
        check(align(row(0).cells[2]!) === "end" && align(payHead) === "end", `amounts at the end: ${align(row(0).cells[2]!)} ${align(payHead)}`);
        check(align(row(0).cells[4]!) === "center", "align center");
        const idHead = [...table.querySelectorAll<HTMLElement>("thead th")].find((th) => th.textContent?.includes("Ticket"))!;
        const sort = idHead.querySelector<HTMLElement>(".ui-table__sort")!;
        const mark = sort.querySelector<HTMLElement>(".ui-table__sort-mark")!;
        const range = document.createRange();
        range.selectNodeContents(sort.firstChild!);
        const textLeft = range.getBoundingClientRect().left;
        check(align(row(0).cells[5]!) === "start" && align(idHead) === "start" && textLeft - idHead.getBoundingClientRect().left < 30 && mark.getBoundingClientRect().left > textLeft, `a number at the start when asked, its sort mark after the title: ${align(row(0).cells[5]!)} ${align(idHead)} title ${textLeft - idHead.getBoundingClientRect().left}px in, mark ${mark.getBoundingClientRect().left}`);
        check(Math.round(idHead.getBoundingClientRect().width) === 200, `starting width: ${idHead.getBoundingClientRect().width}`);
        check(!!row(0).querySelector(".ui-table__person") && !!row(1).querySelector("ui-avatar[src]") && row(2).querySelector("ui-avatar")?.getAttribute("name") === "Person 3", "avatar: none, a picture, initials");
        const chip = row(0).querySelector<HTMLElement>(".ui-table__swatch")!;
        check(chip.textContent === "Text" && getComputedStyle(chip).backgroundColor === "rgb(15, 118, 110)" && getComputedStyle(chip).color === "rgb(255, 255, 255)", `swatch: ${getComputedStyle(chip).backgroundColor} ${getComputedStyle(chip).color}`);
        const pager = table.querySelector<HTMLElement>(".ui-table__pager")!;
        check(pager.dataset["uiPager"] === "compact" && pager.querySelector(".ui-pagination__range")?.textContent === "1–10 of 12" && pager.querySelectorAll(".ui-pagination__nav button").length === 2, `compact: ${pager.textContent}`);
        const size = pager.querySelector<HTMLSelectElement>(".ui-pagination__size")!;
        size.value = "20";
        size.dispatchEvent(new Event("change"));
        for (let i = 0; i < 100 && table.querySelectorAll("tbody tr[data-index]").length !== 12; i++) await tick(25);
        check(table.querySelectorAll("tbody tr[data-index]").length === 12, "rows per page from the select");
      } finally {
        table.remove();
      }
    },
  ],
  [
    "ui-page list: a quick filter's default picked at first, All removes it; refreshIcon; create variant secondary",
    async () => {
      const memory = new UiMemoryAdapter({ people: [{ id: 1, name: "On", active: true }, { id: 2, name: "Off", active: false }, { id: 3, name: "On too", active: true }] });
      const page = document.createElement("ui-page") as UiPage;
      page.template = "list";
      page.schema = {
        type: "object",
        resource: "people",
        properties: { id: { type: "integer" }, photo: { type: "string", title: "Photo", widget: "avatar" }, name: { type: "string", title: "Name" }, active: { type: "boolean", title: "Active", "x-ui-filterable": true } },
        "x-ui-table": { rowKey: "id", detailRoute: "#/t-people/{id}", refresh: true, refreshIcon: "⟳", quickFilters: [{ field: "active", default: true, all: "Everyone" }], columns: [{ field: "photo" }, { field: "name" }] },
        "x-ui-page": { create: [{ name: "a", label: "New person", variant: "secondary", preset: {} }] },
      } as unknown as UiSchema;
      page.data = new UiDataClient(memory);
      stage().append(page);
      try {
        const rows = (): number => page.querySelectorAll("tbody tr[data-index]").length;
        for (let i = 0; i < 100 && rows() !== 2; i++) await tick(25);
        check(rows() === 2, `the default (active) picked: ${rows()} rows`);
        // A picture first: the name is still the row's link and title.
        const first = page.querySelector<HTMLTableRowElement>("tbody tr[data-index]")!;
        check(!first.cells[0]!.querySelector("a") && first.querySelector("td[data-field='name'] a")?.textContent === "On", "the name cell is the link");
        check(first.querySelector(".ui-table__person")?.getAttribute("aria-hidden") === "true", "no picture: decorative");
        const quick = page.querySelector<HTMLButtonElement>(".ui-table__quick-button")!;
        check(quick.hasAttribute("data-ui-picked") && quick.textContent === "Yes", `a yes/no field without an enum: ${quick.textContent}`);
        check(page.querySelector<HTMLElement>(".ui-table__refresh")!.dataset["uiIcon"] === "⟳", "refresh icon");
        check(!page.querySelector(".ui-page__create")!.hasAttribute("data-ui-primary"), "a secondary New");
        quick.click();
        const item = (): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>("ui-menu [role='menuitemradio']")].find((x) => x.textContent?.trim() === "Everyone");
        for (let i = 0; i < 40 && !item(); i++) await tick(25);
        item()!.click();
        for (let i = 0; i < 100 && rows() !== 3; i++) await tick(25);
        check(rows() === 3 && !quick.hasAttribute("data-ui-picked"), "All removes it");
      } finally {
        page.remove();
      }
    },
  ],
];
