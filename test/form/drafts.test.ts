import assert from "node:assert/strict";
import { test } from "node:test";
import { clearDraft, draftOffer, loadDraft, saveDraft, type UiDraftStorage } from "../../src/form/drafts.ts";

function memory(): UiDraftStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

test("a draft is kept while it differs from its base, and dropped when back to it", () => {
  const s = memory();
  const base = { name: "Ana", qty: 1 };
  saveDraft(s, "order-1", { name: "Ana", qty: 3 }, base, 1000);
  assert.deepEqual(loadDraft(s, "order-1"), { value: { name: "Ana", qty: 3 }, base, savedAt: 1000 });
  assert.ok(s.data.has("ui-draft:order-1"));
  saveDraft(s, "order-1", { qty: 1, name: "Ana" }, base);
  assert.equal(loadDraft(s, "order-1"), null);
});

test("unreadable or broken storage never throws", () => {
  const s = memory();
  s.data.set("ui-draft:x", "{not json");
  assert.equal(loadDraft(s, "x"), null);
  s.data.set("ui-draft:y", JSON.stringify({ value: 1 }));
  assert.equal(loadDraft(s, "y"), null);
  const full: UiDraftStorage = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("quota");
    },
    removeItem: () => {
      throw new Error("denied");
    },
  };
  saveDraft(full, "k", 1, 2);
  assert.equal(loadDraft(full, "k"), null);
  clearDraft(full, "k");
});

test("what to offer: nothing, restore, or a conflict when the record changed since", () => {
  const base = { qty: 1 };
  const draft = { value: { qty: 3 }, base, savedAt: 0 };
  assert.equal(draftOffer(null, base), "none");
  assert.equal(draftOffer(draft, { qty: 3 }), "none");
  assert.equal(draftOffer(draft, { qty: 1 }), "restore");
  assert.equal(draftOffer(draft, { qty: 2 }), "conflict");
});
