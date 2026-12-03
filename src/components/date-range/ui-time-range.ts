/**
 * <ui-time-range path="/openingHours">: from/to times of one day (components.md 4.2), such as opening
 * hours or a shift. The default for an object with `x-ui-range` and `"format": "time"`.
 * - Two native time controls (the platform's 12/24-hour display and keyboard); the value is
 *   `{ "from": "09:00", "to": "17:30" }`, the same text a time field stores, with no time zone.
 * - `to` cannot be picked before `from`, both within `x-ui-range.min` / `max` ("06:00").
 * - `"overnight": true` lets the range run past midnight (22:00 to 06:00): the controls then allow
 *   any order and "next day" is shown after `to` when it is earlier than `from`.
 * The validator checks the same rules (conformance/range.json).
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";

interface UiTimeRules {
  min?: string;
  max?: string;
  overnight?: boolean;
}

/** The value as the two ends; anything that is not a range shows as empty. */
function ends(v: unknown): { from: string; to: string } {
  const r = v !== null && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const s = (x: unknown): string => (typeof x === "string" ? x : "");
  return { from: s(r["from"]), to: s(r["to"]) };
}

export class UiTimeRange extends UiFieldElement {
  protected group!: HTMLElement;
  #from!: HTMLInputElement;
  #to!: HTMLInputElement;
  #next!: HTMLElement;

  protected get control(): HTMLElement {
    return this.group;
  }

  get #rules(): UiTimeRules {
    const r = (this.field?.schema?.["x-ui-range"] ?? {}) as Record<string, unknown>;
    const out: UiTimeRules = {};
    if (typeof r["min"] === "string") out.min = r["min"];
    if (typeof r["max"] === "string") out.max = r["max"];
    if (r["overnight"] === true) out.overnight = true;
    return out;
  }

  protected build(): void {
    const locale = this.locale;
    const end = (key: "from" | "to"): HTMLInputElement => {
      const input = el("input", { type: "time", class: "ui-control ui-date-range__input", id: `${this.id_}-${key}` });
      input.setAttribute("aria-label", t(locale, `ui.range.${key}`));
      input.addEventListener("input", () => this.#commit());
      return input;
    };
    this.#from = end("from");
    this.#to = end("to");
    const dash = el("span", { class: "ui-date-range__dash" }, "–");
    dash.setAttribute("aria-hidden", "true");
    this.#next = el("span", { class: "ui-time-range__next", id: `${this.id_}-next`, hidden: true }, t(locale, "ui.range.nextDay"));
    this.#to.setAttribute("aria-describedby", this.#next.id);
    this.group = el("div", { class: "ui-date-range__ends" }, this.#from, dash, this.#to, this.#next);
    this.group.setAttribute("role", "group");
    this.group.setAttribute("aria-labelledby", this.labelEl.id);
    (this.labelEl as HTMLLabelElement).htmlFor = this.#from.id;
    this.append(this.labelEl, this.group, this.hintEl, this.errorEl);
  }

  #commit(): void {
    const from = this.#from.value;
    const to = this.#to.value;
    this.#limit();
    this.commit(from === "" && to === "" ? undefined : { ...(from ? { from } : {}), ...(to ? { to } : {}) });
  }

  /** Keeps a wrong order from being picked, and marks a `to` that falls on the next day. */
  #limit(): void {
    const r = this.#rules;
    const from = this.#from.value;
    const to = this.#to.value;
    this.#from.min = r.min ?? "";
    this.#to.max = r.max ?? "";
    this.#from.max = (!r.overnight && to) || r.max || "";
    this.#to.min = (!r.overnight && from) || r.min || "";
    this.#next.hidden = !(r.overnight && from && to && to < from);
  }

  protected show(value: unknown): void {
    const { from, to } = ends(value);
    if (this.#from.value !== from) this.#from.value = from;
    if (this.#to.value !== to) this.#to.value = to;
    this.#limit();
  }

  protected lock(locked: boolean): void {
    this.#from.readOnly = locked;
    this.#to.readOnly = locked;
  }
}

if (!customElements.get("ui-time-range")) customElements.define("ui-time-range", UiTimeRange);
