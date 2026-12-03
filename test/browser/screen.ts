// mountScreen (kernway-ui/testing) against a real <ui-form>.
import { memoryAdapter, mountScreen } from "../../src/testing/index.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const stage = (): HTMLElement => document.getElementById("stage") as HTMLElement;
const equal = (actual: unknown, expected: unknown, what: string): void => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
};

const signup: UiSchema = {
  type: "object",
  required: ["kind", "name", "company", "email"],
  properties: {
    kind: { title: "Account for", enum: ["person", "company"], "x-ui-options": { labels: { person: "Myself", company: "A company" } }, widget: "segmented" },
    name: { type: "string", title: "Your name", minLength: 2 },
    company: { type: "string", title: "Company name", minLength: 2 },
    email: { type: "string", title: "Email", format: "email" },
    news: { type: "boolean", title: "Send me product news" },
  },
  "x-ui-steps": [
    { title: "Account", fields: ["kind", "name"] },
    { title: "Company", fields: ["company"], visibleWhen: { $field: "/kind", eq: "company" } },
    { title: "Contact", fields: ["email", "news"] },
  ],
};

export const screenTests: [string, () => Promise<void>][] = [
  [
    "mountScreen: fill, choose, check, Next through a wizard, submit",
    async () => {
      let saved: unknown = null;
      const s = await mountScreen(signup, { container: stage(), save: (d) => (saved = d) });
      try {
        await s.press("Next");
        s.expectError("/name", "required");
        equal(s.field("/name").shownError !== "", true, "the error is shown under the field");
        await s.field("/kind").choose("Myself");
        await s.field("/name").fill("Ann Lee");
        s.expectNoError("/name");
        await s.press("Next");
        equal(s.element.querySelector("ui-steps")?.getAttribute("current"), "2", "the company step was skipped");
        await s.field("/email").fill("not an email");
        s.expectError("/email", "format");
        await s.field("/email").fill("ann@example.com");
        await s.field("/news").check();
        equal(await s.submit(), true, "saved");
        equal(saved, { kind: "person", name: "Ann Lee", email: "ann@example.com", news: true }, "what was saved");
      } finally {
        s.unmount();
      }
    },
  ],
  [
    "mountScreen: a seeded adapter feeds the form's selects",
    async () => {
      const schema: UiSchema = {
        type: "object",
        required: ["customer"],
        properties: { customer: { type: "integer", title: "Customer", "x-ui-options": { resource: "customers", labelField: "name" } } },
      };
      const s = await mountScreen(schema, { container: stage(), adapter: memoryAdapter({ customers: [{ id: 1, name: "Ann" }, { id: 2, name: "Ben" }] }) });
      try {
        equal(await s.submit(), false, "required");
        s.expectError("/customer", "required");
        await s.field("/customer").choose("Ben");
        equal(s.form.value.peek(), { customer: 2 }, "chosen by its label");
        s.expectNoError();
      } finally {
        s.unmount();
      }
    },
  ],
];
