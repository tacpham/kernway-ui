import { test } from "node:test";
import assert from "node:assert/strict";
import { registerWidget, widgetNames, widgetTag } from "../../src/dom/widgets.ts";
import { addMessages, errorText, t } from "../../src/dom/i18n.ts";

test("widgets: the type picks one, the schema can name one, apps add theirs (F3)", () => {
  assert.equal(widgetTag({ type: "string" }), "ui-text");
  assert.equal(widgetTag({ type: "string", maxLength: 1000 }), "ui-textarea");
  assert.equal(widgetTag({ type: ["integer", "null"] }), "ui-number");
  assert.equal(widgetTag({ type: "boolean" }), "ui-checkbox");
  assert.equal(widgetTag({ enum: ["a", "b"] }), "ui-radio-group");
  assert.equal(widgetTag({}), "ui-text");
  assert.equal(widgetTag({ widget: "textarea" }), "ui-textarea");
  assert.throws(() => widgetTag({ widget: "nope" }), /UI1202/);
  assert.equal(widgetTag({ type: "string", format: "date" }), "ui-date");
  assert.equal(widgetTag({ type: "string", format: "time" }), "ui-time");
  assert.equal(widgetTag({ type: "string", format: "date-time" }), "ui-datetime");
  assert.equal(widgetTag({ type: "array", items: { type: "string" } }), "ui-chips");
  assert.equal(widgetTag({ type: "string", format: "email" }), "ui-email");
  assert.equal(widgetTag({ type: "string", format: "uri" }), "ui-url");
  assert.equal(widgetTag({ type: "string", widget: "password" }), "ui-password");
  assert.equal(widgetTag({ type: "string", widget: "autocomplete" }), "ui-autocomplete");
  assert.equal(widgetTag({ widget: "percent" }), "ui-percent");
  assert.equal(widgetTag({ widget: "search" }), "ui-search");
  assert.equal(widgetTag({ type: "boolean", widget: "switch" }), "ui-switch");
  assert.equal(widgetTag({ type: "object", "x-ui-range": {} }), "ui-date-range");
  assert.equal(widgetTag({ type: "object", format: "date-time", "x-ui-range": {} }), "ui-datetime-range");
  registerWidget("tax-code", "my-tax-code");
  assert.equal(widgetTag({ widget: "tax-code" }), "my-tax-code");
  assert.ok(widgetNames().includes("tax-code"));
  assert.throws(() => registerWidget("bad", "nodash"), /UI1201/);
});

test("i18n: messages with params, fallback to English, then to a generic text", () => {
  addMessages("de", { "ui.form.save": "Speichern" });
  assert.equal(t("de", "ui.form.save"), "Speichern");
  assert.equal(t("de-AT", "ui.form.save"), "Speichern", "a regional tag uses its language's texts");
  assert.equal(t("fr", "ui.form.save"), "Save");
  assert.equal(t("en", "ui.missing.key"), "ui.missing.key");
  assert.equal(errorText("en", { code: "minLength", params: { minLength: 2 } }), "Enter at least 2 characters.");
  assert.equal(errorText("de", { code: "required" }), "This field is required.", "missing in a locale: English");
  assert.equal(errorText("en", { code: "phone" }), "This value is not valid.");
  assert.equal(errorText("en", { code: "format", params: { format: "email" } }), "Enter an email address, like name@example.com.");
  assert.equal(errorText("en", { code: "format", params: { format: "uuid" } }), "Enter a valid uuid.", "a format without its own text");
  assert.equal(t("en", "ui.error.type", { type: ["string", "null"] }), "Enter a valid string, null.");
  assert.equal(t("en", "ui.error.minimum"), "Enter {minimum} or more.");
  addMessages("en", { "ui.error.phone": "Enter a phone number." });
  assert.equal(errorText("en", { code: "phone" }), "Enter a phone number.");
});
