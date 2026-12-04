// ui-devtools: Ctrl+Shift+D opens it in the top layer; the tabs (arrows move) show the recorded
// requests, the client's cache, the forms on the page and the shared query stores.
import "../../src/components/devtools/ui-devtools.ts";
import "../../src/components/form/ui-form.ts";
import type { UiDevtools } from "../../src/components/devtools/ui-devtools.ts";
import type { UiFormElement } from "../../src/components/form/ui-form.ts";
import { clearRequestLog, recorded } from "../../src/components/devtools/request-log.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { registerQuery, UiQueryStore } from "../../src/data/query-store.ts";

export const devtoolsTests: [string, () => Promise<void>][] = [
  [
    "ui-devtools: opens with Ctrl+Shift+D; requests, cache, forms and queries tabs",
    async () => {
      clearRequestLog();
      const client = new UiDataClient(recorded(new UiMemoryAdapter({ orders: [{ id: 1, code: "A", version: 1 }] })));
      const tools = document.createElement("ui-devtools") as UiDevtools;
      tools.setAttribute("lang", "en-US");
      tools.data = client;
      const form = document.createElement("ui-form") as UiFormElement;
      form.id = "order-form";
      form.schema = { type: "object", required: ["code"], properties: { code: { type: "string", title: "Code" } } } as never;
      const stop = registerQuery(new UiQueryStore("devtools-orders", "orders", { q: "abc" }));
      document.getElementById("stage")?.append(form, tools);
      const panel = (): string => tools.querySelector("[role=tabpanel]")?.textContent ?? "";
      const tab = (name: string): HTMLButtonElement => [...tools.querySelectorAll<HTMLButtonElement>("[role=tab]")].find((b) => b.textContent === name)!;
      try {
        if (tools.matches(":popover-open")) throw new Error("closed at first");
        await client.list("orders", { sort: "code" });
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "D", ctrlKey: true, shiftKey: true, bubbles: true }));
        if (!tools.matches(":popover-open") || !tools.hasAttribute("open")) throw new Error("ctrl+shift+d opens");
        if (tab("Requests").getAttribute("aria-selected") !== "true" || !panel().includes('orders {"sort":"code"}') || !panel().includes("1 rows")) throw new Error(`requests: ${panel()}`);
        await client.get("orders", 1);
        await new Promise((r) => setTimeout(r));
        if (!panel().includes("orders/1")) throw new Error("live requests");
        // Arrow keys move between tabs.
        tab("Requests").focus();
        tab("Requests").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        if (document.activeElement !== tab("Cache") || tab("Cache").getAttribute("aria-selected") !== "true") throw new Error("arrow to cache");
        if (!panel().includes('orders?{"sort":"code"}')) throw new Error(`cache: ${panel()}`);
        tab("Forms").click();
        if (!panel().includes("order-form") || !panel().includes("invalid")) throw new Error(`forms: ${panel()}`);
        tab("Queries").click();
        if (!panel().includes("devtools-orders (orders)") || !panel().includes('"q": "abc"')) throw new Error(`queries: ${panel()}`);
        tools.querySelector<HTMLButtonElement>(".ui-devtools__close")!.click();
        if (tools.matches(":popover-open")) throw new Error("closed");
      } finally {
        stop();
        tools.remove();
        form.remove();
      }
    },
  ],
];
