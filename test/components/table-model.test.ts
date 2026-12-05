import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedActions, cellText, columnsFrom, filterParam, nextSort, pageWindow, routeFor, sortParam, tableSpec, UiSelection } from "../../src/components/table/table-model.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const orders: UiSchema = {
  type: "object",
  properties: {
    code: { title: "Code", type: "string", "x-ui-sortable": true, "x-ui-filterable": "text" },
    customerName: { type: "string" },
    total: { type: "number", widget: "money", "x-ui-sortable": true },
    status: { enum: ["new", "paid"], "x-ui-options": { labels: { new: "New", paid: "Paid" } } },
    paid: { type: "boolean" },
    orderedOn: { type: "string", format: "date" },
    address: { type: "object", properties: {} },
    lines: { type: "array" },
  },
};

test("columns come from the schema (objects and arrays left out) or from x-ui-table", () => {
  const cols = columnsFrom(orders);
  assert.deepEqual(cols.map((c) => c.field), ["code", "customerName", "total", "status", "paid", "orderedOn"]);
  assert.equal(cols[1]?.title, "Customer name");
  assert.equal(cols[0]?.["x-ui-sortable"], true);
  assert.equal(cols[0]?.["x-ui-filterable"], "text");
  const declared = columnsFrom({ ...orders, "x-ui-table": { columns: [{ field: "total", title: "Amount" }, { field: "code" }] } });
  assert.deepEqual(declared.map((c) => c.title), ["Amount", "Code"]);
  assert.equal(declared[0]?.schema.widget, "money");
  assert.deepEqual(tableSpec(orders), { mode: "pages", rowKey: "id", selection: "none", rowClick: "none", pageSize: 20, fit: false });
  assert.deepEqual([tableSpec({ "x-ui-table": { pageSize: "fit" } }).pageSize, tableSpec({ "x-ui-table": { pageSize: "fit" } }).fit], [20, true]);
  assert.equal(tableSpec({ "x-ui-table": { detailRoute: "/o/{id}" } }).rowClick, "open");
});

test("sort: ascending → descending → off; Shift keeps the other keys", () => {
  let s = nextSort([], "code", false);
  assert.equal(sortParam(s), "code");
  s = nextSort(s, "code", false);
  assert.equal(sortParam(s), "-code");
  s = nextSort(s, "code", false);
  assert.equal(sortParam(s), "");
  s = nextSort(nextSort([], "code", false), "total", true);
  assert.equal(sortParam(s), "code,total");
  s = nextSort(s, "code", true);
  assert.equal(sortParam(s), "-code,total");
  s = nextSort(s, "code", true);
  assert.equal(sortParam(s), "total");
  assert.equal(sortParam(nextSort(s, "code", false)), "code", "a plain click sorts by that column alone");
  assert.deepEqual(filterParam({ code: " A1 ", name: "  " }), { code: { contains: "A1" } });
  // A quick filter's pick: an exact value, numbers and words alike.
  assert.deepEqual(filterParam({ categoryId: "=5", kind: '="service"' }), { categoryId: 5, kind: "service" });
});

test("selection: ids, Shift ranges, page checkbox, all matching minus exceptions", () => {
  const rows = [1, 2, 3, 4, 5];
  const sel = new UiSelection();
  sel.click(rows, 1);
  sel.click(rows, 3, true);
  assert.deepEqual([...sel.ids.values()], [2, 3, 4], "ids keep their type");
  assert.equal(sel.pageState(rows), "some");
  sel.togglePage(rows);
  assert.equal(sel.pageState(rows), "all");
  sel.togglePage(rows);
  assert.equal(sel.pageState(rows), "none");
  sel.click(rows, 0);
  assert.deepEqual(sel.request(), { ids: [1] });
  sel.click(rows, 9);
  sel.click(rows, 4, true);
  assert.equal(sel.count(5), 5, "range from the last click (row 1) on");

  sel.selectAllMatching();
  sel.set(3, false);
  assert.equal(sel.has(3), false);
  assert.equal(sel.has(999), true, "a row never loaded is selected too");
  assert.equal(sel.count(1234), 1233);
  assert.deepEqual(sel.request("an", { status: "new" }), { all: true, q: "an", filter: { status: "new" }, except: [3] });
  sel.set(3, true);
  assert.deepEqual(sel.request(), { all: true, except: [] });
  sel.clear();
  assert.equal(sel.count(10), 0);
});

test("selection: a new search or filter asks about ids, drops all matching (restorable)", () => {
  const s = new UiSelection();
  assert.equal(s.scopeTo("a"), null, "nothing selected");
  s.set(1, true);
  assert.equal(s.scopeTo("a"), null, "same scope");
  assert.equal(s.scopeTo("b"), "ask");
  assert.equal(s.has(1), true, "ids stay selected until answered");
  assert.equal(s.restore(), null, "nothing was dropped");
  s.selectAllMatching();
  s.set(7, false);
  assert.equal(s.scopeTo("c"), "dropped");
  assert.equal(s.all, false);
  assert.equal(s.count(100), 0);
  assert.equal(s.restore(), "b", "back to the scope it was made under");
  assert.deepEqual([s.all, s.has(7), s.count(100)], [true, false, 99]);
  assert.equal(s.scopeTo("b"), null);
  assert.equal(s.restore(), null, "restored once");
});

test("cells: grouped numbers, money, labels, yes/no, dates, references", () => {
  const cols = Object.fromEntries(columnsFrom(orders).map((c) => [c.field, c]));
  assert.equal(cellText(1234567, cols["total"]!, "en"), "1,234,567.00");
  assert.equal(cellText(1234567.5, cols["total"]!, "de"), "1.234.567,50");
  // Numbers in the number locale, dates in the language.
  assert.equal(cellText(1234567.5, cols["total"]!, "vi", undefined, "en-US"), "1,234,567.50");
  assert.equal(cellText("2026-12-02", cols["orderedOn"]!, "en", undefined, "de"), "Dec 2, 2026");
  assert.equal(cellText("paid", cols["status"]!, "en"), "Paid");
  assert.equal(cellText(true, cols["paid"]!, "de", ["Ja", "Nein"]), "Ja");
  assert.equal(cellText("2026-12-02", cols["orderedOn"]!, "en"), "Dec 2, 2026");
  assert.equal(cellText(null, cols["code"]!, "en"), "");
  assert.equal(cellText({ id: 5, label: "District 1" }, cols["code"]!, "en"), "District 1");
  assert.equal(cellText(42, { field: "n", title: "N", schema: {} }, "en"), "42");
  assert.equal(cellText("2026-12-02T07:30:00Z", { field: "t", title: "T", schema: { format: "date-time" } }, "en").includes("2026"), true);
});

test("page window and detail routes", () => {
  assert.deepEqual(pageWindow(1, 1), [1]);
  assert.deepEqual(pageWindow(5, 10), [1, null, 4, 5, 6, null, 10]);
  assert.deepEqual(pageWindow(2, 4), [1, 2, 3, 4]);
  assert.equal(routeFor("/orders/{id}/edit", { id: "A 1" }), "/orders/A%201/edit");
});

test("allowedActions filters by role and tidies separators", () => {
  const actions = [
    { name: "edit" },
    { type: "separator" as const },
    { name: "delete", roles: ["manager"] },
  ];
  assert.deepEqual(allowedActions(actions, null).map((a) => a.name ?? a.type), ["edit", "separator", "delete"]);
  assert.deepEqual(allowedActions(actions, ["manager"]).map((a) => a.name ?? a.type), ["edit", "separator", "delete"]);
  // without the role the delete goes, and the separator left at the end with it
  assert.deepEqual(allowedActions(actions, ["clerk"]).map((a) => a.name ?? a.type), ["edit"]);
  assert.deepEqual(allowedActions([{ type: "separator" }, { type: "separator" }, { name: "a" }], null).map((a) => a.name ?? a.type), ["a"]);
});

test("grid move: arrows, Home/End, pages, kept inside the grid; search boxes keep across keys", async () => {
  const { gridMove } = await import("../../src/components/table/table-model.ts");
  const o = { last: 10, page: 4, ctrl: false, typing: false };
  assert.deepEqual(gridMove("ArrowDown", 2, 1, o), [3, 1]);
  assert.deepEqual(gridMove("ArrowUp", 0, 1, o), [0, 1]);
  assert.deepEqual(gridMove("ArrowLeft", 2, 0, o), [2, 0]);
  assert.deepEqual(gridMove("End", 2, 1, { ...o, ctrl: true }), [10, 99]);
  assert.deepEqual(gridMove("Home", 5, 3, { ...o, ctrl: true }), [0, 0]);
  assert.deepEqual(gridMove("PageDown", 8, 1, o), [10, 1]);
  assert.equal(gridMove("ArrowRight", 2, 1, { ...o, typing: true }), null);
  assert.deepEqual(gridMove("ArrowDown", 2, 1, { ...o, typing: true }), [3, 1]);
  assert.equal(gridMove("x", 2, 1, o), null);
});

test("bulk action list: a bare name becomes an action; delete asks first", async () => {
  const { bulkActionList } = await import("../../src/components/table/table-model.ts");
  assert.deepEqual(bulkActionList({ bulkActions: ["archive", "delete", { name: "tag", label: "Tag" }] }), [
    { name: "archive", label: "ui.action.archive" },
    { name: "delete", label: "ui.action.delete", danger: true, confirm: true },
    { name: "tag", label: "Tag" },
  ]);
  assert.deepEqual(bulkActionList({}), []);
});

test("titleColumn: titleField, else the first column that is not a picture", async () => {
  const { titleColumn, columnsFrom } = await import("../../src/components/table/table-model.ts");
  const schema = { type: "object", properties: { photo: { type: "string", widget: "avatar" }, color: { type: "string" }, name: { type: "string" }, code: { type: "string" } }, "x-ui-table": { columns: [{ field: "photo" }, { field: "color", widget: "swatch" }, { field: "name" }, { field: "code" }] } } as never;
  const cols = columnsFrom(schema);
  assert.equal(titleColumn(cols, {})?.field, "name");
  assert.equal(titleColumn(cols, { titleField: "code" })?.field, "code");
  assert.equal(titleColumn(cols.slice(0, 1), {})?.field, "photo");
});

test("selection with no page (virtual mode): the header box stands for every matching row", () => {
  const sel = new UiSelection();
  assert.equal(sel.pageState(), "none");
  sel.set(5, true);
  assert.equal(sel.pageState(), "some", "a row picked by hand");
  sel.togglePage();
  assert.equal(sel.all, true);
  assert.equal(sel.pageState(), "all");
  assert.deepEqual(sel.request("x", { type: "refund" }), { all: true, q: "x", filter: { type: "refund" }, except: [] });
  sel.set(9, false);
  assert.equal(sel.pageState(), "some", "all but one");
  sel.togglePage();
  assert.equal(sel.pageState(), "all", "some → all again");
  sel.togglePage();
  assert.equal(sel.pageState(), "none");
  assert.equal(sel.count(1_000_000), 0);
});
