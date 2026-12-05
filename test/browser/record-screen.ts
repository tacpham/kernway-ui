// ui-resource-screen: a list address and a record's address (hash routes); a row's link opens the
// record on its own screen (ui-record) with the form in the declared columns; leaving with unsaved
// changes is asked; a new record from a named preset takes its own address once saved; Delete goes
// back to the list, which kept its state.
import "../../src/components/page/ui-resource-screen.ts";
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
const type = (input: HTMLInputElement, text: string): void => {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
const answer = async (label: string): Promise<void> => {
  await until(() => !!document.querySelector("ui-confirm dialog[open]"), "asks first");
  [...document.querySelectorAll<HTMLButtonElement>("ui-confirm dialog[open] button")].find((b) => b.textContent === label)!.click();
  await until(() => !document.querySelector("ui-confirm dialog[open]"), "answered");
};

export const recordScreenTests: [string, () => Promise<void>][] = [
  [
    "ui-resource-screen: list and record by address, columns from x-ui-layout, leaving unsaved asked, a preset's new record takes its address, Delete back to the list",
    async () => {
      const start = location.href;
      const memory = new UiMemoryAdapter({ staff: [{ id: 1, name: "Ann", role: "cook", secret: "s", version: 1 }, { id: 2, name: "Bob", role: "cook", secret: "t", version: 1 }] });
      const screen = document.createElement("ui-resource-screen") as UiResourceScreen;
      screen.schema = {
        type: "object",
        resource: "staff",
        title: "Staff",
        "x-ui-layout": { cols: { xs: 2 } },
        properties: {
          id: { type: "integer", readOnly: true },
          name: { type: "string", title: "Name" },
          role: { type: "string", title: "Role", enum: ["cook", "manager"] },
          secret: { type: "string", title: "Secret", "x-ui-form": false },
        },
        "x-ui-table": { rowKey: "id", detailRoute: "#/t-staff/{id}", columns: [{ field: "name" }, { field: "role" }] },
        "x-ui-page": { create: [{ name: "manager", label: "New manager", preset: { role: "manager" } }] },
      } as unknown as UiSchema;
      screen.data = new UiDataClient(memory);
      history.replaceState(null, "", "#/t-staff");
      document.getElementById("stage")!.append(screen);
      const page = (): HTMLElement => screen.querySelector("ui-page")!;
      const record = (): HTMLElement | null => screen.querySelector("ui-record");
      const input = (label: string): HTMLInputElement | undefined =>
        [...(record()?.querySelectorAll<HTMLInputElement>("input") ?? [])].find((i) => i.labels?.[0]?.textContent?.startsWith(label));
      try {
        await until(() => !!page()?.querySelector("tbody tr[data-index] a"), "the list with links");
        page().querySelector<HTMLAnchorElement>("tbody tr[data-index] a")!.click();
        await until(() => location.hash === "#/t-staff/1" && !!input("Name") && page().hidden === true, "record 1 on its own screen");
        check(input("Name")!.value === "Ann", `the record: ${input("Name")!.value}`);
        check(!record()!.querySelector("[path='/secret']"), "x-ui-form false: no field");
        check(record()!.querySelector("ui-form")!.getAttribute("data-ui-cols") === "2", "two columns from x-ui-layout");
        check(record()!.querySelector<HTMLAnchorElement>(".ui-record__back")!.getAttribute("href") === "#/t-staff", "the way back is the list's address");
        // Unsaved: the way back asks; Stay keeps it.
        type(input("Name")!, "Annie");
        record()!.querySelector<HTMLAnchorElement>(".ui-record__back")!.click();
        await answer("Cancel");
        check(location.hash === "#/t-staff/1" && !record()!.hidden, "stayed");
        // The browser's way: another address while unsaved is asked too; Leave goes.
        history.pushState(null, "", "#/t-staff");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        await answer("Leave");
        await until(() => !page().hidden && record()!.hidden === true, "back on the list");
        check(page().querySelector("tbody tr[aria-current='true']")?.textContent?.includes("Ann") === true, "the record just shown is marked");
        const unload = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(unload);
        check(!unload.defaultPrevented, "after leaving, closing the tab is not held");
        // The way back with Leave: asked once, then the list.
        page().querySelector<HTMLAnchorElement>("tbody tr[data-index] a")!.click();
        await until(() => location.hash === "#/t-staff/1" && input("Name")?.value === "Ann", "record 1 again, its changes dropped");
        type(input("Name")!, "Annie");
        record()!.querySelector<HTMLAnchorElement>(".ui-record__back")!.click();
        await answer("Leave");
        await until(() => !page().hidden && record()!.hidden === true, "the list after one question");
        await tick(100);
        check(!document.querySelector("ui-confirm dialog[open]"), "not asked twice");
        // A named preset's New: its own "new" address, then the record's once saved.
        page().querySelector<HTMLButtonElement>(".ui-page__create")!.click();
        await until(() => location.hash.startsWith("#/t-staff/new?preset=") && !!input("Name") && !record()!.hidden, "the new record's screen");
        type(input("Name")!, "Cleo");
        record()!.querySelector<HTMLButtonElement>("ui-form [data-ui-primary]")!.click();
        await until(() => /^#\/t-staff\/\d+$/.test(location.hash), `its own address: ${location.hash}`);
        const made = (await memory.list("staff", {})).items.find((r) => r["name"] === "Cleo");
        check(made?.["role"] === "manager", `saved with the preset: ${JSON.stringify(made)}`);
        // Delete: asked, then the list.
        record()!.querySelector<HTMLButtonElement>(".ui-page__delete")!.click();
        await answer("Delete");
        await until(() => location.hash === "#/t-staff" && !page().hidden, "back to the list after Delete");
        await until(() => !(page().textContent ?? "").includes("Cleo"), "the list without it");
      } finally {
        screen.remove();
        history.replaceState(null, "", start);
      }
    },
  ],
];
