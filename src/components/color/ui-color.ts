/**
 * <ui-color path="/brand">: choose a colour (components.md 9.6), stored as `#rrggbb`. Three ways at
 * once: the platform's colour picker (a native `<input type="color">`), the code typed (`#0f766e`,
 * `rgb(…)`, `hsl(…)` or a CSS name, taken when it is one), and a palette of swatches
 * (`x-ui-options.palette`: codes, or `{ value, label }`). Where the browser has the EyeDropper, a
 * button picks a colour from the screen. With `x-ui-options.picker: "drawn"` (or `data-ui-picker`
 * on an ancestor) the swatch opens a drawn picker instead of the system's (color-picker.ts);
 * `picker: false` leaves only the palette (no picker, no code box).
 */
import type { UiCleanup } from "../../core/signal.ts";
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { wantsDrawn } from "../../dom/popup.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { inkOn, normalizeColor } from "./color-model.ts";
import { UiColorPicker } from "./color-picker.ts";

type Swatch = string | { value: string; label?: string };

const PALETTE = ["#0f766e", "#2563eb", "#7c3aed", "#db2777", "#dc2626", "#ea580c", "#ca8a04", "#16a34a", "#475569", "#000000"];

/** A code the browser itself reads (a CSS name like "teal"), as #rrggbb. */
function cssColor(text: string): string | null {
  const own = normalizeColor(text);
  if (own || !/^[a-z]+$/i.test(text.trim()) || !CSS.supports("color", text)) return own;
  const g = document.createElement("canvas").getContext("2d");
  if (!g) return null;
  g.fillStyle = text;
  return normalizeColor(g.fillStyle);
}

export class UiColor extends UiFieldElement {
  protected input!: HTMLInputElement;
  #picker!: HTMLInputElement;
  #swatches!: HTMLElement;
  #row!: HTMLElement;
  #drop: HTMLButtonElement | null = null;
  #drawn: UiColorPicker | null = null;
  #locked = false;
  #listed = "";

  protected get control(): HTMLElement {
    return this.input;
  }

  protected build(): void {
    this.#picker = el("input", { class: "ui-color__picker", type: "color" });
    this.#picker.addEventListener("input", () => this.#take(this.#picker.value));
    this.input = el("input", { class: "ui-control ui-color__code", id: `${this.id_}-input`, type: "text", autocomplete: "off", spellcheck: false });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.addEventListener("input", () => {
      const hex = cssColor(this.input.value);
      if (hex) this.#take(hex, false);
      else if (!this.input.value.trim()) this.commit(undefined);
    });
    this.input.addEventListener("blur", () => this.show(this.field?.value.peek()));
    const row = (this.#row = el("div", { class: "ui-color__row" }, this.#picker, this.input));
    if ("EyeDropper" in window) {
      this.#drop = el("button", { class: "ui-button ui-color__drop", type: "button", "data-ui-quiet": "" }, "⌖");
      this.#drop.addEventListener("click", () => {
        const Dropper = (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
        void new Dropper().open().then((r) => this.#take(r.sRGBHex), () => {});
      });
      row.append(this.#drop);
    }
    this.#swatches = el("div", { class: "ui-color__swatches" });
    this.#swatches.setAttribute("role", "group");
    this.frame(el("div", { class: "ui-color__parts" }, row, this.#swatches));
  }

  protected override bound(form: UiForm, field: UiField): UiCleanup[] {
    // The palette only: the swatches are the control.
    const only = (field.schema?.["x-ui-options"] as { picker?: unknown } | undefined)?.picker === false;
    this.#row.hidden = only;
    if (only) this.#swatches.setAttribute("aria-labelledby", this.labelEl.id);
    if (only) return super.bound(form, field);
    if (!this.#drawn && wantsDrawn(this, field.schema?.["x-ui-options"])) {
      const drawn = new UiColorPicker({
        element: this,
        locale: () => this.locale,
        value: () => {
          const v = this.field?.value.peek();
          return typeof v === "string" ? normalizeColor(v) : null;
        },
        locked: () => this.#locked,
        take: (hex) => this.#take(hex),
      });
      this.#drawn = drawn;
      this.#picker.replaceWith(drawn.button);
      this.append(drawn.popup);
      this.show(this.field?.value.peek());
    }
    return super.bound(form, field);
  }

  #take(hex: string, showCode = true): void {
    const v = normalizeColor(hex);
    if (!v) return;
    this.commit(v);
    if (showCode) this.input.value = v;
  }

  #list(): void {
    const locale = this.locale;
    const palette = ((this.field?.schema?.["x-ui-options"] as { palette?: Swatch[] } | undefined)?.palette ?? PALETTE).map((s) => (typeof s === "string" ? { value: s } : s));
    const key = `${locale}|${JSON.stringify(palette)}`;
    if (key === this.#listed) return;
    this.#listed = key;
    this.#picker.setAttribute("aria-label", t(locale, "ui.color.picker"));
    this.#drop?.setAttribute("aria-label", t(locale, "ui.color.drop"));
    if (this.#drop) this.#drop.title = t(locale, "ui.color.drop");
    if (!this.#swatches.hasAttribute("aria-labelledby")) this.#swatches.setAttribute("aria-label", t(locale, "ui.color.palette"));
    this.#swatches.replaceChildren(
      ...palette.flatMap((s) => {
        const hex = normalizeColor(s.value);
        if (!hex) return [];
        const b = el("button", { class: "ui-color__swatch", type: "button", "data-ui-color": hex, title: s.label ?? hex });
        b.style.setProperty("--ui-swatch", hex);
        b.style.setProperty("--ui-swatch-ink", inkOn(hex));
        b.setAttribute("aria-label", s.label ? `${s.label} ${hex}` : hex);
        b.addEventListener("click", () => this.#take(hex));
        return [b];
      }),
    );
  }

  protected show(value: unknown): void {
    this.#list();
    const hex = typeof value === "string" ? normalizeColor(value) : null;
    this.#picker.value = hex ?? "#000000";
    this.#drawn?.show();
    this.style.setProperty("--ui-color-value", hex ?? "transparent");
    if (document.activeElement !== this.input) this.input.value = hex ?? "";
    for (const b of this.#swatches.children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset["uiColor"] === hex));
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.input.readOnly = locked;
    this.#picker.disabled = locked;
    if (this.#drawn) this.#drawn.button.disabled = locked;
    if (this.#drop) this.#drop.disabled = locked;
    for (const b of this.#swatches.children) (b as HTMLButtonElement).disabled = locked;
  }
}

if (!customElements.get("ui-color")) customElements.define("ui-color", UiColor);
