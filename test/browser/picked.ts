// ui-slider, ui-rating, ui-color: values set through their real controls.
import "../../src/components/slider/ui-slider.ts";
import "../../src/components/rating/ui-rating.ts";
import "../../src/components/color/ui-color.ts";
import "../../src/components/form/ui-form.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

const slide = (input: HTMLInputElement, v: number): void => {
  input.value = String(v);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
const key = (target: Element, k: string): void => void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));

export const pickedTests: [string, () => Promise<void>][] = [
  [
    "ui-slider, ui-rating, ui-color: a step grid, two thumbs that cannot cross; half stars by key and click; colour codes, swatches, the picker",
    async () => {
      const form = new UiFormElement();
      form.lang = "en-US";
      form.schema = {
        type: "object",
        properties: {
          level: { title: "Level", type: "number", widget: "slider", minimum: 0, maximum: 1, multipleOf: 0.1 },
          span: { title: "Span", type: "object", widget: "slider", minimum: 0, maximum: 100, multipleOf: 10, properties: { from: { type: "number" }, to: { type: "number" } }, "x-ui-options": { ticks: true } },
          stars: { title: "Stars", type: "number", widget: "rating", "x-ui-options": { half: true } },
          ink: { title: "Ink", type: "string", widget: "color", "x-ui-options": { palette: ["#ff0000", { value: "#00f", label: "Blue" }] } },
        },
      } as UiSchema;
      form.value = { span: { from: 20, to: 60 } };
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      try {
        await until(() => form.querySelectorAll("ui-slider input[type=range]").length === 3 && form.querySelectorAll(".ui-rating__star").length === 5, "the fields");
        const [level, from, to] = [...form.querySelectorAll<HTMLInputElement>("ui-slider input")] as [HTMLInputElement, HTMLInputElement, HTMLInputElement];
        if (level.step !== "0.1" || form.querySelector("ui-slider output")!.textContent !== "—") throw new Error(`level scale: ${level.step}`);
        slide(level, 0.30000000000000004);
        if (value("level") !== 0.3 || level.getAttribute("aria-valuetext") !== "0.3") throw new Error(`snapped: ${value("level")}`);
        if (form.querySelectorAll("ui-slider")[1]!.querySelectorAll(".ui-slider__tick").length !== 11) throw new Error("ticks every step");
        if (!from.getAttribute("aria-label")?.endsWith("from") || !to.getAttribute("aria-label")?.endsWith("to")) throw new Error("thumb names");
        slide(from, 80);
        const span = value("span") as { from: number; to: number };
        if (span.from !== 60 || span.to !== 60 || from.value !== "60") throw new Error(`thumbs cannot cross: ${JSON.stringify(span)}`);
        slide(to, 90);
        if ((value("span") as { to: number }).to !== 90) throw new Error("the upper thumb");
        // Rating: one slider; keys by half a star, a digit, Home; a click on the value clears it.
        const stars = form.querySelector<HTMLElement>(".ui-rating__stars")!;
        if (stars.getAttribute("role") !== "slider" || stars.tabIndex !== 0) throw new Error("one tab stop, a slider");
        key(stars, "ArrowRight");
        key(stars, "ArrowRight");
        key(stars, "ArrowRight");
        if (value("stars") !== 1.5 || stars.getAttribute("aria-valuetext") !== "1.5 of 5 stars") throw new Error(`half steps: ${value("stars")} ${stars.getAttribute("aria-valuetext")}`);
        key(stars, "4");
        if (value("stars") !== 4) throw new Error("a digit");
        const fourth = stars.children[3] as HTMLElement;
        if (fourth.style.getPropertyValue("--ui-rating-fill") !== "100%") throw new Error("filled stars");
        const r = fourth.getBoundingClientRect();
        fourth.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + r.width * 0.25, clientY: r.top + 2 }));
        if (value("stars") !== 3.5) throw new Error(`left half of a star: ${value("stars")}`);
        fourth.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + r.width * 0.25, clientY: r.top + 2 }));
        if (value("stars") !== undefined) throw new Error("clicking the value clears it");
        key(stars, "End");
        if (value("stars") !== 5) throw new Error("End");
        // Colour: typed forms, a CSS name, swatches pressed, the native picker.
        const code = form.querySelector<HTMLInputElement>(".ui-color__code")!;
        const picker = form.querySelector<HTMLInputElement>(".ui-color__picker")!;
        code.value = "rgb(255 128 0)";
        code.dispatchEvent(new Event("input", { bubbles: true }));
        if (value("ink") !== "#ff8000" || picker.value !== "#ff8000") throw new Error(`rgb(): ${value("ink")} ${picker.value}`);
        code.value = "teal";
        code.dispatchEvent(new Event("input", { bubbles: true }));
        if (value("ink") !== "#008080") throw new Error(`a CSS name: ${value("ink")}`);
        const swatches = [...form.querySelectorAll<HTMLButtonElement>(".ui-color__swatch")];
        if (swatches.length !== 2 || swatches[1]!.getAttribute("aria-label") !== "Blue #0000ff") throw new Error("the palette");
        swatches[1]!.click();
        if (value("ink") !== "#0000ff" || swatches[1]!.getAttribute("aria-pressed") !== "true" || code.value !== "#0000ff") throw new Error(`a swatch: ${value("ink")}`);
        picker.value = "#123456";
        picker.dispatchEvent(new Event("input", { bubbles: true }));
        if (value("ink") !== "#123456" || swatches[1]!.getAttribute("aria-pressed") !== "false") throw new Error("the picker");
      } finally {
        form.remove();
      }
    },
  ],
  [
    "ui-form: a new record starts from the schema's defaults (not dirty); a record given is never filled in",
    async () => {
      const schema = {
        type: "object",
        properties: {
          kind: { title: "Kind", type: "string", enum: ["person", "company"], default: "company" },
          stars: { title: "Stars", type: "number", widget: "rating", default: 3 },
          note: { title: "Note", type: "string" },
        },
      } as UiSchema;
      const fresh = new UiFormElement();
      fresh.schema = schema;
      const given = new UiFormElement();
      given.schema = schema;
      given.value = { note: "kept" };
      document.getElementById("stage")!.append(fresh, given);
      try {
        await until(() => fresh.querySelectorAll("input[type=radio]").length === 2, "the radios");
        if (JSON.stringify(fresh.value) !== JSON.stringify({ kind: "company", stars: 3 })) throw new Error(`defaults: ${JSON.stringify(fresh.value)}`);
        if (!fresh.querySelector<HTMLInputElement>('input[type=radio][value="company"]')?.checked && !fresh.querySelectorAll<HTMLInputElement>("input[type=radio]")[1]!.checked) throw new Error("the default is shown");
        if (fresh.form.dirty.peek()) throw new Error("defaults are not a change");
        if (JSON.stringify(given.value) !== JSON.stringify({ note: "kept" })) throw new Error(`a given record: ${JSON.stringify(given.value)}`);
      } finally {
        fresh.remove();
        given.remove();
      }
    },
  ],
];
