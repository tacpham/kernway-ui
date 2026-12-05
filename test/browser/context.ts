// <ui-context>: one data client, registry and set of roles for every screen below it. A
// ui-resource-screen given nothing lists and opens records through it; the record's form computes
// with the registry's functions (x-ui-compute) and hides or locks fields by role (x-ui-roles), and a
// change of roles applies at once.
import "../../src/components/context/ui-context.ts";
import "../../src/components/page/ui-resource-screen.ts";
import type { UiContext } from "../../src/components/context/ui-context.ts";
import type { UiResourceScreen } from "../../src/components/page/ui-resource-screen.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 120; i++) {
    if (ok()) return;
    await tick(25);
  }
  throw new Error(`timed out: ${what}`);
};
const check = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

export const contextTests: [string, () => Promise<void>][] = [
  [
    "ui-context: data, registry (x-ui-compute) and roles (x-ui-roles) reach a resource screen's record",
    async () => {
      const start = location.href;
      const ctx = document.createElement("ui-context") as UiContext;
      ctx.data = new UiDataClient(new UiMemoryAdapter({ jobs: [{ id: 1, title: "Paint", hours: 3, rate: 20, salary: 900, version: 1 }] }));
      ctx.registry = { computes: { cost: (h, r) => (Number(h) || 0) * (Number(r) || 0) } };
      ctx.roles = ["staff"];
      const screen = document.createElement("ui-resource-screen") as UiResourceScreen;
      screen.schema = {
        type: "object",
        resource: "jobs",
        properties: {
          id: { type: "integer", readOnly: true },
          title: { type: "string", title: "Title" },
          hours: { type: "number", title: "Hours" },
          rate: { type: "number", title: "Rate", "x-ui-roles": { readonly: ["staff"] } },
          cost: { type: "number", title: "Cost", "x-ui-compute": { fn: "cost", deps: ["/hours", "/rate"] } },
          salary: { type: "number", title: "Salary", "x-ui-roles": { hidden: ["staff"] } },
        },
        "x-ui-table": { rowKey: "id", detailRoute: "#/t-ctx/{id}", columns: [{ field: "title" }] },
      } as unknown as UiSchema;
      history.replaceState(null, "", "#/t-ctx/1");
      ctx.append(screen);
      document.getElementById("stage")!.append(ctx);
      const input = (label: string): HTMLInputElement | undefined =>
        [...screen.querySelectorAll<HTMLInputElement>("ui-record input")].find((i) => i.labels?.[0]?.textContent?.startsWith(label) && !i.closest("[hidden]"));
      try {
        check(getComputedStyle(ctx).display === "contents", "ui-context takes no box");
        await until(() => input("Hours")?.value === "3", "the record read through the context's client");
        check(input("Cost")?.value === "60", `computed with the context's registry: ${input("Cost")?.value}`);
        check(input("Cost")!.readOnly, "a computed field is read-only");
        check(input("Rate")!.readOnly, "read-only for staff");
        check(!input("Salary"), "hidden for staff");
        const hours = input("Hours")!;
        hours.value = "5";
        hours.dispatchEvent(new Event("input", { bubbles: true }));
        await until(() => input("Cost")?.value === "100", "computed again on a change");
        ctx.roles = ["staff", "payroll"];
        await until(() => !!input("Salary"), "a role not listed shows it at once");
        check(!input("Rate")!.readOnly, "and unlocks the rate");
      } finally {
        screen.querySelector<HTMLElement & { form: { reset(): void } }>("ui-form")?.form.reset();
        ctx.remove();
        history.replaceState(null, "", start);
      }
    },
  ],
];
