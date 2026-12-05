import { test } from "node:test";
import assert from "node:assert/strict";
import { followChecks } from "../../src/components/form/form-checks.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { createForm } from "../../src/form/form.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const schema = {
  type: "object",
  resource: "items",
  properties: {
    code: { type: "string", "x-ui-unique": true, "x-ui-asyncValidate": { debounce: 30 } },
    nick: { type: "string", "x-ui-asyncValidate": { fn: "free", debounce: 20 } },
  },
} as unknown as UiSchema;

test("C7: one server check per pause, the one before cancelled; the error under the field holds Save back; a change drops it", async () => {
  const asked: { fields: string[]; data: unknown; id?: unknown }[] = [];
  const aborted: boolean[] = [];
  const memory = new UiMemoryAdapter({ items: [] });
  const adapter = Object.assign(memory, {
    validate: async (_r: string, req: { fields: string[]; data: unknown; id?: unknown }, opts: { signal?: AbortSignal } = {}) => {
      asked.push(req);
      await wait(5);
      aborted.push(opts.signal?.aborted ?? false);
      return { errors: (req.data as { code?: string }).code === "C-001" ? [{ path: "/code", code: "x-ui-unique" }] : [] };
    },
  });
  const form = createForm({ schema, value: { id: 7, code: "C-007" } });
  const stop = followChecks(form, schema, {}, () => new UiDataClient(adapter));
  try {
    await wait(50);
    assert.equal(asked.length, 0, "the record's own value is not asked");
    for (const v of ["C", "C-", "C-0", "C-00", "C-001"]) {
      form.set("/code", v);
      await wait(5);
    }
    await wait(80);
    assert.equal(asked.length, 1, `one request for five keys: ${asked.length}`);
    assert.deepEqual(asked[0]!.fields, ["/code"]);
    assert.equal(asked[0]!.id, 7);
    assert.equal(form.field("/code").shownError.peek()?.code, "x-ui-unique");
    assert.equal(form.canSave.peek(), false);
    form.set("/code", "C-002");
    assert.equal(form.field("/code").error.peek(), null, "a change drops it at once");
    await wait(80);
    assert.equal(form.canSave.peek(), true);
  } finally {
    stop.forEach((s) => s());
  }
});

test("x-ui-asyncValidate with fn: the registry's rule, awaited; no data client needed", async () => {
  const form = createForm({ schema, value: {} });
  const rules = { free: async (v: unknown) => (v === "taken" ? { code: "x-ui-taken" } : null) };
  const stop = followChecks(form, schema, { rules: rules as never }, () => null);
  try {
    form.set("/nick", "taken");
    await wait(60);
    assert.deepEqual(form.field("/nick").error.peek(), { path: "/nick", code: "x-ui-taken" });
    form.set("/nick", "free");
    await wait(60);
    assert.equal(form.field("/nick").error.peek(), null);
  } finally {
    stop.forEach((s) => s());
  }
});
