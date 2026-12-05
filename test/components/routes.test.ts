import { test } from "node:test";
import assert from "node:assert/strict";
import { detailUrl, matchRoute, newUrl, pageRoutes } from "../../src/components/page/routes.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const staff = { type: "object", "x-ui-table": { detailRoute: "#/staff/{id}" }, "x-ui-page": { create: [{ name: "manager", preset: { role: "manager" } }] } } as unknown as UiSchema;

test("routes: made from detailRoute, or declared", () => {
  assert.deepEqual(pageRoutes(staff), { list: "#/staff", detail: "#/staff/{id}", new: "#/staff/new" });
  assert.deepEqual(pageRoutes({ type: "object", "x-ui-page": { routes: { list: "/people", detail: "/people/{id}/edit", new: "/people/add" } } } as unknown as UiSchema), { list: "/people", detail: "/people/{id}/edit", new: "/people/add" });
  assert.equal(pageRoutes({ type: "object" }), null);
});

test("routes: an address read as list, record or new (copy, a named or written preset)", () => {
  assert.deepEqual(matchRoute(staff, "http://app/#/staff"), { view: "list" });
  assert.deepEqual(matchRoute(staff, "#/staff/42"), { view: "detail", id: "42" });
  assert.deepEqual(matchRoute(staff, "#/staff/a%20b"), { view: "detail", id: "a b" });
  assert.deepEqual(matchRoute(staff, "#/staff/new"), { view: "new" });
  assert.deepEqual(matchRoute(staff, "#/staff/new?copy=7"), { view: "new", copy: "7" });
  assert.deepEqual(matchRoute(staff, "#/staff/new?preset=manager"), { view: "new", preset: { role: "manager" } });
  assert.deepEqual(matchRoute(staff, `#/staff/new?preset=${encodeURIComponent('{"role":"cook"}')}`), { view: "new", preset: { role: "cook" } });
  assert.equal(matchRoute(staff, "#/other"), null);
  const paths = { type: "object", "x-ui-table": { detailRoute: "/staff/{id}" } } as unknown as UiSchema;
  assert.deepEqual(matchRoute(paths, "http://app/staff/3?tab=2"), { view: "detail", id: "3" });
});

test("routes: addresses written back", () => {
  const r = pageRoutes(staff)!;
  assert.equal(detailUrl(r, "a/b"), "#/staff/a%2Fb");
  assert.equal(newUrl(r), "#/staff/new");
  assert.equal(newUrl(r, { copy: 7 }), "#/staff/new?copy=7");
  assert.equal(matchRoute(staff, newUrl(r, { preset: { role: "x" } }))?.view, "new");
});
