// Trees (components.md 6): a tree written out, one node chosen, with search; and a tree resource
// read level by level from an in-memory backend with latency, ticked a whole branch at a time.
// The request log shows each level asked for once, when opened.
import "../../src/components/tree/ui-tree.ts";
import "../../src/components/tree/ui-tree-table.ts";
import { UiTreeTable } from "../../src/components/tree/ui-tree-table.ts";
import type { UiTree } from "../../src/components/tree/ui-tree.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { UiTreeSource, type UiTreeItem } from "../../src/data/tree.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import type { UiSchema } from "../../src/schema/types.ts";

export const categories: UiTreeItem[] = [
  {
    id: "food",
    label: "Food",
    children: [
      { id: "bakery", label: "Bakery", children: [{ id: "bread", label: "Bread" }, { id: "cakes", label: "Cakes" }, { id: "pastry", label: "Pastry" }] },
      { id: "dairy", label: "Dairy", children: [{ id: "milk", label: "Milk" }, { id: "cheese", label: "Cheese" }, { id: "yogurt", label: "Yogurt" }] },
      { id: "fruit", label: "Fruit and vegetables" },
    ],
  },
  {
    id: "drinks",
    label: "Drinks",
    children: [
      { id: "water", label: "Water" },
      { id: "juice", label: "Juice" },
      { id: "tea", label: "Tea and coffee", children: [{ id: "tea-black", label: "Black tea" }, { id: "tea-green", label: "Green tea" }, { id: "coffee", label: "Coffee beans" }] },
    ],
  },
  { id: "home", label: "Home", children: [{ id: "cleaning", label: "Cleaning" }, { id: "kitchen", label: "Kitchen" }, { id: "garden", label: "Garden", disabled: true }] },
  { id: "gifts", label: "Gift cards" },
];

/** Regions › 12 areas › 40 sites each: a tree resource (parentId, hasChildren). */
export function places(): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  const regions = ["North", "South", "East", "West", "Central"];
  let id = 1;
  for (const r of regions) {
    const rid = id++;
    rows.push({ id: rid, label: `${r} region`, code: r.slice(0, 2).toUpperCase(), kind: "region", budget: null, parentId: null, hasChildren: true });
    for (let a = 1; a <= 12; a++) {
      const aid = id++;
      rows.push({ id: aid, label: `${r} area ${a}`, code: `${r.slice(0, 2).toUpperCase()}-${a}`, kind: "area", budget: null, parentId: rid, hasChildren: true });
      for (let s = 1; s <= 40; s++) {
        const site = `${String(s).padStart(2, "0")}`;
        rows.push({ id: id++, label: `${r} ${a}-${site} site`, code: `${r.slice(0, 2).toUpperCase()}-${a}-${site}`, kind: "site", budget: 1000 * ((id * 37) % 90 + 10), parentId: aid, hasChildren: false });
      }
    }
  }
  return rows;
}

function block(frame: HTMLElement, title: string, tree: UiTree, note: string): HTMLElement {
  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = title;
  const out = document.createElement("output");
  out.className = "gallery-log";
  const show = (): void => void (out.textContent = `value: ${JSON.stringify(tree.value)}`);
  tree.addEventListener("ui-change", show);
  tree.addEventListener("ui-activate", (e) => (out.textContent = `activated: ${JSON.stringify((e as CustomEvent).detail.id)}`));
  const p = document.createElement("p");
  p.textContent = note;
  frame.append(h, p, tree, out);
  show();
  return out;
}

export function render(frame: HTMLElement): void {
  const single = document.createElement("ui-tree") as UiTree;
  single.setAttribute("label", "Categories");
  single.toggleAttribute("searchable", true);
  single.items = categories;
  single.value = "cheese";
  block(frame, "Categories", single, "One node; Enter or a double click on the chosen one activates it. Garden is disabled.");

  const log = document.createElement("ol");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Requests");
  const all = places();
  // The same places as one resource per level, for the cascader.
  const regions = all.filter((r) => r["parentId"] === null).map(({ id, label }) => ({ id, label }));
  const regionIds = new Set(regions.map((r) => r.id));
  const areas = all.filter((r) => regionIds.has(r["parentId"] as number)).map(({ id, label, parentId }) => ({ id, label, regionId: parentId }));
  const areaIds = new Set(areas.map((a) => a.id));
  const sites = all.filter((r) => areaIds.has(r["parentId"] as number)).map(({ id, label, parentId }) => ({ id, label, areaId: parentId }));
  const db = new UiMemoryAdapter({ places: all, regions, areas, sites }, {
    latency: 300,
    onRequest: (c) => {
      const li = document.createElement("li");
      li.textContent = `${c.method} /${c.resource} ${c.query?.filter ? JSON.stringify(c.query.filter) : ""}${c.query?.q ? ` q=${c.query.q}` : ""}`;
      log.append(li);
    },
  });
  const multi = document.createElement("ui-tree") as UiTree;
  multi.setAttribute("label", "Sites");
  multi.setAttribute("selection", "multi");
  multi.toggleAttribute("searchable", true);
  multi.source = new UiTreeSource({ resource: "places" }, new UiDataClient(db));
  multi.value = [15];
  block(frame, "Sites (a tree resource)", multi, "Ticks: a whole branch is one id; tick every area of a region and the region is ticked instead. Search asks the server, then the matches' ancestors.");
  frame.append(log);

  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = "In a form (ui-tree-select, ui-cascader)";
  const form = new UiFormElement();
  form.data = new UiDataClient(db);
  form.schema = {
    type: "object",
    required: ["category"],
    properties: {
      category: { title: "Category", type: "string", "x-ui-options": { tree: categories }, description: "One node; the field shows its path." },
      sites: { title: "Sites", type: "array", items: { type: "integer" }, "x-ui-options": { resource: "places", parentField: "parentId" }, description: "Ticks, read level by level from the server." },
      site: {
        title: "Delivery site",
        type: "integer",
        "x-ui-options": { levels: [{ resource: "regions", title: "Region" }, { resource: "areas", parentField: "regionId", title: "Area" }, { resource: "sites", parentField: "areaId", title: "Site" }] },
        description: "A cascader: one resource per level (ui-cascader).",
      },
    },
  } as UiSchema;
  form.value = { category: "tea-green", sites: [2, 63], site: 1220 };
  const out = document.createElement("output");
  out.className = "gallery-log";
  form.addEventListener("ui-change", () => (out.textContent = JSON.stringify(form.value)));
  frame.append(h, form, out);

  // A tree with columns: the same places, each level read when first opened.
  const h2 = document.createElement("h2");
  h2.className = "gallery-subtitle";
  h2.textContent = "A tree with columns (ui-tree-table)";
  const tt = new UiTreeTable();
  tt.setAttribute("label", "Places");
  tt.setAttribute("selection", "multi");
  tt.data = new UiDataClient(db);
  tt.schema = {
    resource: "places",
    type: "object",
    properties: {
      label: { title: "Place", type: "string" },
      code: { title: "Code", type: "string" },
      kind: { title: "Kind", type: "string", "x-ui-options": { labels: { region: "Region", area: "Area", site: "Site" } } },
      budget: { title: "Budget", type: "number", widget: "money" },
    },
  } as UiSchema;
  const out2 = document.createElement("output");
  out2.className = "gallery-log";
  tt.addEventListener("ui-change", () => (out2.textContent = `value: ${JSON.stringify(tt.value)}`));
  tt.addEventListener("ui-activate", (e) => (out2.textContent = `activated: ${JSON.stringify((e as CustomEvent<{ id: unknown }>).detail.id)}`));
  frame.append(h2, tt, out2);
}
