// ui-tree and ui-tree-select: the keyboard of a WAI-ARIA tree, levels read once and only when
// opened, whole-branch ticks, a search over the server, and the field in a form.
import "../../src/components/tree/ui-tree.ts";
import "../../src/components/tree/ui-tree-select.ts";
import "../../src/components/form/ui-form.ts";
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
        const search = tree.querySelector<HTMLInputElement>(".ui-tree__search")!;
        search.value = "South 2.15";
        search.dispatchEvent(new Event("input"));
        await until(() => !!item("South 2.150"), "the matches with their ancestors");
        const shown = [...list.querySelectorAll("[role=treeitem]")].map((r) => r.textContent);
        if (shown.slice(0, 3).join() !== "South,South 2,South 2.150" || shown.length !== 12) throw new Error(`search rows: ${shown.join()}`);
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
];
