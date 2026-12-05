// ui-tree and ui-tree-select: the keyboard of a WAI-ARIA tree, levels read once and only when
// opened, whole-branch ticks, a search over the server, and the field in a form.
import "../../src/components/tree/ui-tree.ts";
import "../../src/components/tree/ui-tree-select.ts";
import "../../src/components/form/ui-form.ts";
import "../../src/components/cascader/ui-cascader.ts";
import { UiTreeTable } from "../../src/components/tree/ui-tree-table.ts";
import type { UiTree } from "../../src/components/tree/ui-tree.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { UiTreeSource, type UiTreeItem } from "../../src/data/tree.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};
const key = (target: Element, k: string): void => void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));

const items: UiTreeItem[] = [
  { id: "a", label: "Animals", children: [{ id: "cat", label: "Cat" }, { id: "dog", label: "Dog", disabled: true }, { id: "fish", label: "Fish", children: [{ id: "cod", label: "Cod" }] }] },
  { id: "p", label: "Plants", children: [{ id: "oak", label: "Oak" }] },
  { id: "r", label: "Rocks" },
];

function places(): { rows: Record<string, unknown>[]; calls: string[]; db: UiMemoryAdapter } {
  const rows: Record<string, unknown>[] = [];
  let id = 1;
  for (const r of ["North", "South"]) {
    const rid = id++;
    rows.push({ id: rid, label: r, parentId: null, hasChildren: true, group: "a" });
    for (let a = 1; a <= 3; a++) {
      const aid = id++;
      rows.push({ id: aid, label: `${r} ${a}`, parentId: rid, hasChildren: true, group: "a" });
      for (let s = 1; s <= 300; s++) rows.push({ id: id++, label: `${r} ${a}.${String(s).padStart(3, "0")}`, parentId: aid, hasChildren: false });
    }
  }
  const calls: string[] = [];
  const db = new UiMemoryAdapter({ places: rows }, { onRequest: (c) => void calls.push(JSON.stringify(c.query?.filter ?? c.query?.q ?? "")) });
  return { rows, calls, db };
}

export const treeTests: [string, () => Promise<void>][] = [
  [
    "ui-tree: arrows, Right/Left, Home/End, letters, Enter; aria levels and the keyboard row",
    async () => {
      const tree = document.createElement("ui-tree") as UiTree;
      tree.setAttribute("label", "Things");
      tree.items = items;
      document.getElementById("stage")!.append(tree);
      const changes: unknown[] = [];
      tree.addEventListener("ui-change", (e) => changes.push((e as CustomEvent).detail.value));
      try {
        const list = tree.querySelector<HTMLElement>("[role=tree]")!;
        const active = (): string => document.getElementById(list.getAttribute("aria-activedescendant") ?? "")?.textContent ?? "";
        const rows = (): string => [...list.querySelectorAll("[role=treeitem]")].map((r) => `${r.textContent}:${r.getAttribute("aria-level")}`).join(" ");
        if (list.getAttribute("aria-label") !== "Things" || list.tabIndex !== 0) throw new Error("one tab stop, named");
        if (rows() !== "Animals:1 Plants:1 Rocks:1") throw new Error(`top: ${rows()}`);
        key(list, "ArrowRight");
        await until(() => rows().startsWith("Animals:1 Cat:2"), "Animals opens");
        key(list, "ArrowRight");
        if (active() !== "Cat") throw new Error(`Right on an open branch goes in: ${active()}`);
        key(list, "ArrowLeft");
        if (active() !== "Animals") throw new Error(`Left on a leaf goes up: ${active()}`);
        key(list, "ArrowLeft");
        if (rows() !== "Animals:1 Plants:1 Rocks:1") throw new Error("Left closes");
        key(list, "End");
        if (active() !== "Rocks") throw new Error("End");
        key(list, "p");
        if (active() !== "Plants") throw new Error("a letter jumps");
        key(list, "Enter");
        if (JSON.stringify(changes) !== '["p"]' || tree.value !== "p") throw new Error(`Enter chooses: ${JSON.stringify(changes)}`);
        const chosen = list.querySelector("[aria-selected=true]");
        if (chosen?.textContent !== "Plants") throw new Error("aria-selected");
        key(list, "Home");
        key(list, "*");
        await until(() => rows().includes("Oak:2") && rows().includes("Cat:2"), "* opens the siblings");
        const dog = [...list.querySelectorAll<HTMLElement>("[role=treeitem]")].find((r) => r.textContent === "Dog")!;
        if (dog.getAttribute("aria-disabled") !== "true") throw new Error("disabled");
        dog.click();
        if (tree.value !== "p") throw new Error("a disabled node is not chosen");
        await tree.reveal("cod");
        if (active() !== "Cod" || !rows().includes("Cod:3")) throw new Error("reveal opens the way");
      } finally {
        tree.remove();
      }
    },
  ],
  [
    "ui-tree remote: a level per request when opened; ticks; 900 rows drawn a few at a time; a search",
    async () => {
      const { calls, db } = places();
      const tree = document.createElement("ui-tree") as UiTree;
      tree.setAttribute("selection", "multi");
      tree.toggleAttribute("searchable", true);
      tree.source = new UiTreeSource({ resource: "places" }, new UiDataClient(db));
      document.getElementById("stage")!.append(tree);
      try {
        const list = tree.querySelector<HTMLElement>("[role=tree]")!;
        const item = (label: string): HTMLElement | undefined => [...list.querySelectorAll<HTMLElement>("[role=treeitem]")].find((r) => r.textContent === label);
        await until(() => !!item("North"), "the top");
        if (calls.join() !== '{"parentId":{"null":true}}' || list.getAttribute("aria-multiselectable") !== "true") throw new Error(`calls ${calls.join()}`);
        item("North")!.querySelector<HTMLElement>(".ui-tree__twisty")!.click();
        await until(() => !!item("North 3"), "North opens");
        item("North 1")!.click();
        item("North 2")!.click();
        item("North 3")!.click();
        if (JSON.stringify(tree.value) !== "[1]") throw new Error(`three areas: their region: ${JSON.stringify(tree.value)}`);
        item("North 1")!.querySelector<HTMLElement>(".ui-tree__twisty")!.click();
        await until(() => !!item("North 1.001"), "North 1 opens");
        if (calls.length !== 3) throw new Error(`one request per level: ${calls.join(" ")}`);
        if (list.querySelectorAll("[role=treeitem]").length > 40) throw new Error(`virtual: ${list.querySelectorAll("[role=treeitem]").length} rows drawn`);
        item("North 1.001")!.click();
        const v = tree.value as number[];
        if (v.length !== 301 || !v.includes(303) || !v.includes(604) || v.includes(3) || v.includes(1)) throw new Error(`unticking one site keeps the rest: ${v.length} ids`);
        if (item("North")!.getAttribute("aria-checked") !== "mixed" || item("North 1")!.getAttribute("aria-checked") !== "mixed") throw new Error("mixed");
        // A search asks the server for every level, then the ancestors of the matches it does not know.
        calls.length = 0;
        // The rows drawn are those in sight: the whole tree in the window, wherever earlier tests left the page.
        tree.scrollIntoView({ block: "center" });
        const search = tree.querySelector<HTMLInputElement>(".ui-tree__search")!;
        search.value = "South 2.15";
        search.dispatchEvent(new Event("input"));
        await until(() => !!item("South 2.150"), "the matches with their ancestors");
        const shown = [...list.querySelectorAll("[role=treeitem]")].map((r) => r.textContent);
        if (shown.slice(0, 3).join() !== "South,South 2,South 2.150" || shown.length !== 12) throw new Error(`search rows (${shown.length}): ${shown.slice(-6).join()}`);
        if (!list.querySelector("mark") || calls[0] !== '"South 2.15"' || calls.length !== 2) throw new Error(`search calls: ${calls.join(" ")}`);
      } finally {
        tree.remove();
      }
    },
  ],
  [
    "ui-tree-select: the path of the value, a choice in the popover, a parent field it depends on",
    async () => {
      const { db } = places();
      const form = new UiFormElement();
      form.data = new UiDataClient(db);
      form.schema = {
        type: "object",
        properties: {
          category: { title: "Category", type: "string", "x-ui-options": { tree: items } },
          group: { title: "Group", enum: ["a", "b"] },
          place: { title: "Place", type: "integer", "x-ui-options": { resource: "places", parentField: "parentId", filter: { group: { $field: "/group" } } } },
        },
      } as UiSchema;
      form.value = { category: "cod" };
      document.getElementById("stage")!.append(form);
      try {
        await until(() => !!form.querySelector("ui-tree-select [role=combobox]"), "the fields");
        const [cat, place] = [...form.querySelectorAll<HTMLElement>("ui-tree-select [role=combobox]")];
        await until(() => cat!.textContent === "Animals › Fish › Cod", `the path: ${cat!.textContent}`);
        if (cat!.getAttribute("aria-haspopup") !== "tree") throw new Error("haspopup");
        if (place!.getAttribute("aria-disabled") !== "true" || place!.textContent !== "Choose Group first.") throw new Error(`blocked: ${place!.textContent}`);
        cat!.click();
        const popup = cat!.parentElement!.closest("ui-tree-select")!.querySelector<HTMLElement>("[popover]")!;
        await new Promise((r) => setTimeout(r));
        if (!popup.matches(":popover-open") || cat!.getAttribute("aria-expanded") !== "true") throw new Error(`opens: ${popup.isConnected} sel=${popup.querySelector("ui-tree")?.getAttribute("selection")} active=${document.activeElement?.className} popovers=${form.querySelectorAll("[popover]").length}`);
        const list = popup.querySelector<HTMLElement>("[role=tree]")!;
        if (cat!.getAttribute("aria-controls") !== list.id) throw new Error("aria-controls names the tree");
        await until(() => document.getElementById(list.getAttribute("aria-activedescendant") ?? "")?.textContent === "Cod", "the keyboard row on the value");
        [...list.querySelectorAll<HTMLElement>("[role=treeitem]")].find((r) => r.textContent === "Rocks")!.click();
        if ((form.value as Record<string, unknown>)["category"] !== "r" || popup.matches(":popover-open")) throw new Error("chosen and closed");
        form.value = { category: "r", group: "a" };
        await until(() => !place!.hasAttribute("aria-disabled"), "the parent has a value");
        form.value = { category: "r", group: "a", place: 3 };
        await until(() => place!.textContent === "North › North 1 › North 1.001", `place path: ${place!.textContent}`);
        form.value = { category: "r", group: "b", place: 3 };
        await until(() => (form.value as Record<string, unknown>)["place"] === undefined, "the parent changed: cleared");
      } finally {
        form.remove();
      }
    },
  ],
  [
    "ui-cascader: one resource per level, opened on the value's path, columns by keyboard, anyLevel",
    async () => {
      const calls: string[] = [];
      const db = new UiMemoryAdapter(
        {
          provinces: [{ id: 1, label: "Northland" }, { id: 2, label: "Riverside" }],
          districts: [{ id: 1, label: "Harbor", provinceId: 1 }, { id: 2, label: "Old Town", provinceId: 1 }, { id: 3, label: "Lakeside", provinceId: 2 }],
          wards: [{ id: 1, label: "Harbor 1", districtId: 1 }, { id: 2, label: "Old Town 1", districtId: 2 }, { id: 3, label: "Old Town 2", districtId: 2 }, { id: 4, label: "Lakeside 1", districtId: 3 }],
        },
        { onRequest: (c) => void calls.push(`${c.resource} ${JSON.stringify(c.query?.filter ?? {})}`) },
      );
      const levels = [{ resource: "provinces", title: "Province" }, { resource: "districts", parentField: "provinceId", title: "District" }, { resource: "wards", parentField: "districtId", title: "Ward" }];
      const form = new UiFormElement();
      form.data = new UiDataClient(db);
      form.schema = {
        type: "object",
        properties: {
          ward: { title: "Ward", type: "integer", "x-ui-options": { levels } },
          area: { title: "Area", type: "integer", "x-ui-options": { levels, anyLevel: true } },
        },
      } as UiSchema;
      form.value = { ward: 3 };
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      try {
        await until(() => form.querySelectorAll("ui-cascader [role=combobox]").length === 2, "the fields");
        const [ward, area] = [...form.querySelectorAll<HTMLElement>("ui-cascader [role=combobox]")];
        await until(() => ward!.textContent === "Northland › Old Town › Old Town 2", `the path: ${ward!.textContent}`);
        if (calls.join(" | ") !== 'wards {"id":{"in":[3]}} | districts {"id":{"in":[2]}} | provinces {"id":{"in":[1]}}') throw new Error(`path read upwards: ${calls.join(" | ")}`);
        ward!.click();
        const popup = ward!.closest("ui-cascader")!.querySelector<HTMLElement>("[popover]")!;
        const cols = (): HTMLElement[] => [...popup.querySelectorAll<HTMLElement>("[role=listbox]")];
        await until(() => cols().length === 3 && !popup.querySelector("[aria-busy=true]"), "three columns");
        const chosen = cols().map((c) => c.querySelector("[aria-selected=true]")?.textContent).join();
        if (chosen !== "Northland,Old Town,Old Town 2") throw new Error(`chosen in each column: ${chosen}`);
        if (cols().map((c) => c.getAttribute("aria-label")).join() !== "Province,District,Ward") throw new Error("columns named by level");
        if (document.activeElement !== cols()[2]) throw new Error("the last column has focus");
        const key2 = (k: string): void => key(document.activeElement!, k);
        key2("ArrowLeft");
        key2("ArrowLeft");
        key2("ArrowDown");
        key2("ArrowRight");
        await until(() => cols().length === 2 && cols()[1]!.textContent === "Lakeside", "Riverside's districts");
        key2("Enter");
        await until(() => cols().length === 3 && cols()[2]!.textContent === "Lakeside 1", "Lakeside's wards");
        key2("Enter");
        await until(() => value("ward") === 4 && !popup.matches(":popover-open"), "a ward chosen, closed");
        await until(() => ward!.textContent === "Riverside › Lakeside › Lakeside 1", "the new path");
        // anyLevel: Enter on a branch chooses it and opens its level.
        area!.click();
        const popup2 = area!.closest("ui-cascader")!.querySelector<HTMLElement>("[popover]")!;
        await until(() => !!popup2.querySelector("[role=option]"), "provinces");
        key(document.activeElement!, "Enter");
        await until(() => value("area") === 1 && popup2.querySelectorAll("[role=listbox]").length === 2, "a province chosen, its districts open");
      } finally {
        form.remove();
      }
    },
  ],
  [
    "ui-tree-table: a treegrid read level by level with its columns, rows drawn in view, keyboard, ticks, activate",
    async () => {
      const { calls, db } = places();
      const tt = new UiTreeTable();
      tt.setAttribute("label", "Places");
      tt.setAttribute("selection", "multi");
      tt.data = new UiDataClient(db);
      tt.schema = { resource: "places", type: "object", properties: { label: { title: "Place", type: "string" }, group: { title: "Group", type: "string" } } } as UiSchema;
      document.getElementById("stage")!.append(tt);
      const grid = tt.querySelector<HTMLElement>("[role=treegrid]")!;
      const rows = (): HTMLTableRowElement[] => [...grid.querySelectorAll<HTMLTableRowElement>("tbody tr[role=row]")];
      const active = (): HTMLTableRowElement => document.getElementById(grid.getAttribute("aria-activedescendant")!) as HTMLTableRowElement;
      const activated: unknown[] = [];
      tt.addEventListener("ui-activate", (e) => activated.push((e as CustomEvent<{ row: Record<string, unknown> }>).detail.row["label"]));
      try {
        await until(() => rows().length === 2, "the top level");
        if (grid.getAttribute("aria-label") !== "Places" || grid.getAttribute("aria-multiselectable") === null) throw new Error("named, multi");
        if ([...grid.querySelectorAll("thead th")].map((t) => t.textContent).join() !== "Place,Group") throw new Error("headers");
        const r0 = rows()[0]!;
        if (r0.getAttribute("aria-level") !== "1" || r0.getAttribute("aria-expanded") !== "false" || r0.cells[1]!.textContent !== "a") throw new Error(`a row: ${r0.outerHTML}`);
        if (calls.length !== 1) throw new Error(`one request: ${calls}`);
        grid.focus();
        key(grid, "ArrowRight");
        await until(() => rows().length === 5, "North opened");
        key(grid, "ArrowDown");
        key(grid, "ArrowRight");
        await until(() => grid.getAttribute("aria-rowcount") === "306", `North 1 opened: ${grid.getAttribute("aria-rowcount")}`);
        if (rows().length > 80) throw new Error(`only rows in view are drawn: ${rows().length}`);
        key(grid, "End");
        if (active().cells[0]!.textContent !== "South" || active().getAttribute("aria-rowindex") !== "306") throw new Error(`End: ${active().cells[0]!.textContent}`);
        key(grid, "Home");
        key(grid, "ArrowDown");
        key(grid, "ArrowDown");
        if (active().getAttribute("aria-level") !== "3") throw new Error("a site");
        key(grid, "ArrowLeft");
        if (active().cells[0]!.textContent !== "North 1") throw new Error(`Left goes to the parent: ${active().textContent}`);
        key(grid, "ArrowLeft");
        await until(() => grid.getAttribute("aria-rowcount") === "6", "North 1 closed");
        key(grid, "Home");
        key(grid, " ");
        if (JSON.stringify(tt.value) !== "[1]" || rows()[0]!.getAttribute("aria-selected") !== "true") throw new Error(`a branch ticked: ${JSON.stringify(tt.value)}`);
        key(grid, "Enter");
        if (activated.join() !== "North") throw new Error(`activated: ${activated}`);
        if ((calls.length as number) !== 3) throw new Error(`each level read once: ${calls}`);
      } finally {
        tt.remove();
      }
    },
  ],
];
