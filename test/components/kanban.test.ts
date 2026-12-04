import { test } from "node:test";
import assert from "node:assert/strict";
import { limitState, moveItem, rankBetween } from "../../src/components/kanban/kanban-model.ts";

test("kanban: ranks between cards, at the ends, in an empty column", () => {
  assert.equal(rankBetween(1, 2), 1.5);
  assert.equal(rankBetween(undefined, 5), 4);
  assert.equal(rankBetween(5), 6);
  assert.equal(rankBetween(), 0);
  assert.equal(rankBetween(Number.NaN, 3), 2);
});

test("kanban: limits", () => {
  assert.equal(limitState(3), undefined);
  assert.equal(limitState(2, 3), "under");
  assert.equal(limitState(3, 3), "at");
  assert.equal(limitState(4, 3), "over");
});

test("kanban: moving a card keeps the others in order", () => {
  const [c1, c2, c3, c4] = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  const lists = new Map([["todo", [c1, c2, c3]], ["done", [c4]]]);
  const a = moveItem(lists, c1, "todo", 1)!;
  assert.deepEqual(a.get("todo")!.map((x) => x.id), [2, 1, 3]);
  const b = moveItem(lists, c3, "done", 0)!;
  assert.deepEqual(b.get("todo")!.map((x) => x.id), [1, 2]);
  assert.deepEqual(b.get("done")!.map((x) => x.id), [3, 4]);
  assert.deepEqual(moveItem(lists, c2, "new", 9)!.get("new")!.map((x) => x.id), [2]);
  assert.equal(moveItem(lists, { id: 99 }, "done", 0), null);
  assert.deepEqual(lists.get("todo")!.map((x) => x.id), [1, 2, 3]);
});
