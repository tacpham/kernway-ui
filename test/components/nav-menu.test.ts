import assert from "node:assert/strict";
import { test } from "node:test";
import { currentHref, visibleItems, type UiNavItem } from "../../src/components/shell/nav-items.ts";

const items: UiNavItem[] = [
  { label: "Dashboard", href: "/" },
  {
    label: "Sales",
    children: [
      { label: "Orders", href: "/orders" },
      { label: "Order lines", href: "/orders/lines" },
      { label: "Refunds", href: "/refunds", roles: ["manager"] },
    ],
  },
  { label: "Admin", roles: ["admin"], children: [{ label: "Users", href: "/users" }] },
  { label: "Reports", children: [{ label: "Margins", href: "/margins", roles: ["manager"] }] },
];

test("roles hide items, and groups left empty", () => {
  const clerk = visibleItems(items, ["clerk"]);
  assert.deepEqual(clerk.map((i) => i.label), ["Dashboard", "Sales"]);
  assert.deepEqual(clerk[1]?.children?.map((i) => i.label), ["Orders", "Order lines"]);
  assert.deepEqual(visibleItems(items, ["manager"]).map((i) => i.label), ["Dashboard", "Sales", "Reports"]);
  assert.equal(visibleItems(items, null).length, 4);
});

test("the current item is the exact or longest matching href", () => {
  assert.equal(currentHref(items, "/"), "/");
  assert.equal(currentHref(items, "/orders"), "/orders");
  assert.equal(currentHref(items, "/orders/42"), "/orders");
  assert.equal(currentHref(items, "/orders/lines/7"), "/orders/lines");
  assert.equal(currentHref(items, "/orders?status=paid"), "/orders");
  assert.equal(currentHref(items, "/ordersx"), null);
  assert.equal(currentHref(items, "/settings"), null);
});
