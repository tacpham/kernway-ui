// A customer form drawn from its schema only: conditions (taxId shows and becomes required for a
// company), readonly, a nested group, server errors (the email taken@example.com is "taken").
import { UiProblem } from "../../src/form/form.ts";
import type { UiSchema } from "../../src/schema/types.ts";
import { effect } from "../../src/core/signal.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";

export const customer: UiSchema = {
  type: "object",
  required: ["kind", "name", "email"],
  properties: {
    kind: { title: "Customer type", enum: ["person", "company"], "x-ui-options": { labels: { person: "Person", company: "Company" } } },
    code: { title: "Code", type: "string", readOnly: true, description: "Given by the system." },
    name: { title: "Name", type: "string", minLength: 2, maxLength: 100 },
    email: { title: "Email", type: "string", format: "email", description: "Try taken@example.com to see a server error." },
    taxId: {
      title: "Tax ID",
      type: "string",
      pattern: "^\\d{10}(\\d{3})?$",
      description: "10 or 13 digits.",
      "x-ui-visibleWhen": { $field: "/kind", eq: "company" },
      "x-ui-requiredWhen": { $field: "/kind", eq: "company" },
    },
    creditLimit: { title: "Credit limit", type: "number", minimum: 0, multipleOf: 1000 },
    address: {
      title: "Address",
      type: "object",
      properties: {
        street: { title: "Street", type: "string" },
        city: { title: "City", type: "string", minLength: 2 },
      },
    },
    vip: { title: "VIP customer", type: "boolean" },
    note: { title: "Note", type: "string", maxLength: 1000 },
  },
};

export function render(frame: HTMLElement): void {
  const form = new UiFormElement();
  // Changes are kept on this device: reload the page after typing to be offered them back.
  form.setAttribute("draft-key", "gallery-customer");
  form.schema = customer;
  form.value = { kind: "person", code: "C-0042", name: "Ann Lee", email: "an@example.com", vip: false };
  form.save = async (data) => {
    await new Promise((r) => setTimeout(r, 300));
    if ((data as { email?: string }).email === "taken@example.com") {
      throw new UiProblem(422, [{ path: "/email", code: "x-ui-unique" }]);
    }
    return data;
  };
  const out = document.createElement("pre");
  out.className = "gallery-json";
  out.setAttribute("aria-label", "Draft as JSON");
  out.tabIndex = 0;
  frame.append(form, out);
  effect(() => {
    out.textContent = JSON.stringify({ draft: form.form.value.value, dirty: form.form.dirty.value, canSave: form.form.canSave.value }, null, 2);
  });

  // Rows of an array: drag the grip, Alt+Arrow on it, or use the ⋯ menu. Errors stay on their row.
  const title = document.createElement("h2");
  title.className = "gallery-subtitle";
  title.textContent = "Order lines (repeater)";
  const order = new UiFormElement();
  order.setAttribute("no-guard", "");
  order.schema = {
    type: "object",
    properties: {
      lines: {
        type: "array",
        title: "Lines",
        "x-ui-item": "Line",
        minItems: 1,
        maxItems: 5,
        items: {
          type: "object",
          required: ["product", "qty"],
          properties: {
            product: { type: "string", title: "Product", minLength: 2 },
            qty: { type: "integer", title: "Quantity", minimum: 1, default: 1 },
          },
        },
      },
    },
  };
  order.value = { lines: [{ product: "Desk lamp", qty: 2 }, { product: "", qty: 1 }, { product: "Notebook", qty: 0 }] };
  order.form.touchAll();
  frame.append(title, order);
  renderWizard(frame);
}

/** A wizard: x-ui-steps. The "Company" step is taken only for a company. */
export const signup: UiSchema = {
  type: "object",
  required: ["kind", "name", "company", "email"],
  properties: {
    kind: { title: "Account for", enum: ["person", "company"], "x-ui-options": { labels: { person: "Myself", company: "A company" } }, widget: "segmented" },
    name: { type: "string", title: "Your name", minLength: 2 },
    company: { type: "string", title: "Company name", minLength: 2 },
    taxId: { type: "string", title: "Tax ID", pattern: "^[0-9]{8,12}$" },
    email: { type: "string", title: "Email", format: "email" },
    news: { type: "boolean", title: "Send me product news" },
  },
  "x-ui-steps": [
    { title: "Account", fields: ["kind", "name"] },
    { title: "Company", fields: ["company", "taxId"], visibleWhen: { $field: "/kind", eq: "company" } },
    { title: "Contact", fields: ["email", "news"] },
  ],
};

export function renderWizard(frame: HTMLElement): void {
  const title = document.createElement("h2");
  title.className = "gallery-subtitle";
  title.textContent = "Wizard (x-ui-steps)";
  const wizard = new UiFormElement();
  wizard.setAttribute("no-guard", "");
  wizard.schema = signup;
  wizard.value = { kind: "company" };
  frame.append(title, wizard);
}
