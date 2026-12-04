import { test } from "node:test";
import assert from "node:assert/strict";
import { followJob } from "../../src/data/jobs.ts";
import { UiRestAdapter } from "../../src/data/rest-adapter.ts";
import type { UiAdapter, UiJob } from "../../src/data/types.ts";

const base: UiAdapter = {
  list: () => Promise.reject(new Error("no")),
  get: () => Promise.reject(new Error("no")),
  create: () => Promise.reject(new Error("no")),
  update: () => Promise.reject(new Error("no")),
  remove: () => Promise.reject(new Error("no")),
};

test("followJob: reads until the end, waits longer each time, reports progress", async () => {
  const states: UiJob[] = [{ status: "queued" }, { status: "running", progress: 0.4 }, { status: "done", progress: 1, result: { url: "https://x.test/f" } }];
  const waits: number[] = [];
  const seen: (number | undefined)[] = [];
  const adapter: UiAdapter = { ...base, job: async () => states.shift()! };
  const job = await followJob(adapter, "j1", { wait: async (ms) => void waits.push(ms), onProgress: (j) => seen.push(j.progress) });
  assert.equal(job.status, "done");
  assert.deepEqual(waits, [500, 750]);
  assert.deepEqual(seen, [undefined, 0.4]);
});

test("followJob: aborting cancels the job on the server", async () => {
  const cancelled: string[] = [];
  const controller = new AbortController();
  const adapter: UiAdapter = { ...base, job: async () => ({ status: "running" }), cancelJob: async (id) => void cancelled.push(id) };
  const run = followJob(adapter, "j2", { signal: controller.signal });
  controller.abort(new Error("stop"));
  await assert.rejects(run, /stop/);
  assert.deepEqual(cancelled, ["j2"]);
  await assert.rejects(followJob(base, "j3"), /no jobs/);
});

test("rest adapter: export, job (a result path is under the API), import, cancel", async () => {
  const calls: string[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url}${init.body ? ` ${String(init.body)}` : ""}`);
    if (init.method === "POST") return new Response(JSON.stringify({ jobId: "j 1" }), { status: 202 });
    if (init.method === "DELETE") return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ status: "done", result: { url: "/ui-jobs/j1/file" } }), { status: 200 });
  }) as typeof fetch;
  const api = new UiRestAdapter({ baseUrl: "https://x.test/api/", fetch: fake });
  const { jobId } = await api.startExport("orders", { format: "csv", columns: ["code"], selection: { ids: [1] } });
  assert.equal((await api.job(jobId)).result?.url, "https://x.test/api/ui-jobs/j1/file");
  await api.startImport("orders", { rows: [{ code: "C1" }], duplicates: "skip", key: "code" });
  await api.cancelJob(jobId);
  assert.deepEqual(calls, [
    'POST https://x.test/api/orders/export {"format":"csv","columns":["code"],"selection":{"ids":[1]}}',
    "GET https://x.test/api/ui-jobs/j%201",
    'POST https://x.test/api/orders/import {"rows":[{"code":"C1"}],"duplicates":"skip","key":"code"}',
    "DELETE https://x.test/api/ui-jobs/j%201",
  ]);
});
