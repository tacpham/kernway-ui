// ui-mention: a saved value shows mentions as @Label; typing a trigger lists suggestions (fixed
// items, or a resource through the data client), arrows and Enter take one, the value keeps it as
// @[Label](id); a mention edited away is plain text; Escape closes the list.
import "../../src/components/mention/ui-mention.ts";
import { createForm } from "../../src/form/form.ts";
import { signal } from "../../src/core/signal.ts";
import { provide } from "../../src/dom/context.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 100; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const mentionTests: [string, () => Promise<void>][] = [
  [
    "ui-mention: shows saved mentions, suggests on @ and #, keeps @[Label](id), plain text when broken",
    async () => {
      const schema = {
        type: "object",
        properties: {
          note: {
            type: "string",
            title: "Note",
            widget: "mention",
            "x-ui-options": { mentions: [{ trigger: "@", resource: "users", labelField: "name" }, { trigger: "#", items: [{ id: "42", label: "ORD-0042" }, { id: "43", label: "ORD-0043" }] }] },
          },
        },
      };
      const form = createForm({ schema: schema as never, value: { note: "Hi @[Ann Lee](u1)" } });
      const box = document.createElement("div");
      box.setAttribute("lang", "en-US");
      provide(box, "form", signal(form));
      provide(box, "data", signal(new UiDataClient(new UiMemoryAdapter({ users: [{ id: "u1", name: "Ann Lee" }, { id: "u2", name: "Ben Moss" }, { id: "u3", name: "Benoît Roy" }] }))));
      box.innerHTML = `<ui-mention path="/note"></ui-mention>`;
      document.getElementById("stage")?.append(box);
      const area = box.querySelector("textarea")!;
      const popup = box.querySelector<HTMLElement>(".ui-suggest")!;
      const options = (): string[] => [...box.querySelectorAll("[role=option]")].map((o) => o.textContent ?? "");
      const open = (): boolean => popup.matches(":popover-open");
      const type = (text: string): void => {
        area.value = text;
        area.setSelectionRange(text.length, text.length);
        area.dispatchEvent(new Event("input", { bubbles: true }));
      };
      const key = (k: string): void => void area.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
      try {
        if ((area.value as string) !== "Hi @Ann Lee" || box.querySelector("label")?.htmlFor !== area.id) throw new Error(`shown: ${area.value}`);
        area.focus();
        // From a resource: "@ben" after a pause.
        type("Hi @Ann Lee and @ben");
        await until(() => open() && options().length === 2, `resource suggestions: ${options()}`);
        if (area.getAttribute("aria-activedescendant") !== box.querySelectorAll("[role=option]")[0]!.id) throw new Error("first marked");
        key("ArrowDown");
        key("Enter");
        if ((area.value as string) !== "Hi @Ann Lee and @Benoît Roy " || open()) throw new Error(`picked: ${area.value}`);
        if (form.get("/note") !== "Hi @[Ann Lee](u1) and @[Benoît Roy](u3) ") throw new Error(String(form.get("/note")));
        // From items: "#0043" (contains), Tab takes it.
        type(`${area.value}see #0043`);
        if (JSON.stringify(options()) !== '["ORD-0043"]' || !open()) throw new Error(`items: ${options()}`);
        key("Tab");
        if (!String(form.get("/note")).endsWith("see #[ORD-0043](43) ")) throw new Error(String(form.get("/note")));
        // Escape closes; a mention edited away is plain text.
        type("@[x");
        type("Hi @Ann Le #");
        if (!open()) throw new Error("open on #");
        key("Escape");
        if (open() || form.get("/note") !== "Hi @Ann Le #") throw new Error(`broken: ${String(form.get("/note"))}`);
        // An email is not a mention.
        type("write to ann@example.com");
        if (open()) throw new Error("email opened the list");
      } finally {
        box.remove();
      }
    },
  ],
];
