// ui-designer: a schema opened becomes fields; adding a field (after the selected one, key from the
// title), settings (title follows to key, required, limits, options, show-when) change the schema
// and the preview; keys move fields; duplicate and delete; problems listed; untouched keywords kept.
import "../../src/components/designer/ui-designer.ts";
import type { UiDesigner } from "../../src/components/designer/ui-designer.ts";
import type { UiSchema } from "../../src/schema/types.ts";

export const designerTests: [string, () => Promise<void>][] = [
  [
    "ui-designer: open, add, edit settings, move, duplicate, delete, problems, preview",
    async () => {
      const d = document.createElement("ui-designer") as UiDesigner;
      d.setAttribute("lang", "en-US");
      d.schema = { type: "object", title: "Contact", $comment: "kept", properties: { name: { type: "string", title: "Name", pattern: "^\\S" } } } as unknown as UiSchema;
      document.getElementById("stage")?.append(d);
      const events: { schema: UiSchema; problems: string[] }[] = [];
      d.addEventListener("ui-schema-change", (e) => events.push((e as CustomEvent).detail));
      const props = (): HTMLElement => d.querySelector(".ui-designer__props")!;
      const field = (label: string): HTMLInputElement | HTMLSelectElement => {
        const l = [...props().querySelectorAll("label")].find((x) => x.textContent === label);
        if (!l) throw new Error(`no setting "${label}"`);
        return document.getElementById(l.htmlFor) as HTMLInputElement;
      };
      const type = (label: string, v: string): void => {
        const i = field(label) as HTMLInputElement;
        i.value = v;
        i.dispatchEvent(new Event("input", { bubbles: true }));
      };
      const names = (): string => [...d.querySelectorAll(".ui-designer__name")].map((x) => x.textContent).join("|");
      try {
        if (names() !== "Name" || (field("Title") as HTMLInputElement).value !== "Name") throw new Error("opened");
        if (!props().textContent!.includes("Also kept as written: pattern")) throw new Error("kept hint");
        // Add a choice after Name.
        [...d.querySelectorAll<HTMLButtonElement>(".ui-designer__palette button")].find((b) => b.textContent === "One choice")!.click();
        if (names() !== "Name|One choice" || document.activeElement !== field("Title")) throw new Error(`added: ${names()}`);
        type("Title", "Topic");
        if ((field("Key") as HTMLInputElement).value !== "topic" || names() !== "Name|Topic") throw new Error("key follows title");
        (field("Required") as HTMLInputElement).click();
        // Options: rename the first.
        const opts = props().querySelectorAll<HTMLInputElement>(".ui-designer__option input");
        opts[0]!.value = "order";
        opts[0]!.dispatchEvent(new Event("input", { bubbles: true }));
        opts[1]!.value = "An order";
        opts[1]!.dispatchEvent(new Event("input", { bubbles: true }));
        let s = events.at(-1)!.schema;
        if (JSON.stringify(s.properties!["topic"]) !== '{"type":"string","enum":["order","option2"],"title":"Topic","x-ui-options":{"labels":{"order":"An order","option2":"Option 2"}}}' || JSON.stringify(s.required) !== '["topic"]') throw new Error(`topic: ${JSON.stringify(s)}`);
        // A text shown only for orders, with a length limit.
        [...d.querySelectorAll<HTMLButtonElement>(".ui-designer__palette button")].find((b) => b.textContent === "Text")!.click();
        type("Title", "Order number");
        type("Longest", "12");
        const when = field("Show only when") as HTMLSelectElement;
        when.value = "topic";
        when.dispatchEvent(new Event("change", { bubbles: true }));
        type("Has the value", "order");
        s = events.at(-1)!.schema;
        if (JSON.stringify(s.properties!["orderNumber"]) !== '{"type":"string","title":"Order number","maxLength":12,"x-ui-visibleWhen":{"$field":"/topic","eq":"order"}}') throw new Error(`order: ${JSON.stringify(s.properties!["orderNumber"])}`);
        // The preview follows.
        await new Promise((r) => setTimeout(r, 50));
        if (!d.querySelector(".ui-designer__preview")!.textContent!.includes("Topic")) throw new Error(`preview: ${JSON.stringify(events.at(-1)!.problems)} / ${d.querySelector(".ui-designer__preview")!.textContent!.slice(0, 200)}`);
        // Move Order number up with the keyboard.
        const handle = d.querySelectorAll<HTMLButtonElement>(".ui-designer__handle")[2]!;
        handle.focus();
        handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
        if (names() !== "Name|Order number|Topic *" || document.activeElement !== d.querySelectorAll(".ui-designer__handle")[1]) throw new Error(`moved: ${names()}`);
        if (Object.keys(events.at(-1)!.schema.properties!).join() !== "name,orderNumber,topic") throw new Error("schema order");
        // Duplicate Name: a new key; a bad key is a problem.
        d.querySelector<HTMLButtonElement>('.ui-designer__copy[data-ui-index="0"]')!.click();
        if ((field("Key") as HTMLInputElement).value !== "name2") throw new Error("duplicate key");
        type("Key", "2bad");
        if (!events.at(-1)!.problems[0]?.startsWith('"2bad"') || !d.querySelector(".ui-designer__problems li")) throw new Error("problem listed");
        d.querySelector<HTMLButtonElement>('.ui-designer__remove[data-ui-index="1"]')!.click();
        if (names() !== "Name|Order number|Topic *" || events.at(-1)!.problems.length) throw new Error(`deleted: ${names()}`);
        // Kept as it came.
        s = d.schema;
        if (s.properties!["name"]!.pattern !== "^\\S" || s.$comment !== "kept" || s.title !== "Contact") throw new Error("kept");
      } finally {
        d.remove();
      }
    },
  ],
];
