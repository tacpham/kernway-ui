import assert from "node:assert/strict";
import { test } from "node:test";
import { UiProblem } from "../../src/core/problem.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { clearRequestLog, recorded, requestLog } from "../../src/components/devtools/request-log.ts";

test("request log: every call recorded with its outcome and time; optional methods kept optional", async () => {
  clearRequestLog();
  const memory = new UiMemoryAdapter({ orders: [{ id: 1, code: "A", version: 1 }] });
  const a = recorded(memory, 3);
  await a.list("orders", { sort: "code" });
  await a.get("orders", 1);
  await assert.rejects(a.update("orders", 1, { code: "B" }, 7), UiProblem);
  const log = requestLog.peek();
  assert.deepEqual(log.map((e) => [e.method, e.target, e.outcome]), [["list", 'orders {"sort":"code"}', "ok"], ["get", "orders/1", "ok"], ["update", "orders/1", "error"]]);
  assert.equal(log[0]!.detail, "1 rows");
  assert.ok(log.every((e) => typeof e.ms === "number"));
  await a.list("orders", {});
  assert.equal(requestLog.peek().length, 3, "only the last 3 kept");
  assert.equal(typeof (a as { startExport?: unknown }).startExport, typeof (memory as { startExport?: unknown }).startExport);
});
