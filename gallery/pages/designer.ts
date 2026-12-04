// ui-designer (components.md 18): a contact form to start from; add fields, edit their settings,
// reorder them (drag a handle, or focus it and use Up/Down), and watch the preview and the schema.
import "../../src/components/designer/ui-designer.ts";
import type { UiDesigner } from "../../src/components/designer/ui-designer.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const start = {
  type: "object",
  title: "Contact us",
  required: ["name", "email"],
  properties: {
    name: { type: "string", title: "Name", minLength: 2 },
    email: { type: "string", format: "email", title: "Email" },
    topic: { type: "string", title: "Topic", enum: ["order", "return", "other"], "x-ui-options": { labels: { order: "An order", return: "A return", other: "Something else" } } },
    order: { type: "string", title: "Order number", "x-ui-visibleWhen": { $field: "/topic", eq: "order" } },
    message: { type: "string", widget: "textarea", title: "Message", maxLength: 2000 },
  },
} as UiSchema;

export function render(frame: HTMLElement): void {
  const log = document.createElement("output");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Designer events");
  const designer = document.createElement("ui-designer") as UiDesigner;
  designer.schema = start;
  designer.addEventListener("ui-schema-change", (e) => {
    const d = (e as CustomEvent<{ schema: UiSchema; problems: string[] }>).detail;
    log.textContent = `ui-schema-change: ${Object.keys(d.schema.properties ?? {}).join(", ")}${d.problems.length ? ` (${d.problems.length} problem(s))` : ""}`;
  });
  frame.append(designer, log);
}
