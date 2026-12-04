import assert from "node:assert/strict";
import { test } from "node:test";
import { BIG, BIG_ROWS, ITEMS, UiMock } from "../../examples/mock-server/mock.ts";

type Json = Record<string, any>;
const call = (m: UiMock, method: string, url: string, body?: unknown): { status: number; json: Json } => {
  const r = m.handle({ method, url, body });
  return { status: r.status, json: (r.body ?? {}) as Json };
};

test("mock: the contract suite, in order (api/contract.http)", () => {
  const m = new UiMock(42);
  const R = `/${ITEMS}`;
  assert.equal(call(m, "GET", "/ui-capabilities").status, 200);
  const pages = call(m, "GET", `${R}?page=1&size=20`);
  assert.equal(pages.json.page, 1);
  assert.ok(pages.json.items.length >= 10 && pages.json.items.some((r: Json) => r.status === "active"));
  assert.equal(call(m, "GET", `${R}?offset=0&limit=100`).json.total, 12);
  const first = call(m, "GET", `${R}?limit=2&sort=code`);
  assert.deepEqual(first.json.items.map((r: Json) => r.code), ["C-001", "C-002"]);
  const next = call(m, "GET", `${R}?limit=2&sort=code&cursor=${first.json.nextCursor}`);
  assert.deepEqual(next.json.items.map((r: Json) => r.code), ["C-003", "C-004"]);
  assert.equal(call(m, "GET", `${R}?page=1&size=5&sort=-createdAt,code`).json.items[0].code, "C-012");
  const notAllowed = m.handle({ method: "GET", url: `${R}?sort=name` });
  assert.equal(notAllowed.status, 400);
  assert.equal(notAllowed.type, "application/problem+json");
  assert.equal(call(m, "GET", `${R}?filter[status]=active&filter[qty][gte]=0&q=a`).status, 200);
  const agg = call(m, "GET", `${R}?page=1&size=1&aggregate=qty:sum`).json;
  assert.equal(agg.items.length, 1);
  assert.ok(agg.aggregates.qty.sum >= 0);

  const created = call(m, "POST", R, { code: "C-NEW", name: "Contract item", qty: 3, status: "active" });
  assert.equal(created.status, 201);
  const { id, version, code } = created.json;
  assert.equal(version, 1);
  const invalid = call(m, "POST", R, { code: "C-BAD", qty: -1, status: "active" });
  assert.equal(invalid.status, 422);
  assert.deepEqual(invalid.json.errors.map((e: Json) => [e.path, e.code]).sort(), [["/name", "required"], ["/qty", "minimum"]]);
  assert.equal(call(m, "POST", R, { code, name: "Duplicate", qty: 1, status: "active" }).json.errors[0].code, "x-ui-unique");
  assert.equal(call(m, "GET", `${R}/${id}`).json.version, version);
  assert.equal(call(m, "GET", `${R}?filter[id][in]=${id}&fields=id,label`).json.items.length, 1);
  assert.deepEqual(call(m, "GET", `${R}?filter[id][in]=${id}&fields=id,label`).json.items[0], { id, label: "C-NEW — Contract item" });
  assert.equal(call(m, "POST", `${R}/validate`, { fields: ["/code"], data: { code } }).json.errors[0].code, "x-ui-unique");
  assert.deepEqual(call(m, "POST", `${R}/validate`, { fields: ["/code"], data: { code }, id }).json.errors, []);
  const updated = call(m, "PUT", `${R}/${id}`, { code, name: "Contract item (edited)", qty: 4, status: "active", version });
  assert.equal(updated.status, 200);
  assert.ok(updated.json.version > version);
  assert.equal(call(m, "PUT", `${R}/${id}`, { code, name: "Lost update", qty: 5, status: "active", version }).status, 409);
  assert.equal(call(m, "POST", `${R}/actions/archive`, { all: true, filter: { code }, except: [] }).json.done, 1);
  const after = call(m, "GET", `${R}/${id}`).json;
  assert.equal(after.status, "archived");
  const job = call(m, "POST", `${R}/export`, { format: "csv", columns: ["code", "name", "qty"], sort: "code", selection: { all: true, filter: {} }, locale: "de-DE" });
  assert.equal(job.status, 202);
  const state = call(m, "GET", `/ui-jobs/${job.json.jobId}`).json;
  assert.equal(state.status, "done");
  const file = m.handle({ method: "GET", url: state.result.url });
  assert.ok(String(file.body).startsWith("﻿code,name,qty\r\n"));
  const imported = call(m, "POST", `${R}/import`, {
    rows: [{ code, name: "Imported twice", qty: 1, status: "active" }, { code: "I-1", name: "Imported", qty: 2, status: "active" }, { code: "I-2", name: "Bad", qty: -1, status: "active" }],
    duplicates: "skip",
    key: "code",
  });
  assert.equal(imported.status, 202);
  const report = call(m, "GET", `/ui-jobs/${imported.json.jobId}`).json.result.report;
  assert.deepEqual([report.done, report.skipped, report.failed.map((f: Json) => `${f.row} ${f.path} ${f.code}`)], [1, 1, ["3 /qty minimum"]]);
  assert.equal(call(m, "DELETE", `${R}/${id}?version=${version}`).status, 409);
  assert.equal(call(m, "DELETE", `${R}/${id}?version=${after.version}`).status, 204);
  assert.equal(call(m, "GET", `${R}/${id}`).status, 404);
});

test("mock: the big resource, a block deep down, in both orders", () => {
  const m = new UiMock();
  const far = call(m, "GET", `/${BIG}?offset=900000&limit=100&sort=-createdAt`).json;
  assert.equal(far.items.length, 100);
  assert.equal(far.total, BIG_ROWS);
  assert.equal(far.items[0].id, BIG_ROWS - 900000);
  assert.ok(far.items[0].createdAt > far.items[1].createdAt);
  assert.equal(call(m, "GET", `/${BIG}?offset=0&limit=1&sort=code`).json.items[0].code, "B-0000001");
  assert.equal(call(m, "GET", `/${BIG}?filter[status]=active`).status, 400);
  assert.equal(call(m, "POST", `/${BIG}`, {}).status, 405);
});

test("mock: /__stats counts requests per route, not its own calls; DELETE starts again", () => {
  const m = new UiMock();
  call(m, "GET", `/${ITEMS}?page=1`);
  call(m, "GET", `/${ITEMS}?page=2`);
  call(m, "GET", `/${ITEMS}/3`);
  call(m, "GET", "/__stats");
  const stats = call(m, "GET", "/__stats").json;
  assert.equal(stats.requests, 3);
  assert.deepEqual(stats.routes, { [`GET /${ITEMS}`]: 2, [`GET /${ITEMS}/:id`]: 1 });
  assert.equal(stats.log[1].url, `/${ITEMS}?page=2`);
  assert.equal(call(m, "DELETE", "/__stats").status, 204);
  assert.equal(call(m, "GET", "/__stats").json.requests, 0);
});

test("mock: bad parameters and unknown things are problem details", () => {
  const m = new UiMock();
  assert.equal(call(m, "GET", `/${ITEMS}?page=0`).status, 400);
  assert.equal(call(m, "GET", `/${ITEMS}?filter[name]=x`).status, 400);
  assert.equal(call(m, "GET", "/nothing").status, 404);
  assert.equal(call(m, "POST", `/${ITEMS}/actions/explode`, { ids: [1] }).status, 404);
  assert.equal(call(m, "GET", `/ui-schemas/${ITEMS}`).json.version, 1);
  assert.equal(call(m, "GET", "/ui-schemas/other").status, 404);
});

test("mock: import overwrites or refuses duplicates, and reports failed rows as CSV", () => {
  const m = new UiMock(42);
  const R = `/${ITEMS}`;
  const run = (body: unknown): Json => call(m, "GET", `/ui-jobs/${call(m, "POST", `${R}/import`, body).json.jobId}`).json;
  const over = run({ rows: [{ code: "C-001", name: "Renamed" }], duplicates: "overwrite" });
  assert.equal(over.result.report.done, 1);
  const c1 = call(m, "GET", `${R}?filter[code]=C-001`).json.items[0];
  assert.deepEqual([c1.name, c1.version > 1], ["Renamed", true]);
  const refused = run({ rows: [{ code: "C-001", name: "Again" }], duplicates: "error" });
  assert.deepEqual(refused.result.report.failed, [{ row: 1, path: "/code", code: "x-ui-unique" }]);
  assert.match(String(m.handle({ method: "GET", url: refused.result.url }).body), /^\ufeffrow,path,code\r\n1,\/code,x-ui-unique\r\n$/);
  assert.equal(call(m, "POST", `${R}/import`, { rows: {}, duplicates: "skip" }).status, 400);
  assert.equal(call(m, "POST", `${R}/import`, { rows: [], duplicates: "maybe" }).status, 400);
});
