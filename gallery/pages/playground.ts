// ui-playground: type a schema, see the form it makes and the meta-validator's problems.
import { UiPlayground } from "../../src/components/playground/ui-playground.ts";
import type { UiSchema } from "../../src/schema/types.ts";
import "../../src/components/devtools/ui-devtools.ts";

const contact: UiSchema = {
  type: "object",
  required: ["name", "email"],
  properties: {
    name: { title: "Name", type: "string", minLength: 2 },
    email: { title: "Email", type: "string", format: "email" },
    kind: { title: "Kind", type: "string", enum: ["person", "company"], default: "person" },
    company: { title: "Company", type: "string", "x-ui-visibleWhen": { $field: "/kind", eq: "company" } },
    mobile: { title: "Mobile", type: "string", widget: "phone", pattern: "^\\+[1-9]\\d{6,14}$" },
  },
} as UiSchema;

const broken = {
  type: "object",
  properties: {
    total: { title: "Total", type: "numbr", minimum: 10, maximum: 1 },
    note: { title: "Note", type: "string", "x-ui-visibelWhen": { $field: "/total", gt: 0 } },
    city: { title: "City", type: "string", "x-ui-requiredWhen": { $field: "/country", eq: "DE" } },
  },
} as unknown as UiSchema;

const picked: UiSchema = {
  type: "object",
  properties: {
    score: { title: "Rating", type: "number", widget: "rating", "x-ui-options": { half: true } },
    volume: { title: "Volume", type: "integer", widget: "slider", minimum: 0, maximum: 10 },
    colour: { title: "Colour", type: "string", widget: "color" },
  },
} as UiSchema;

export function render(frame: HTMLElement): void {
  const p = new UiPlayground();
  p.samples = [
    { name: "Contact form", schema: contact },
    { name: "A schema with problems", schema: broken },
    { name: "Picked values", schema: picked },
  ];
  p.schema = contact;
  const note = document.createElement("p");
  note.textContent = "Edit the JSON: the form follows after a short pause. Problems link to their line; Tab indents, Escape leaves the editor.";
  frame.append(note, p);
  // The developer panel: the playground's form under Forms (Ctrl+Shift+D, or the button).
  const tools = document.createElement("ui-devtools");
  const open = document.createElement("button");
  open.type = "button";
  open.className = "ui-button";
  open.textContent = "Developer tools (Ctrl+Shift+D)";
  open.addEventListener("click", () => tools.toggleAttribute("open"));
  frame.append(open, tools);
}
