import assert from "node:assert/strict";
import { test } from "node:test";
import { UiProblem } from "../../src/core/problem.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { isNetworkError, makeConnection, resilient } from "../../src/data/resilient.ts";

test("resilient: network errors are told from answers", () => {
  assert.ok(isNetworkError(new TypeError("Failed to fetch")));
  assert.ok(isNetworkError(new UiProblem(503)));
  assert.ok(!isNetworkError(new UiProblem(409)));
  assert.ok(!isNetworkError(new UiProblem(422)));
  assert.ok(!isNetworkError(new Error("boom")));
});

test("resilient: reads are tried again on network failures, not on answers", async () => {
  const memory = new UiMemoryAdapter({ orders: [{ id: 1, version: 1 }] });
  let calls = 0;
  let fail: unknown[] = [new TypeError("Failed to fetch"), new UiProblem(503)];
  const list = memory.list.bind(memory);
  memory.list = (...a: Parameters<typeof list>) => {
    calls++;
    const e = fail.shift();
    return e ? Promise.reject(e) : list(...a);
  };
  const conn = makeConnection(true);
  const a = resilient(memory, { delay: 1, connection: conn });
  assert.equal((await a.list("orders", {})).items.length, 1);
  assert.equal(calls, 3);
  // A third failure is one too many.
  calls = 0;
  fail = [new TypeError("x"), new TypeError("x"), new TypeError("x")];
  await assert.rejects(a.list("orders", {}), TypeError);
  assert.equal(calls, 3);
  // An answer is not tried again.
  calls = 0;
  fail = [new UiProblem(400)];
  await assert.rejects(a.list("orders", {}), UiProblem);
  assert.equal(calls, 1);
  // A cancelled read stops.
  fail = [new TypeError("x")];
  const c = new AbortController();
  const p = a.list("orders", {}, { signal: c.signal });
  c.abort(new Error("gone"));
  await assert.rejects(p, /gone|x/);
});

test("resilient: writes wait while offline and go once the connection is back", async () => {
  const memory = new UiMemoryAdapter({ orders: [] });
  const conn = makeConnection(false);
  const a = resilient(memory, { delay: 1, connection: conn });
  let done = false;
  const p = a.create("orders", { code: "A" }).then((r) => ((done = true), r));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(done, false);
  assert.equal(conn.waiting.peek(), 1);
  assert.equal((await memory.list("orders", {})).items.length, 0);
  conn.online.value = true;
  const saved = await p;
  assert.equal(saved["code"], "A");
  assert.equal(conn.waiting.peek(), 0);
  // A write that fails on the wire is not sent again.
  let creates = 0;
  memory.create = () => (creates++, Promise.reject(new TypeError("Failed to fetch")));
  await assert.rejects(a.create("orders", { code: "B" }), TypeError);
  assert.equal(creates, 1);
});
