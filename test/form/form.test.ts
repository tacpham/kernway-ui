import { test } from "node:test";
import assert from "node:assert/strict";
import { effect } from "../../src/core/signal.ts";
import { createForm, UiProblem } from "../../src/form/form.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const customer: UiSchema = {
  type: "object",
  required: ["name"],
  properties: {
    kind: { enum: ["person", "company"] },
    name: { type: "string", minLength: 2 },
    email: { type: "string", format: "email" },
    taxId: {
      type: "string",
      pattern: "^\\d{10}$",
      "x-ui-visibleWhen": { $field: "/kind", eq: "company" },
      "x-ui-requiredWhen": { $field: "/kind", eq: "company" },
    },
    code: { type: "string", readOnly: true },
    note: { type: "string", "x-ui-readonlyWhen": { $field: "/kind", eq: "person" } },
    lines: {
      type: "array",
      items: { type: "object", required: ["qty"], properties: { qty: { type: "integer", minimum: 1 } }, default: { qty: 1 } },
    },
  },
};

test("F1: save only when dirty and valid; back to the old value is clean; errors after touch", () => {
  const record = { kind: "person", name: "An" };
  const form = createForm({ schema: customer, value: record });
  assert.equal(form.dirty.value, false);
  assert.equal(form.canSave.value, false, "clean");

  const name = form.field("/name");
  name.set("A");
  assert.equal(form.dirty.value, true);
  assert.equal(form.valid.value, false);
  assert.equal(form.canSave.value, false, "dirty but invalid");
  assert.deepEqual(name.error.value, { path: "/name", code: "minLength", params: { minLength: 2 } });
  const shown = () => name.shownError.value;
  assert.equal(shown(), null, "not shown before touch");
  name.touch();
  assert.equal(shown()?.code, "minLength");

  name.set("Anh");
  assert.equal(form.canSave.value, true);
  name.set("An");
  assert.equal(form.dirty.value, false, "back to the old value");
  assert.equal(name.dirty.value, false);
  assert.deepEqual(record, { kind: "person", name: "An" }, "the record is never changed");
});

test("Q3: typing in one field wakes only that field", () => {
  const form = createForm({ schema: customer, value: { kind: "person", name: "An", email: "a@b.co", lines: [{ qty: 1 }] } });
  const runs: Record<string, number> = {};
  for (const p of ["/name", "/email", "/lines/0/qty"]) {
    runs[p] = 0;
    const f = form.field(p);
    effect(() => {
      f.value.value;
      f.shownError.value;
      f.dirty.value;
      runs[p] = (runs[p] ?? 0) + 1;
    });
  }
  form.field("/name").set("Anh");
  form.field("/name").set("Anh B");
  assert.deepEqual(runs, { "/name": 3, "/email": 1, "/lines/0/qty": 1 });
});

test("visibleWhen / requiredWhen / readonly", () => {
  const form = createForm({ schema: customer, value: { kind: "person", name: "An", taxId: "x" } });
  const tax = form.field("/taxId");
  assert.equal(tax.visible.value, false);
  assert.equal(tax.required.value, false);
  assert.equal(form.valid.value, true, "a hidden field is not validated");
  assert.deepEqual(form.output(), { kind: "person", name: "An" }, "and not sent");

  form.set("/kind", "company");
  assert.equal(tax.visible.value, true);
  assert.equal(tax.required.value, true);
  assert.equal(tax.error.value?.code, "pattern");

  assert.equal(form.field("/name").required.value, true);
  assert.equal(form.field("/email").required.value, false);
  assert.equal(form.field("/code").readonly.value, true);
  assert.equal(form.field("/note").readonly.value, false);
  form.set("/kind", "person");
  assert.equal(form.field("/note").readonly.value, true);
  assert.equal(form.field("/name").schema?.minLength, 2);
});

test("repeater: add, remove, move, duplicate with stable keys", () => {
  const form = createForm({ schema: customer, value: { name: "An", lines: [{ qty: 1 }, { qty: 2 }] } });
  const lines = form.array("/lines");
  assert.equal(lines, form.array("/lines"), "same object per path");
  const [k0, k1] = lines.keys.value;
  lines.add();
  assert.deepEqual(form.get("/lines"), [{ qty: 1 }, { qty: 2 }, { qty: 1 }], "new rows take items.default");
  lines.move(0, 2);
  assert.deepEqual(form.get("/lines"), [{ qty: 2 }, { qty: 1 }, { qty: 1 }]);
  assert.equal(lines.keys.value[0], k1);
  assert.equal(lines.keys.value[2], k0, "keys move with their rows");
  lines.duplicate(0);
  assert.deepEqual(form.get("/lines"), [{ qty: 2 }, { qty: 2 }, { qty: 1 }, { qty: 1 }]);
  form.field("/lines/2/qty").touch();
  form.field("/lines/3/qty").touch();
  lines.remove(2);
  assert.equal(lines.length.value, 3);
  assert.equal(form.field("/lines/2/qty").touched.value, true, "the touch of row 3 moved up to row 2");
  lines.add({ qty: 0 }, 0);
  assert.equal(form.errors.value[0]?.path, "/lines/0/qty");
  lines.remove(9);
  lines.move(0, 9);
  lines.duplicate(-1);
  assert.equal(lines.length.value, 4, "out of range does nothing");

  form.set("/lines", []);
  assert.equal(lines.length.value, 0, "replacing the array resets its keys");
  form.reset({ lines: [{ qty: 5 }] });
  assert.equal(lines.length.value, 1);
});

test("F2: server errors land on their field and go when it changes; the draft is kept", async () => {
  const form = createForm({ schema: customer, value: { kind: "person", name: "An" } });
  form.set("/email", "an@x.vn");
  const r = await form.submit(() => {
    throw new UiProblem(422, [{ path: "/email", code: "x-ui-unique", params: { rule: "email" } }]);
  });
  assert.equal(r.ok, false);
  const email = form.field("/email");
  assert.equal(email.shownError.value?.code, "x-ui-unique");
  assert.equal(form.get("/email"), "an@x.vn", "nothing typed is lost");
  assert.equal(form.canSave.value, false);
  email.set("an2@x.vn");
  assert.equal(email.error.value, null, "changing the field drops its server error");
  assert.equal(form.canSave.value, true);

  await assert.rejects(form.submit(() => Promise.reject(new Error("network"))), /network/);
  assert.equal(form.get("/email"), "an2@x.vn");
  assert.equal(form.submitting.value, false);
});

test("submit: invalid stops before saving; success makes the saved record the new start", async () => {
  const form = createForm({ schema: customer, value: {} });
  let saves = 0;
  const bad = await form.submit(() => saves++);
  assert.deepEqual(bad, { ok: false, errors: [{ path: "/name", code: "required" }] });
  assert.equal(saves, 0);
  assert.equal(form.field("/name").shownError.value?.code, "required", "submit shows every error");

  form.set("/name", "Björn");
  let during = false;
  const ok = await form.submit(async (data) => {
    during = form.submitting.value && !form.canSave.value;
    return { ...(data as object), id: 7 };
  });
  assert.ok(during, "no second save while saving");
  assert.deepEqual(ok, { ok: true, result: { name: "Björn", id: 7 } });
  assert.deepEqual(form.initial.value, { name: "Björn", id: 7 });
  assert.equal(form.dirty.value, false);
  assert.equal(form.field("/name").shownError.value, null, "a fresh start is untouched");

  form.set("/name", "Carla");
  await form.submit(() => undefined);
  assert.deepEqual(form.initial.value, { name: "Carla", id: 7 }, "save returning nothing keeps the sent data");
});

test("wizard: validate one step at a time", () => {
  const form = createForm({ schema: customer, value: { kind: "company" } });
  form.touch("/kind");
  form.untouch("/kind");
  form.untouch("/never");
  assert.equal(form.field("/kind").touched.value, false);
  const step1 = form.validatePaths(["/name"]);
  assert.deepEqual(step1.map((e) => e.path), ["/name"]);
  assert.equal(form.field("/name").shownError.value?.code, "required");
  assert.equal(form.field("/taxId").shownError.value, null, "the next step stays quiet");
  assert.deepEqual(form.validatePaths(["/taxId"]).map((e) => e.code), ["required"]);
});

test("F5: no schema, own checks, cancel = reset", () => {
  const form = createForm({
    value: { qty: 1 },
    validate: (d) => ((d as { qty: number }).qty > 10 ? [{ path: "/qty", code: "max-stock" }] : []),
  });
  const qty = form.field("/qty");
  assert.equal(qty.visible.value, true);
  assert.equal(qty.required.value, false);
  assert.equal(qty.readonly.value, false);
  assert.equal(qty.schema, undefined);
  qty.set(11);
  assert.equal(qty.error.value?.code, "max-stock");
  form.reset();
  assert.equal(qty.value.value, 1);
  assert.equal(form.dirty.value, false);
  assert.deepEqual(form.output(), { qty: 1 });

  const empty = createForm();
  empty.set("/a/b", 1);
  assert.deepEqual(empty.value.value, { a: { b: 1 } });
  const list = createForm();
  list.set("/0", "x");
  assert.deepEqual(list.value.value, ["x"]);
  assert.throws(() => empty.field("bad"), /UI1101/);
});

test("output drops hidden values inside rows and nested objects", () => {
  const schema: UiSchema = {
    type: "object",
    properties: {
      rows: {
        type: "array",
        items: { type: "object", properties: { t: {}, extra: { "x-ui-visibleWhen": { $field: "/show", eq: true } } } },
      },
      show: { type: "boolean" },
    },
  };
  const form = createForm({ schema, value: { show: false, rows: [{ t: 1, extra: 2 }, { t: 3 }] } });
  assert.deepEqual(form.output(), { show: false, rows: [{ t: 1 }, { t: 3 }] });
  form.set("/show", true);
  assert.deepEqual(form.output(), { show: true, rows: [{ t: 1, extra: 2 }, { t: 3 }] });
});

test("x-ui-steps: fields of a skipped step are hidden, not checked and not sent", () => {
  const schema: UiSchema = {
    type: "object",
    required: ["kind", "company"],
    properties: { kind: { enum: ["person", "company"] }, company: { type: "string" }, email: { type: "string" } },
    "x-ui-steps": [
      { title: "Who", fields: ["kind"] },
      { title: "Company", fields: ["company"], visibleWhen: { $field: "/kind", eq: "company" } },
      { title: "Contact", fields: ["email"] },
    ],
  };
  const form = createForm({ schema, value: { kind: "person", company: "Left over" } });
  const company = form.field("/company");
  assert.equal(company.visible.value, false);
  assert.equal(form.valid.value, true);
  assert.deepEqual(form.output(), { kind: "person" });
  form.set("/kind", "company");
  form.set("/company", "");
  assert.equal(company.visible.value, true);
  assert.deepEqual(form.validatePaths(["/company"]).map((e) => e.code), ["required"], "one step's errors");
  assert.deepEqual(form.validatePaths(["/kind", "/email"]), []);
});

test("x-ui-disabledDates: an unregistered name is an error of the schema", () => {
  const form = createForm({ schema: { type: "object", properties: { day: { type: "string", format: "date", "x-ui-disabledDates": "holidays" } } }, value: { day: "2026-12-25" } });
  assert.throws(() => form.errors.value, /UI1110: no dates function named "holidays"/);
  const ok = createForm({
    schema: { type: "object", properties: { day: { type: "string", format: "date", "x-ui-disabledDates": "holidays" } } },
    value: { day: "2026-12-25" },
    registry: { dates: { holidays: (d) => d.endsWith("-12-25") } },
  });
  assert.deepEqual(ok.errors.value.map((e) => [e.path, e.code]), [["/day", "x-ui-disabledDates"]]);
});

test("hold: a field's unfinished work keeps the form from saving until released", async () => {
  const form = createForm({ schema: { type: "object", properties: { file: { type: "object" } } }, value: {} });
  form.field("/file").set({ id: "f1" });
  assert.equal(form.canSave.value, true);
  const release = form.hold("/file");
  const other = form.hold("/file");
  assert.equal(form.canSave.value, false);
  assert.equal(form.field("/file").error.value?.code, "x-ui-pending");
  const r = await form.submit(() => "saved");
  assert.equal(r.ok, false);
  release();
  assert.equal(form.canSave.value, false, "one hold is left");
  other();
  assert.equal(form.canSave.value, true);
});
