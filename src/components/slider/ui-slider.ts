/**
 * <ui-slider path="/volume">: a number chosen on a scale (components.md 9.4), built on native range
 * inputs (the keyboard, touch and screen readers as the platform gives them). The scale is the
 * schema's `minimum`…`maximum` (default 0…100) by `multipleOf` (else `x-ui-options.step`, else 1).
 * An object field (`{ from, to }`, both included) gets two thumbs that cannot cross. The value is
 * shown beside the label in `x-ui-options.format` (Intl.NumberFormat options); `ticks: true` marks
 * every step (up to 20), or a list of values, labelled when `labels` is set.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { percentOf, snap, ticksOf } from "./slider-model.ts";

interface SliderOptions {
  step?: number;
  format?: Intl.NumberFormatOptions;
  ticks?: boolean | number[];
  labels?: boolean;
}

export class UiSlider extends UiFieldElement {
  #inputs: HTMLInputElement[] = [];
  #track!: HTMLElement;
  #out!: HTMLOutputElement;
  #ticks!: HTMLElement;
  #range = false;
  #locked = false;

  protected get control(): HTMLElement {
    return this.#inputs[0] ?? this.#track;
  }

  get #opts(): SliderOptions {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as SliderOptions;
  }

  /** min, max, step of the scale. */
  get #scale(): [number, number, number] {
    const s = this.field?.schema;
    const sub = this.#range ? (s?.properties?.["from"] ?? s) : s;
    const min = sub?.minimum ?? s?.minimum ?? 0;
    const max = sub?.maximum ?? s?.maximum ?? 100;
    return [min, max, sub?.multipleOf ?? s?.multipleOf ?? this.#opts.step ?? 1];
  }

  protected build(): void {
    this.#track = el("div", { class: "ui-slider__track" });
    this.#out = el("output", { class: "ui-slider__value" });
    this.#ticks = el("div", { class: "ui-slider__ticks" });
    this.#ticks.setAttribute("aria-hidden", "true");
    this.append(el("div", { class: "ui-slider__head" }, this.labelEl, this.#out), this.#track, this.#ticks, this.hintEl, this.errorEl);
  }

  #make(): void {
    const range = this.field?.schema?.type === "object";
    if (range === this.#range && this.#inputs.length) return;
    this.#range = range;
    this.#inputs = (range ? [0, 1] : [0]).map((i) => {
      const input = el("input", { class: "ui-slider__input", type: "range", id: `${this.id_}-${i}` });
      input.disabled = this.#locked;
      input.addEventListener("input", () => this.#moved(i));
      return input;
    });
    (this.labelEl as HTMLLabelElement).htmlFor = this.#inputs[0]!.id;
    this.#track.replaceChildren(...this.#inputs);
    this.#track.toggleAttribute("data-ui-range", range);
    this.#out.htmlFor.value = this.#inputs.map((i) => i.id).join(" ");
  }

  #moved(i: number): void {
    const [min, max, step] = this.#scale;
    const v = this.#inputs.map((x) => snap(Number(x.value), min, max, step));
    // Two thumbs never cross: the one moved stops at the other.
    if (this.#range && v[0]! > v[1]!) {
      v[i] = v[1 - i]!;
      this.#inputs[i]!.value = String(v[i]);
    }
    this.commit(this.#range ? { from: v[0], to: v[1] } : v[0]);
  }

  #text(v: number): string {
    return new Intl.NumberFormat(this.locale, this.#opts.format).format(v);
  }

  protected show(value: unknown): void {
    this.#make();
    const [min, max, step] = this.#scale;
    const locale = this.locale;
    const raw = this.#range ? [(value as { from?: number } | undefined)?.from ?? min, (value as { to?: number } | undefined)?.to ?? max] : [typeof value === "number" ? value : min];
    const label = this.field?.schema?.title ?? "";
    this.#inputs.forEach((input, i) => {
      Object.assign(input, { min: String(min), max: String(max), step: String(step) });
      const v = snap(Number(raw[i]), min, max, step);
      input.value = String(v);
      input.setAttribute("aria-valuetext", this.#text(v));
      if (this.#range) input.setAttribute("aria-label", `${label} ${t(locale, i ? "ui.slider.to" : "ui.slider.from")}`.trim());
    });
    const shown = this.#inputs.map((i) => Number(i.value));
    this.#out.textContent = value === undefined && !this.#range ? "—" : shown.map((v) => this.#text(v)).join(" – ");
    // The filled part of the track, for CSS.
    this.#track.style.setProperty("--ui-slider-from", `${this.#range ? percentOf(shown[0]!, min, max) : 0}%`);
    this.#track.style.setProperty("--ui-slider-to", `${percentOf(shown.at(-1)!, min, max)}%`);
    const ticks = ticksOf(min, max, step, this.#opts.ticks);
    this.#ticks.replaceChildren(
      ...ticks.map((v) => {
        const tick = el("span", { class: "ui-slider__tick" }, this.#opts.labels ? this.#text(v) : "");
        tick.style.setProperty("--ui-slider-at", `${percentOf(v, min, max)}%`);
        return tick;
      }),
    );
    this.#ticks.hidden = ticks.length === 0;
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    for (const input of this.#inputs) input.disabled = locked;
  }
}

if (!customElements.get("ui-slider")) customElements.define("ui-slider", UiSlider);
