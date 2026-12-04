/**
 * <ui-duration path="/estimate">: enter a duration (components.md 4.5) as a number per part
 * ("2 hours 30 minutes"): `x-ui-options.parts` (default ["hour", "minute"]; "day", "second" too).
 * Stored per duration-model.ts: an `integer` field counts `x-ui-options.unit` (default minutes), a
 * `string` field holds ISO 8601 ("PT2H30M"). Each part is a numeric text box named by its unit in the
 * locale (arrows step it); when focus leaves the group the parts are carried over (90 minutes shows
 * as 1 hour 30 minutes). All parts empty is "no value". `minimum` / `maximum` of an integer field are
 * in its unit; `x-ui-options.min` / `max` in seconds limit the steps of any field.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { durationOf, durationValue, orderParts, SECONDS, splitDuration, type UiDurationPart } from "./duration-model.ts";

export class UiDuration extends UiFieldElement {
  protected group!: HTMLElement;
  #inputs = new Map<UiDurationPart, HTMLInputElement>();
  #parts: UiDurationPart[] = [];
  #locked = false;

  protected get control(): HTMLElement {
    return this.group;
  }

  get #iso(): boolean {
    return this.field?.schema?.type === "string";
  }

  get #opts(): { parts?: string[]; unit?: UiDurationPart; min?: number; max?: number } {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as { parts?: string[]; unit?: UiDurationPart };
  }

  protected build(): void {
    this.group = el("div", { class: "ui-duration__parts" });
    this.group.setAttribute("role", "group");
    this.group.setAttribute("aria-labelledby", this.labelEl.id);
    this.group.addEventListener("focusout", (e) => {
      if (!this.group.contains(e.relatedTarget as Node | null)) this.#fill(this.field?.value.peek());
    });
    this.frame(this.group);
  }

  /** The inputs for the parts the schema asks for (built once it is known). */
  #build(): void {
    const parts = orderParts(this.#opts.parts);
    if (parts.join() === this.#parts.join()) return;
    this.#parts = parts;
    this.#inputs.clear();
    const locale = this.locale;
    const nodes = parts.map((p, i) => {
      const input = el("input", { class: "ui-control ui-duration__input", type: "text", inputMode: "numeric", autocomplete: "off", id: `${this.id_}-${p}` });
      input.setAttribute("role", "spinbutton");
      input.readOnly = this.#locked;
      const unit = new Intl.NumberFormat(locale, { style: "unit", unit: p, unitDisplay: "long" }).formatToParts(2).filter((x) => x.type === "unit").map((x) => x.value).join("");
      const short = new Intl.NumberFormat(locale, { style: "unit", unit: p, unitDisplay: "short" }).formatToParts(2).filter((x) => x.type === "unit").map((x) => x.value).join("");
      input.setAttribute("aria-label", unit);
      if (i === 0) (this.labelEl as HTMLLabelElement).htmlFor = input.id;
      input.addEventListener("input", () => {
        input.value = input.value.replace(/\D+/g, "");
        this.#commit();
      });
      input.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        if (input.readOnly) return;
        input.value = String(Math.max(0, Number(input.value || 0) + (e.key === "ArrowUp" ? 1 : -1)));
        this.#commit();
      });
      this.#inputs.set(p, input);
      const suffix = el("span", { class: "ui-duration__unit" }, short);
      suffix.setAttribute("aria-hidden", "true");
      return el("span", { class: "ui-duration__part" }, input, suffix);
    });
    this.group.replaceChildren(...nodes);
  }

  #commit(): void {
    const filled = [...this.#inputs.values()].some((i) => i.value !== "");
    if (!filled) return this.commit(undefined);
    let seconds = 0;
    for (const [p, input] of this.#inputs) seconds += Number(input.value || 0) * SECONDS[p];
    const { min, max } = this.#opts;
    if (typeof min === "number") seconds = Math.max(min, seconds);
    if (typeof max === "number") seconds = Math.min(max, seconds);
    this.commit(durationValue(seconds, this.#iso, this.#opts.unit));
    for (const input of this.#inputs.values()) input.setAttribute("aria-valuenow", input.value || "0");
  }

  protected show(value: unknown): void {
    this.#build();
    // While typing, the parts stay as typed; they are carried over when focus leaves.
    if (this.group.contains(document.activeElement) && durationOf(value, this.#iso, this.#opts.unit) !== null) return;
    this.#fill(value);
  }

  #fill(value: unknown): void {
    const seconds = durationOf(value, this.#iso, this.#opts.unit);
    const split = seconds === null ? null : splitDuration(seconds, this.#parts);
    for (const [p, input] of this.#inputs) {
      const text = split ? String(split[p]) : "";
      if (input.value !== text) input.value = text;
      input.setAttribute("aria-valuenow", text || "0");
      input.setAttribute("aria-valuemin", "0");
    }
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    for (const input of this.#inputs.values()) input.readOnly = locked;
  }
}

if (!customElements.get("ui-duration")) customElements.define("ui-duration", UiDuration);
