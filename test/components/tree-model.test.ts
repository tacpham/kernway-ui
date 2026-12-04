import { test } from "node:test";
import assert from "node:assert/strict";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { UiTreeSource, type UiTreeItem } from "../../src/data/tree.ts";
import type { UiListQuery } from "../../src/data/types.ts";
import { UiTreeChecks, visibleRows } from "../../src/components/tree/tree-model.ts";

const tree: UiTreeItem[] = [
  { id: "a", label: "Animals", children: [{ id: "cat", label: "Cat" }, { id: "dog", label: "Dog" }, { id: "fish", label: "Fish", children: [{ id: "cod", label: "Cod" }, { id: "eel", label: "Eel" }] }] },
  { id: "p", label: "Plants", children: [{ id: "oak", label: "Oak" }] },
  { id: "r", label: "Rocks" },
];

test("rows: the top, then the children of each open branch; levels, places, leaves", () => {
  const s = new UiTreeSource({ tree });
  assert.deepEqual(visibleRows(s, new Set()).map((r) => `${r.node.id}:${r.level}:${r.pos}/${r.size}:${r.expanded}`), ["a:1:1/3:false", "p:1:2/3:false", "r:1:3/3:null"]);
  assert.deepEqual(visibleRows(s, new Set(["a", "fish"])).map((r) => `${r.node.id}:${r.level}`), ["a:1", "cat:2", "dog:2", "fish:2", "cod:3", "eel:3", "p:1", "r:1"]);
});

test("a search keeps the matches and their ancestors, open unless closed", async () => {
  const s = new UiTreeSource({ tree });
  const { hits, shown } = await s.search("e");
  assert.ok(hits.has("eel") && !hits.has("cat"));
  assert.deepEqual(visibleRows(s, new Set(), shown).map((r) => r.node.id), ["a", "fish", "eel"]);
  assert.deepEqual(visibleRows(s, new Set(["fish"]), shown).map((r) => `${r.node.id}:${r.expanded}`), ["a:true", "fish:false"]);
});

test("branch ticks: a whole branch is one id; a full level ticks its branch; unticking one keeps its siblings", () => {
  const s = new UiTreeSource({ tree });
  const c = new UiTreeChecks(s);
  c.toggle("cod");
  assert.deepEqual(c.value, ["cod"]);
  assert.equal(c.state("fish"), "mixed");
  assert.equal(c.state("a"), "mixed");
  c.toggle("eel");
  assert.deepEqual(c.value, ["fish"], "both children: their branch");
  c.toggle("cat");
  c.toggle("dog");
  assert.deepEqual(c.value, ["a"], "all of Animals");
  assert.equal(c.state("eel"), true);
  c.toggle("eel");
  assert.deepEqual(c.value.map(String).sort(), ["cat", "cod", "dog"]);
  assert.equal(c.state("fish"), "mixed");
  c.toggle("a");
  assert.deepEqual(c.value, ["a"], "ticking a mixed branch takes in what was under it");
  c.toggle("a");
  assert.deepEqual(c.value, []);
});

test("independent ticks", () => {
  const c = new UiTreeChecks(new UiTreeSource({ tree }), "independent");
  c.toggle("cod");
  c.toggle("eel");
  assert.deepEqual(c.value, ["cod", "eel"]);
  assert.equal(c.state("fish"), false);
});

test("a remote tree: a level per request, once; a path read upwards in one request per level", async () => {
  const calls: string[] = [];
  const rows = [
    { id: 1, label: "Europe", parentId: null, hasChildren: true },
    { id: 2, label: "France", parentId: 1, hasChildren: true },
    { id: 3, label: "Paris", parentId: 2, hasChildren: false },
    { id: 4, label: "Lyon", parentId: 2, hasChildren: false },
    { id: 5, label: "Asia", parentId: null, hasChildren: true },
    { id: 6, label: "Japan", parentId: 5 },
  ];
  const memory = new UiMemoryAdapter({ places: rows });
  const adapter = { ...memory, list: (r: string, q: UiListQuery) => (calls.push(JSON.stringify(q.filter)), memory.list(r, q)) } as unknown as UiMemoryAdapter;
  const s = new UiTreeSource({ resource: "places" }, new UiDataClient(adapter));
  assert.equal(s.known(null), undefined);
  const top = await s.children(null);
  assert.deepEqual(top.map((n) => n.label), ["Asia", "Europe"]);
  assert.deepEqual(calls, ['{"parentId":{"null":true}}']);
  await s.children(null);
  assert.equal(calls.length, 1, "read once");
  assert.equal(s.node(5)?.leaf, false);

  const fresh = new UiTreeSource({ resource: "places" }, new UiDataClient(adapter));
  calls.length = 0;
  const [p1, p2] = await Promise.all([fresh.path(3), fresh.path(4)]);
  assert.deepEqual(p1.map((n) => n.label), ["Europe", "France", "Paris"]);
  assert.deepEqual(p2.map((n) => n.label), ["Europe", "France", "Lyon"]);
  assert.deepEqual(calls, ['{"id":{"in":["3","4"]}}', '{"id":{"in":["2"]}}', '{"id":{"in":["1"]}}']);
  const japan = await fresh.children(5);
  assert.equal(japan[0]?.leaf, null, "unknown until opened");
  assert.deepEqual(await fresh.children(6), []);
  assert.equal(fresh.node(6)?.leaf, true);
});
