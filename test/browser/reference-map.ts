// Groups of a tab with their own columns and panels side by side (x-ui-tabs[].groups), and
// ui-reference-map: one value per record of another resource, keyed by the record's id.
import "../../src/components/form/ui-form.ts";
import "../../src/components/percent/ui-percent.ts";
import "../../src/components/money/ui-money.ts";
import "../../src/components/select/ui-select.ts";
import "../../src/components/reference-map/ui-reference-map.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 120; i++) {
    if (ok()) return;
    await tick(25);
  }
  throw new Error(`timed out: ${what}`);
};
const check = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

export const referenceMapTests: [string, () => Promise<void>][] = [
  [
    "tab groups (cols, titled frames, panels by width) and ui-reference-map (a value per record)",
    async () => {
      const memory = new UiMemoryAdapter({
        departments: [
          { id: 1, name: "Hair", type: "service" },
          { id: 2, name: "Nails", type: "service" },
          { id: 3, name: "Retail", type: "product" },
        ],
      });
      const form = new UiFormElement();
      form.data = new UiDataClient(memory);
      form.schema = {
        type: "object",
        properties: {
          payType: { type: "string", title: "Pay type", enum: ["hourly", "commission"] },
          rule: { type: "string", title: "Rule", enum: ["fixed", "minimum"] },
          basePay: { type: "number", title: "Base pay", widget: "money", "x-ui-readonlyWhen": { $field: "/payType", eq: "commission" } },
          method: { type: "string", title: "Method", enum: ["gross", "net"] },
          check: { type: "number", title: "Check", widget: "percent" },
          cash: { type: "number", title: "Cash", widget: "percent" },
          services: {
            type: "object",
            title: "Services",
            additionalProperties: { type: "number", minimum: 0, maximum: 100, default: 0 },
            widget: "reference-map",
            "x-ui-options": { resource: "departments", filter: { type: "service" }, labelField: "name", sort: "-id", value: { widget: "percent" }, cols: 3 },
          },
          products: { type: "number", title: "Products", widget: "percent" },
          extra: { type: "number", title: "Extra", widget: "percent" },
        },
        // The form's own columns (4) must not reach into a narrow panel.
        "x-ui-layout": { cols: 4 },
        "x-ui-tabs": [
          {
            title: "Pay",
            groups: [
              { cols: 4, fields: ["payType", "rule", "basePay", "method"] },
              { cols: 3, fields: ["check", "cash"] },
              { title: "Commission", groups: [{ title: "By service", fields: ["services"], width: 2 }, { fields: ["products", "extra"], width: 1 }] },
            ],
          },
        ],
      } as unknown as UiSchema;
      // Department 9 is gone: its key stays in the value, with no field.
      form.value = { payType: "commission", services: { "1": 12.5, "9": 40 } };
      form.style.inlineSize = "1200px";
      document.getElementById("stage")!.append(form);
      try {
        await until(() => form.querySelectorAll("ui-reference-map ui-percent").length === 2, "a field per service department");
        const grids = [...form.querySelectorAll<HTMLElement>(".ui-form__fields[data-ui-group-cols]")];
        check(grids.map((g) => g.dataset["uiGroupCols"]).join() === "4,3", `groups' columns: ${grids.map((g) => g.dataset["uiGroupCols"]).join()}`);
        const columns = (g: HTMLElement): number => getComputedStyle(g).gridTemplateColumns.split(" ").length;
        check(columns(grids[0]!) === 4, `4 columns in the first group: ${getComputedStyle(grids[0]!).gridTemplateColumns}`);
        check(columns(grids[1]!) === 3, `3 columns in the second group: ${getComputedStyle(grids[1]!).gridTemplateColumns}`);
        const frame = form.querySelector("fieldset.ui-form__block")!;
        check(frame.querySelector(":scope > .ui-form__legend")?.textContent === "Commission", "a titled group has a legend");
        check(!grids[0]!.closest("fieldset"), "a group with no title has no frame");
        const panels = frame.querySelector<HTMLElement>(".ui-form__panels")!;
        const [wide, narrow] = [...panels.children].map((p) => (p as HTMLElement).getBoundingClientRect().width);
        check(Math.abs(wide! / narrow! - 2) < 0.2, `panels two thirds and one third: ${wide} / ${narrow}`);

        // A narrow panel counts its own columns: its fields one under another.
        const side = panels.children[1]!.querySelector<HTMLElement>(".ui-form__fields")!;
        check(columns(side) === 1, `a narrow panel has 1 column: ${getComputedStyle(side).gridTemplateColumns}`);
        const products = form.querySelector<HTMLElement>('ui-percent[path="/products"]')!;
        check(products.getBoundingClientRect().width > side.getBoundingClientRect().width * 0.9, `a narrow panel's field takes its width: ${products.getBoundingClientRect().width} of ${side.getBoundingClientRect().width}`);
        // The only field of a titled group: its label is read, not shown (the legend says it).
        const map = form.querySelector<HTMLElement>("ui-reference-map")!;
        const mapLabel = map.querySelector<HTMLElement>(":scope > .ui-field__label")!;
        check(map.dataset["uiLabel"] === "hidden" && mapLabel.getBoundingClientRect().height <= 1 && mapLabel.textContent === "Services", "the only field of a titled group: label not shown, still there");
        check(!form.querySelector('ui-percent[path="/products"]')!.hasAttribute("data-ui-label"), "fields of a group without a title keep their label");

        // sort "-id": the records in the order asked for, not by name.
        const cells = [...form.querySelectorAll<HTMLElement>("ui-reference-map ui-percent")];
        check(cells.map((c) => c.querySelector(".ui-field__label")?.textContent).join() === "Nails,Hair", "labelled with the records' names, filtered, in the sort's order");
        check(getComputedStyle(cells[0]!.querySelector(".ui-field__label")!).position !== "absolute", "the record fields keep their labels");
        check(cells.map((c) => c.getAttribute("path")).join() === "/services/2,/services/1", "a field per record id");
        const [nails, hair] = cells.map((c) => c.querySelector("input")!);
        check(hair!.value.startsWith("12") && nails!.value === "" && nails!.placeholder === "0", `a value shown, a missing one shows the default: ${hair!.value} / ${nails!.value} (${nails!.placeholder})`);
        nails!.value = "7";
        nails!.dispatchEvent(new Event("input", { bubbles: true }));
        const services = (form.value as { services: Record<string, number> }).services;
        check(services["2"] === 7 && services["1"] === 12.5 && services["9"] === 40, `typed into the map, a gone record kept: ${JSON.stringify(services)}`);
        nails!.value = "140";
        nails!.dispatchEvent(new Event("input", { bubbles: true }));
        form.form.touchAll();
        await until(() => cells[0]!.querySelector(".ui-field__error")?.textContent !== "", "the value's own rules (maximum 100)");
        const basePay = form.querySelector("ui-money input") as HTMLInputElement;
        check(basePay.readOnly, "base pay is readonly for a commission pay type");
      } finally {
        form.remove();
      }
    },
  ],
];
