import { test } from "node:test";
import assert from "node:assert/strict";
import { UiProblem } from "../../src/core/problem.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { listParams, UiRestAdapter } from "../../src/data/rest-adapter.ts";

const people = [
  { id: 1, name: "Ana", city: "Zürich", total: 50 },
  { id: 2, name: "Björn", city: "Århus", total: 150 },
  { id: 3, name: "Carl", city: "Zürich", total: 150 },
  { id: 4, name: "Dana", city: "Ålesund", total: 300 },
];

test("memory adapter: filter, q, stable sort, pages, fields", async () => {
  const db = new UiMemoryAdapter({ people });
  const ids = async (q: object) => (await db.list("people", q)).items.map((r) => r["id"]);
  assert.deepEqual(await ids({ filter: { city: "Zürich" } }), [1, 3]);
  assert.deepEqual(await ids({ filter: { total: { gte: 150 } } }), [2, 3, 4]);
  assert.deepEqual(await ids({ filter: { total: { gt: 50, lt: 300 } } }), [2, 3]);
  assert.deepEqual(await ids({ filter: { id: { in: "4,1" } } }), [1, 4]);
  assert.deepEqual(await ids({ filter: { city: { ne: "Zürich" } } }), [2, 4]);
  assert.deepEqual(await ids({ filter: { name: { contains: "ÖR" } } }), [2], "case-insensitive");
  assert.deepEqual(await ids({ q: "århus" }), [2]);
  assert.deepEqual(await ids({ sort: "-total" }), [4, 2, 3, 1], "ties keep id order");
  assert.deepEqual(await ids({ sort: "city,-id" }), [4, 2, 3, 1], "Å sorts with A, by locale");
  const page = await db.list("people", { page: 2, size: 3 });
  assert.deepEqual([page.items.length, page.total, page.page, page.size], [1, 4, 2, 3]);
  assert.deepEqual((await db.list("people", { offset: 1, limit: 2, fields: ["id", "name"] })).items, [{ id: 2, name: "Björn" }, { id: 3, name: "Carl" }]);
  await assert.rejects(db.list("people", { filter: { a: { like: 1 } } }), (e: UiProblem) => e.status === 400);
});

test("memory adapter: versions, 409, 404, copies", async () => {
  const log: string[] = [];
  const db = new UiMemoryAdapter({ people }, { onRequest: (c) => log.push(`${c.method} ${c.resource}${c.id ? `/${c.id}` : ""}`) });
  const a = await db.get("people", 1);
  a["name"] = "changed";
  assert.equal((await db.get("people", 1))["name"], "Ana", "reads are copies");
  const saved = await db.update("people", 1, { name: "An 2" }, 1);
  assert.equal(saved["version"], 2);
  await assert.rejects(db.update("people", 1, { name: "x" }, 1), (e: UiProblem) => e.status === 409);
  await assert.rejects(db.get("people", 99), (e: UiProblem) => e.status === 404);
  const made = await db.create("people", { name: "Em" });
  assert.equal(made["version"], 1);
  assert.ok(made["id"] !== undefined);
  await assert.rejects(db.remove("people", made["id"] as number, 5), (e: UiProblem) => e.status === 409);
  await db.remove("people", made["id"] as number, 1);
  assert.equal((await db.list("people")).total, 4);
  assert.deepEqual(log.slice(0, 3), ["GET people/1", "GET people/1", "PUT people/1"]);
});

test("memory adapter: latency can be aborted", async () => {
  const db = new UiMemoryAdapter({ people }, { latency: 50 });
  const c = new AbortController();
  const p = db.list("people", {}, { signal: c.signal });
  c.abort(new Error("gone"));
  await assert.rejects(p, /gone/);
  await assert.rejects(db.list("people", {}, { signal: c.signal }), /gone/);
});

test("rest adapter: contract query string, problem+json, 401", async () => {
  assert.equal(
    decodeURIComponent(listParams({ page: 1, size: 20, sort: "name,-createdAt", q: "an", filter: { status: "active", total: { gte: 100 }, id: { in: [5, 9] } }, fields: ["id", "label"] }).toString()),
    "page=1&size=20&sort=name,-createdAt&q=an&fields=id,label&filter[status]=active&filter[total][gte]=100&filter[id][in]=5,9",
  );
  const calls: { url: string; init: RequestInit }[] = [];
  let reply: Response = new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 });
  const fake = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return reply;
  }) as unknown as typeof fetch;
  let unauthorized = 0;
  const api = new UiRestAdapter({ baseUrl: "https://x.test/api/", fetch: fake, headers: () => ({ authorization: "Bearer t" }), onUnauthorized: () => unauthorized++ });
  await api.list("orders", { page: 2 });
  assert.equal(calls[0]?.url, "https://x.test/api/orders?page=2");
  assert.equal((calls[0]?.init.headers as Record<string, string>)["authorization"], "Bearer t");

  reply = new Response(JSON.stringify({ status: 422, title: "Validation failed", errors: [{ path: "/email", code: "format" }] }), { status: 422 });
  await assert.rejects(api.create("orders", { email: "x" }), (e: UiProblem) => e.status === 422 && e.errors[0]?.path === "/email" && e.message === "Validation failed");
  assert.equal(calls[1]?.init.method, "POST");
  assert.equal(calls[1]?.init.body, '{"email":"x"}');

  reply = new Response("", { status: 401, statusText: "Unauthorized" });
  await assert.rejects(api.get("orders", "a/b"), (e: UiProblem) => e.status === 401 && e.errors.length === 0);
  assert.equal(unauthorized, 1);
  assert.equal(calls[2]?.url, "https://x.test/api/orders/a%2Fb");

  reply = new Response(JSON.stringify({ id: 1, version: 3 }), { status: 200 });
  await api.update("orders", 1, { a: 1 }, 2);
  assert.equal(calls[3]?.init.body, '{"a":1,"version":2}');
  reply = new Response(null, { status: 204 });
  await api.remove("orders", 1, 3);
  assert.equal(calls[4]?.url, "https://x.test/api/orders/1?version=3");
  reply = new Response("not json", { status: 500, statusText: "Oops" });
  await assert.rejects(api.list("orders"), (e: UiProblem) => e.status === 500 && e.message === "Oops");
});

test("client: one request for the same read, cache, cancel when nobody waits", async () => {
  const log: string[] = [];
  const db = new UiMemoryAdapter({ people }, { latency: 20, onRequest: (c) => log.push(JSON.stringify(c.query?.filter ?? {})) });
  const client = new UiDataClient(db);
  const [a, b] = await Promise.all([client.options("people", { labelField: "name" }), client.options("people", { labelField: "name" })]);
  assert.deepEqual(a, b);
  assert.deepEqual(a.map((o) => o.label), ["Ana", "Björn", "Carl", "Dana"]);
  await client.options("people", { labelField: "name" });
  assert.equal(log.length, 1, "deduped, then cached");

  const c1 = new AbortController();
  const p1 = client.options("people", { filter: { city: "Zürich" }, signal: c1.signal });
  c1.abort(new Error("parent changed"));
  await assert.rejects(p1, /parent changed/);
  const again = await client.options("people", { filter: { city: "Zürich" }, labelField: "name" });
  assert.equal(again.length, 2, "an aborted read is not cached");
});

test("client: labels in one batch; writes drop cached reads and bump the revision", async () => {
  const log: string[] = [];
  const db = new UiMemoryAdapter({ people }, { onRequest: (c) => log.push(`${c.method} ${JSON.stringify(c.query?.filter ?? {})}`) });
  const client = new UiDataClient(db);
  const labels = await Promise.all([client.label("people", 2, "name"), client.label("people", 4, "name"), client.label("people", 9, "name")]);
  assert.deepEqual(labels, ["Björn", "Dana", "9"]);
  assert.deepEqual(log, ['GET {"id":{"in":["2","4","9"]}}']);
  assert.equal(await client.label("people", 2), "Björn", "cached");
  assert.equal(log.length, 1);

  await client.list("people");
  const rev = client.revision("people");
  assert.equal(rev.value, 0);
  const saved = await client.save("people", { id: 2, version: 1, name: "Björn 2" });
  assert.equal(saved["version"], 2);
  assert.equal(rev.value, 1);
  await client.list("people");
  assert.equal(log.filter((l) => l.startsWith("GET")).length, 3, "the list was read again after the write");
  const made = await client.save("people", { name: "Giang" });
  await client.remove("people", made["id"] as number, 1);
  assert.equal(rev.value, 3);
  assert.equal((await client.get("people", 2))["name"], "Björn 2");
});

test("client: an optimistic patch shows at once, and comes back when the server says no", async () => {
  const log: string[] = [];
  const db = new UiMemoryAdapter({ people }, { latency: 10, onRequest: (c) => log.push(c.method) });
  const client = new UiDataClient(db);
  const page = await client.list("people");
  const rev = client.revision("people");
  const row = page.items.find((r) => r["id"] === 3)!;

  const ok = client.patch("people", row, { name: "Carl B" }, { optimistic: true });
  assert.equal(rev.value, 1, "the revision grows before the server answers");
  assert.equal((await client.list("people")).items.find((r) => r["id"] === 3)?.["name"], "Carl B", "read from the cache");
  assert.deepEqual(log, ["GET", "PUT"], "no new read for the optimistic change");
  assert.equal((await ok)["version"], 2);
  assert.equal(rev.value, 2);

  const fresh = (await client.list("people")).items.find((r) => r["id"] === 3)!;
  const stale = { ...fresh, version: 1 };
  const bad = client.patch("people", stale, { name: "Nope" }, { optimistic: true });
  assert.equal((await client.list("people")).items.find((r) => r["id"] === 3)?.["name"], "Nope");
  await assert.rejects(bad, (e: UiProblem) => e.status === 409);
  assert.equal((await client.list("people")).items.find((r) => r["id"] === 3)?.["name"], "Carl B", "the old row is back");
  assert.equal(rev.value, 4, "grown once for the change and once for taking it back");
});

test("client: bounded caches drop the least recently used reads and labels", async () => {
  let requests = 0;
  const db = new UiMemoryAdapter({ people }, { onRequest: () => requests++ });
  const client = new UiDataClient(db, { maxReads: 2, maxLabels: 2 });
  await client.list("people", { page: 1 });
  await client.list("people", { page: 2 });
  await client.list("people", { page: 1 }); // page 1 used last
  await client.list("people", { page: 3 }); // page 2 goes
  assert.equal(requests, 3);
  await client.list("people", { page: 1 });
  assert.equal(requests, 3, "page 1 was kept");
  await client.list("people", { page: 2 });
  assert.equal(requests, 4, "page 2 was dropped");

  requests = 0;
  await client.list("people", { size: 4 }); // labels of all four; only the last two stay
  assert.equal(await client.label("people", 4), "Dana");
  assert.equal(requests, 1, "a kept label needs no request");
  await client.label("people", 1);
  assert.equal(requests, 2, "a dropped one is asked for");
});

test("bulk actions: by ids or by filter less exceptions; delete built in, others by name; a throw fails one row; REST posts the selection", async () => {
  const memory = new UiMemoryAdapter(
    { people: people.map((p) => ({ ...p, version: 1 })) },
    {
      actions: {
        archive: (r) => {
          if (r["name"] === "Carl") throw new Error("locked");
          return { ...r, archived: true };
        },
      },
    },
  );
  const client = new UiDataClient(memory);
  const before = await client.list("people", { page: 1, size: 10 });
  const r = await client.action("people", "archive", { all: true, filter: { city: "Zürich" }, except: [] });
  assert.deepEqual(r, { done: 1, failed: [{ id: 3, error: "locked" }] });
  const ana = await memory.get("people", 1);
  assert.equal(ana["archived"], true);
  assert.equal(ana["version"], 2, "a changed row has a new version");
  const after = await client.list("people", { page: 1, size: 10 });
  assert.notEqual(after, before, "the resource is read again");
  assert.deepEqual(await client.action("people", "delete", { ids: [2, 4] }), { done: 2, failed: [] });
  assert.deepEqual((await memory.list("people", {})).items.map((p) => p["id"]), [1, 3]);
  await assert.rejects(client.action("people", "nope", { ids: [1] }), (e: unknown) => e instanceof UiProblem && e.status === 404);

  const calls: { url: string; init: RequestInit }[] = [];
  const api = new UiRestAdapter({ baseUrl: "/api", fetch: async (url, init) => (calls.push({ url: String(url), init: init ?? {} }), new Response('{"done":3}', { status: 200 })) });
  assert.deepEqual(await api.action("people", "archive", { ids: [1, 2, 3] }), { done: 3 });
  assert.equal(calls[0]?.url, "/api/people/actions/archive");
  assert.equal(calls[0]?.init.method, "POST");
  assert.equal(calls[0]?.init.body, '{"ids":[1,2,3]}');
});
