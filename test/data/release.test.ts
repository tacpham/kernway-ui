import { test } from "node:test";
import assert from "node:assert/strict";
import { pageRelease, releaseWatcher, type UiReleaseDetail } from "../../src/data/release.ts";
import { UiRestAdapter } from "../../src/data/rest-adapter.ts";

const reply = (release?: string, header = "X-Release"): Response => new Response(JSON.stringify({ items: [], total: 0 }), { status: 200, headers: release ? { [header]: release } : {} });
const listen = (target: EventTarget): UiReleaseDetail[] => {
  const seen: UiReleaseDetail[] = [];
  target.addEventListener("ui-release", (e) => seen.push((e as CustomEvent<UiReleaseDetail>).detail));
  return seen;
};

test("release: told once per new release, never for the page's own, nothing without a page release", () => {
  const target = new EventTarget();
  const seen = listen(target);
  const watch = releaseWatcher({ current: "r1", target })!;
  for (const r of ["r1", undefined, "r2", "r2", "r3", "r1", "r1"]) watch(reply(r));
  assert.deepEqual(seen, [{ current: "r1", next: "r2" }, { current: "r1", next: "r3" }]);
  assert.equal(releaseWatcher({ current: null, target }), null);
  assert.equal(releaseWatcher({ target }), null, "no document, no meta: off");
  assert.equal(pageRelease(undefined), null);
});

test("release: another header name", () => {
  const target = new EventTarget();
  const seen = listen(target);
  releaseWatcher({ current: "a", header: "X-App-Build", target })!(reply("b", "X-App-Build"));
  assert.deepEqual(seen, [{ current: "a", next: "b" }]);
});

test("release: ui-adapter-rest watches its responses, and not with release false", async () => {
  const target = new EventTarget();
  const seen = listen(target);
  let next = "r1";
  const fetch = async (): Promise<Response> => reply(next);
  const rest = new UiRestAdapter({ baseUrl: "http://api.test", fetch, release: { current: "r1", target } });
  await rest.list("orders");
  next = "r2";
  await rest.list("orders");
  await rest.list("orders");
  assert.deepEqual(seen, [{ current: "r1", next: "r2" }]);
  const off = new UiRestAdapter({ baseUrl: "http://api.test", fetch, release: false });
  await off.list("orders");
  assert.equal(seen.length, 1);
});
