import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutToSave, moveColumn, moveColumnTo, pinColumn, pinOffsets, readLayout, resizeColumn, shownColumns, toggleColumn } from "../../src/components/table/table-columns.ts";

const cols = [{ field: "code" }, { field: "name" }, { field: "city", hidden: true }, { field: "total" }];
const fields = (layout = readLayout(cols, undefined)) => shownColumns(cols, layout).map((c) => c.field);

test("readLayout: the schema's own layout, nothing saved", () => {
  const l = readLayout(cols, undefined);
  assert.deepEqual(l, { hidden: ["city"], order: ["code", "name", "city", "total"], widths: {}, pinned: {} });
  assert.deepEqual(fields(l), ["code", "name", "total"]);
  assert.equal(layoutToSave(cols, l), undefined, "nothing to save");
});

test("readLayout: an older saved list of hidden fields still reads", () => {
  assert.deepEqual(readLayout(cols, ["name", "gone"]).hidden, ["name"]);
});

test("readLayout: a saved layout is cleaned and fitted to the schema", () => {
  const l = readLayout([...cols, { field: "note" }], {
    hidden: ["gone"],
    order: ["total", "code", "gone", "name"],
    widths: { name: 20, total: 180.6, gone: 100, code: "wide" },
    pinned: { total: "end", code: "top", gone: "start" },
  });
  assert.deepEqual(l.hidden, []);
  assert.deepEqual(l.order, ["total", "note", "code", "name", "city"], "unknown fields dropped, new ones after their schema neighbour");
  assert.deepEqual(l.widths, { name: 48, total: 181 }, "at least 48 px, whole px");
  assert.deepEqual(l.pinned, { total: "end" });
});

test("readLayout: the last column cannot be hidden", () => {
  assert.deepEqual(readLayout(cols, { hidden: ["code", "name", "city", "total"] }).hidden, ["name", "city", "total"]);
});

test("pinned columns go to their side; moving stays on the same side", () => {
  let l = readLayout(cols, undefined);
  l = pinColumn(l, "total", "start");
  l = pinColumn(l, "code", "end");
  assert.deepEqual(fields(l), ["total", "name", "code"]);
  assert.equal(moveColumn(cols, l, "name", -1), l, "name cannot pass a pinned column");
  l = pinColumn(l, "code", null);
  l = moveColumn(cols, l, "code", 1);
  assert.deepEqual(fields(l), ["total", "name", "code"]);
  assert.deepEqual(layoutToSave(cols, l)?.pinned, { total: "start" });
});

test("resize and toggle", () => {
  let l = resizeColumn(readLayout(cols, undefined), "name", 10);
  assert.equal(l.widths["name"], 48);
  l = resizeColumn(l, "name", null);
  assert.deepEqual(l.widths, {});
  l = toggleColumn(l, "city");
  assert.deepEqual(fields(l), ["code", "name", "city", "total"]);
  l = toggleColumn(toggleColumn(toggleColumn(l, "code"), "name"), "city");
  assert.deepEqual(fields(l), ["total"]);
  assert.equal(toggleColumn(l, "total"), l, "the last shown column stays");
});

test("pinOffsets: each pinned column after those pinned before it", () => {
  let l = readLayout(cols, undefined);
  l = pinColumn(pinColumn(pinColumn(l, "code", "start"), "name", "start"), "total", "end");
  const shown = shownColumns(cols, l);
  assert.deepEqual(pinOffsets(shown, l, [100, 150, 80]), [0, 100, 0]);
});

test("moveColumnTo: to a place, stopping at a pinned side", () => {
  let l = readLayout(cols, undefined);
  l = moveColumnTo(cols, l, "total", 0);
  assert.deepEqual(fields(l), ["total", "code", "name"]);
  l = pinColumn(l, "name", "end");
  l = moveColumnTo(cols, l, "total", 2);
  assert.deepEqual(fields(l), ["code", "total", "name"], "stops before the pinned column");
});
