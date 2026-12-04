import assert from "node:assert/strict";
import { test } from "node:test";
import { navCommands, paletteMatches } from "../../src/components/command-palette/palette-model.ts";

test("palette: every word must match, label starts first, keywords last", () => {
  const items = [
    { label: "Customer report" },
    { label: "New order", keywords: ["invoice", "sale"] },
    { label: "Orders" },
    { label: "Reorder stock" },
    { label: "Settings", hint: "Admin › Users" },
  ];
  const labels = (q: string): string[] => paletteMatches(items, q).map((i) => i.label);
  assert.deepEqual(labels("order"), ["Orders", "New order", "Reorder stock"]);
  assert.deepEqual(labels("new ord"), ["New order"]);
  assert.deepEqual(labels("invoice"), ["New order"]);
  assert.deepEqual(labels("users"), ["Settings"]);
  assert.deepEqual(labels("RÉPORT"), ["Customer report"]);
  assert.deepEqual(labels(""), items.map((i) => i.label));
  assert.deepEqual(labels("zzz"), []);
  assert.equal(paletteMatches(items, "", 2).length, 2);
});

test("palette: a navigation tree flattens to its links, groups as the path", () => {
  const nav = [{ label: "Home", href: "/" }, { label: "Sales", children: [{ label: "Orders", href: "/orders" }, { label: "Reports", children: [{ label: "By month", href: "/reports/month" }] }] }];
  assert.deepEqual(navCommands(nav, "Screens"), [
    { label: "Home", href: "/", group: "Screens" },
    { label: "Orders", href: "/orders", group: "Screens", hint: "Sales" },
    { label: "By month", href: "/reports/month", group: "Screens", hint: "Sales › Reports" },
  ]);
});
