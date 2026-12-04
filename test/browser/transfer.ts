// ui-transfer: two lists in a form, options read a block at a time and searched on the server,
// ticks moved by the buttons, Enter moves one, the chosen side searched in the page.
import "../../src/components/transfer/ui-transfer.ts";
import "../../src/components/form/ui-form.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};
const key = (target: Element, k: string, extra: KeyboardEventInit = {}): void =>
  void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...extra }));

export const transferTests: [string, () => Promise<void>][] = [
  [
    "ui-transfer: blocks of 100 as the list scrolls, a server search, ticks moved both ways, Enter moves one",
    async () => {
      const calls: string[] = [];
      const people = Array.from({ length: 250 }, (_, i) => ({ id: i + 1, label: `Person ${String(i + 1).padStart(3, "0")}` }));
      const db = new UiMemoryAdapter({ people }, { onRequest: (c) => void calls.push(`${c.query?.offset ?? 0} ${c.query?.q ?? ""} ${JSON.stringify(c.query?.filter ?? {})}`.trim()) });
      const form = new UiFormElement();
      form.data = new UiDataClient(db);
      form.schema = {
        type: "object",
        properties: {
          team: { title: "Team", type: "array", items: { type: "integer" }, widget: "transfer", "x-ui-options": { resource: "people" } },
          days: { title: "Days", type: "array", widget: "transfer", items: { enum: ["mon", "tue", "wed"] }, "x-ui-options": { labels: { mon: "Monday", tue: "Tuesday", wed: "Wednesday" } } },
        },
      } as UiSchema;
      form.value = { team: [200], days: ["tue"] };
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      try {
        await until(() => form.querySelectorAll("ui-transfer").length === 2, "the fields");
        const [team, days] = [...form.querySelectorAll("ui-transfer")];
        const lists = (t: Element): HTMLElement[] => [...t.querySelectorAll<HTMLElement>("[role=listbox]")];
        const texts = (l: HTMLElement): string[] => [...l.querySelectorAll("[role=option]")].map((o) => o.textContent!);
        const [from, to] = lists(team!);
        await until(() => texts(to!).join() === "Person 200", `the chosen label: ${texts(to!)}`);
        await until(() => texts(from!)[0] === "Person 001", "the first block");
        if (from!.querySelectorAll("[role=option]").length > 40) throw new Error("only the rows in view are drawn");
        if (from!.getAttribute("aria-labelledby") !== team!.querySelector(".ui-transfer__title")!.id) throw new Error("the list is named by its title");
        if (!/\(249\)/.test(from!.getAttribute("aria-labelledby") ? team!.querySelector(".ui-transfer__title")!.textContent! : "")) throw new Error(`available counts the server total less the chosen: ${team!.querySelector(".ui-transfer__title")!.textContent}`);
        // Scrolling to the end reads the next block.
        from!.scrollTop = from!.scrollHeight;
        await until(() => calls.some((c) => c.startsWith("100")), `the second block: ${calls}`);
        from!.scrollTop = 0;
        await until(() => texts(from!)[0] === "Person 001", "back at the top");
        // Space ticks two rows, the button moves them.
        from!.focus();
        key(from!, " ");
        key(from!, "ArrowDown", { shiftKey: true });
        const add = team!.querySelector<HTMLButtonElement>("[data-ui-dir=add]")!;
        if (add.disabled || !add.textContent!.includes("(2)")) throw new Error(`two ticked: ${add.textContent}`);
        add.click();
        await until(() => JSON.stringify(value("team")) === "[200,1,2]", `moved: ${JSON.stringify(value("team"))}`);
        if (texts(from!)[0] !== "Person 003") throw new Error("the moved rows left the left list");
        // Enter moves the keyboard row back.
        to!.focus();
        key(to!, "ArrowDown");
        key(to!, "Enter");
        await until(() => JSON.stringify(value("team")) === "[200,2]", `moved back: ${JSON.stringify(value("team"))}`);
        // The chosen side is searched in the page; the other side on the server.
        const [searchFrom, searchTo] = [...team!.querySelectorAll<HTMLInputElement>("input[type=search]")];
        searchTo!.value = "200";
        searchTo!.dispatchEvent(new Event("input"));
        await until(() => texts(to!).join() === "Person 200", "the chosen ones searched");
        calls.length = 0;
        searchFrom!.value = "person 07";
        searchFrom!.dispatchEvent(new Event("input"));
        await until(() => texts(from!).length === 10 && calls.length === 1 && calls[0]!.includes("person 07"), `a server search: ${calls} ${texts(from!)}`);
        // Enum options: no requests, labels from the schema.
        const [dFrom, dTo] = lists(days!);
        if (texts(dFrom!).join() !== "Monday,Wednesday" || texts(dTo!).join() !== "Tuesday") throw new Error(`days: ${texts(dFrom!)} | ${texts(dTo!)}`);
        dFrom!.focus();
        key(dFrom!, "End");
        key(dFrom!, "Enter");
        await until(() => JSON.stringify(value("days")) === '["tue","wed"]', "a day moved");
      } finally {
        form.remove();
      }
    },
  ],
];
