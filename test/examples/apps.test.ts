import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { UiAppBackend, type UiAppRequest } from "../../examples/apps/backend.ts";
import { functions } from "../../examples/apps/functions.js";
import { seed } from "../../examples/apps/seed.ts";
import { checkSchema } from "../../src/schema/check.ts";
import type { UiSchema } from "../../src/schema/types.ts";
import { validate } from "../../src/schema/validate.ts";

type Json = Record<string, any>;
const dir = join(import.meta.dirname, "../../examples/apps/schemas");
const files = readdirSync(dir, { withFileTypes: true }).filter((f) => f.name.endsWith(".json")).map((f) => f.name);
const schemas = files.map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as UiSchema);
const app = (): ((r: UiAppRequest) => Promise<{ status: number; json: Json }>) => {
  const b = new UiAppBackend(schemas, seed(), functions);
  return async (r) => {
    const out = await b.handle(r);
    return { status: out.status, json: (out.body ?? {}) as Json };
  };
};

test("reference apps: every schema lints with the functions registered, is at most 150 lines (U3), and its seed records are valid", () => {
  const data = seed();
  for (const f of files) {
    const text = readFileSync(join(dir, f), "utf8");
    const s = JSON.parse(text) as UiSchema;
    assert.deepEqual(checkSchema(s, { registry: functions }).map((p) => `${p.path} ${p.message}`), [], f);
    assert.ok(text.split("\n").length <= 150, `${f} is longer than 150 lines`);
    for (const r of data[(s as Json)["resource"]] ?? []) assert.deepEqual(validate(s, r, functions), [], `${f} record ${r["id"]}`);
  }
});

test("reference apps backend: list with paging, sort and filter; 422 with the schema's errors and x-ui-unique; versions", async () => {
  const call = app();
  const page = await call({ method: "GET", url: "/products?page=2&size=5&sort=-price&filter[category]=tools" });
  assert.equal(page.status, 200);
  assert.equal(page.json["total"], 4);
  const bad = await call({ method: "POST", url: "/contacts", body: { code: "C-001", name: "X", email: "nope", kind: "company" } });
  assert.equal(bad.status, 422);
  assert.deepEqual(bad.json["errors"].map((e: Json) => `${e.path} ${e.code}`).sort(), ["/code x-ui-unique", "/email format", "/name minLength", "/taxId required"]);
  const made = await call({ method: "POST", url: "/contacts", body: { code: "C-900", name: "New Person", email: "n@example.com", kind: "person", id: 77, extra: 1 } });
  assert.equal(made.status, 201);
  assert.equal(made.json["extra"], undefined, "only the schema's fields are kept");
  assert.notEqual(made.json["id"], 77, "a read-only id is the server's");
  const stale = await call({ method: "PUT", url: `/contacts/${made.json["id"]}`, body: { ...made.json, name: "Renamed", version: 0 } });
  assert.equal(stale.status, 409);
  const ok = await call({ method: "PUT", url: `/contacts/${made.json["id"]}`, body: { ...made.json, name: "Renamed" } });
  assert.equal(ok.json["version"], 2);
  assert.equal((await call({ method: "GET", url: "/nothing" })).status, 404);
  const early = await call({ method: "POST", url: "/contacts/validate", body: { fields: ["/code"], data: { code: "C-002", name: "X" }, id: 1 } });
  assert.deepEqual(early.json["errors"], [{ path: "/code", code: "x-ui-unique" }], "only the fields asked; another record's code");
  const own = await call({ method: "POST", url: "/contacts/validate", body: { fields: ["/code"], data: { code: "C-002" }, id: 2 } });
  assert.deepEqual(own.json["errors"], [], "the record's own code");
});

test("reference apps backend: computed totals written again by the same functions; roles keep what they may not change; bulk actions", async () => {
  const call = app();
  const order = (await call({ method: "GET", url: "/orders/1" })).json;
  const lines = [{ productId: 1, qty: 3, price: 10, discount: 10, total: 999 }, { productId: 2, qty: 1, price: 5 }];
  const saved = await call({ method: "PUT", url: "/orders/1", body: { ...order, lines, total: 1 } });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.deepEqual(saved.json["lines"].map((l: Json) => l.total), [27, 5]);
  assert.equal(saved.json["total"], 32, "the client's totals are not taken");
  assert.equal((await call({ method: "POST", url: "/orders", body: { number: "SO-2001", date: "2026-12-01", customerId: 1, lines: [] } })).status, 422, "minItems");

  const ann = (await call({ method: "GET", url: "/employees/1" })).json;
  const asStaff = await call({ method: "PUT", url: "/employees/1", roles: ["staff"], body: { ...ann, salary: 1, grade: "C", title: "Chief" } });
  assert.equal(asStaff.json["salary"], ann["salary"], "hidden for staff: kept");
  assert.equal(asStaff.json["grade"], ann["grade"], "read-only for staff: kept");
  assert.equal(asStaff.json["title"], "Chief");
  const asAdmin = await call({ method: "PUT", url: "/employees/1", body: { ...asStaff.json, salary: 1 } });
  assert.equal(asAdmin.json["salary"], 1);

  const done = await call({ method: "POST", url: "/products/actions/archive", body: { all: true, filter: { category: "garden" }, except: [5] } });
  assert.deepEqual(done.json, { done: 3, failed: [] });
  const garden = await call({ method: "GET", url: "/products?filter[category]=garden&sort=id" });
  assert.deepEqual(garden.json["items"].map((p: Json) => p.status), ["active", "archived", "archived", "archived"]);
});

test("reference apps: screens come from schema alone (U1): no code names a screen", () => {
  const js = readFileSync(join(import.meta.dirname, "../../examples/apps/app.js"), "utf8");
  for (const s of schemas) {
    const r = String((s as Json)["resource"]);
    assert.ok(![`"${r}"`, `'${r}'`, `\`${r}`, `#/${r}`].some((x) => js.includes(x)), `app.js names the resource ${r}`);
  }
});

test("reference app R7: a log made by rule read by offset with its exact total, filtered, sorted by date; an export as a job (progress, file, cancel)", async () => {
  const b = new UiAppBackend(schemas, seed(), functions, { transactions: 20_000 });
  const get = async (url: string): Promise<Json> => (await b.handle({ method: "GET", url })).body as Json;
  const tail = await get("/transactions?offset=19990&limit=50");
  assert.equal(tail["total"], 20_000);
  assert.deepEqual(tail["items"].map((r: Json) => r["id"]).slice(0, 2), [19_991, 19_992]);
  assert.equal((await get("/transactions?offset=0&limit=1&sort=-date"))["items"][0]["id"], 20_000);
  assert.equal((await b.handle({ method: "GET", url: "/transactions?sort=amount" })).status, 400, "no order the log cannot give");
  const refunds = await get("/transactions?offset=0&limit=500&filter[type]=refund");
  assert.ok(refunds["total"] > 1000 && refunds["total"] < 20_000);
  assert.ok(refunds["items"].every((r: Json) => r["type"] === "refund" && r["amount"] < 0));
  assert.equal((await get("/transactions/7"))["ref"], "TX-0000007");
  const t = schemas.find((s) => (s as Json)["resource"] === "transactions")!;
  for (const r of refunds["items"].slice(0, 20)) assert.deepEqual(validate(t, r), [], "rows meet their schema");
  assert.equal((await b.handle({ method: "PUT", url: "/transactions/7", body: {} })).status, 405);

  const start = await b.handle({ method: "POST", url: "/transactions/export", body: { format: "csv", columns: ["ref", "type", "amount"], selection: { all: true, filter: { type: "refund" }, except: [2] } } });
  assert.equal(start.status, 202);
  const jobId = (start.body as Json)["jobId"] as string;
  let job: Json = {};
  for (let i = 0; i < 200 && job["status"] !== "done"; i++) {
    job = await get(`/ui-jobs/${jobId}`);
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(job["status"], "done");
  assert.equal(job["result"]["url"], `/ui-jobs/${jobId}/file`);
  const file = (await b.handle({ method: "GET", url: `/ui-jobs/${jobId}/file` })).file!;
  const lines = new TextDecoder("utf-8", { ignoreBOM: true }).decode(file.bytes).trimEnd().split(/\r?\n/);
  assert.equal(lines[0], "﻿Reference,Type,Amount");
  assert.equal(lines.length - 1, refunds["total"] - (refunds["items"].some((r: Json) => r["id"] === 2) ? 1 : 0));

  const xlsx = await b.handle({ method: "POST", url: "/transactions/export", body: { format: "xlsx", columns: ["ref"], selection: { ids: [1, 2, 3] } } });
  const xid = (xlsx.body as Json)["jobId"] as string;
  for (let i = 0; i < 200 && (await get(`/ui-jobs/${xid}`))["status"] !== "done"; i++) await new Promise((r) => setTimeout(r, 10));
  const bytes = (await b.handle({ method: "GET", url: `/ui-jobs/${xid}/file` })).file!.bytes;
  assert.deepEqual([...bytes.slice(0, 2)], [0x50, 0x4b], "a zip (XLSX)");

  const big = new UiAppBackend(schemas, seed(), functions, { transactions: 200_000 });
  const long = await big.handle({ method: "POST", url: "/transactions/export", body: { format: "csv", columns: ["ref"], selection: { all: true, except: [] } } });
  const lid = (long.body as Json)["jobId"] as string;
  assert.equal((await big.handle({ method: "DELETE", url: `/ui-jobs/${lid}` })).status, 204);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(((await big.handle({ method: "GET", url: `/ui-jobs/${lid}` })).body as Json)["status"], "cancelled", "and it stays so");
  assert.equal((await b.handle({ method: "GET", url: "/ui-jobs/nope" })).status, 404);
});

test("reference app R9: sales in a half-open period, totals over it, days counted in a time zone", async () => {
  const now = Date.UTC(2026, 11, 5, 12);
  const b = new UiAppBackend(schemas, seed(now), functions);
  const call = async (url: string): Promise<Json> => (await b.handle({ method: "GET", url })).body as Json;
  const all = seed(now)["sales"]!;
  const from = "2026-11-28T00:00:00.000Z";
  const to = "2026-12-05T00:00:00.000Z";
  const inside = all.filter((s) => (s["at"] as string) >= from && (s["at"] as string) < to);
  const period = `filter[at][gte]=${from}&filter[at][lt]=${to}`;
  const totals = await call(`/sales?limit=0&${period}&aggregate=amount:sum,id:count,amount:avg`);
  assert.equal(totals["aggregates"]["id"]["count"], inside.length);
  assert.equal(inside.length, 56, "7 days, 8 sales a day");
  const sum = inside.reduce((n, s) => n + (s["amount"] as number), 0);
  assert.ok(Math.abs(totals["aggregates"]["amount"]["sum"] - sum) < 1e-6);
  // Days in UTC and in UTC+7: a sale at 20:00 UTC counts on the next day in Ho Chi Minh City.
  const days = async (tz: string): Promise<string[]> =>
    ((await call(`/sales?limit=0&${period}&group=at:day&aggregate=id:count&tz=${tz}`))["groups"] as Json[]).map((g) => `${g["key"][0]}=${g["aggregates"]["id"]["count"]}`);
  const utc = await days("UTC");
  const hcm = await days("Asia/Ho_Chi_Minh");
  assert.equal(utc.length, 7);
  assert.ok(utc.every((d) => d.endsWith("=8")), utc.join(" "));
  assert.notEqual(hcm.join(" "), utc.join(" "), "the days move with the zone");
});
