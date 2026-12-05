/**
 * <ui-week-hours path="/schedule">: working hours over a week (components.md 1.3). A row per day,
 * Monday to Sunday: a switch (open that day) and the times it starts and ends. The value is an array
 * `[{ day: 1–7, enabled, start: "HH:MM", end: "HH:MM" }]` (week-hours-model.ts).
 *
 * - "Same as Monday" gives every day Monday's switch and times.
 * - `x-ui-options.reference`: hours to compare with (an array like the value, or `{ "$field": "/path" }`
 *   of the form): "Same as business hours" (`referenceLabel`, a text key) copies them, and a day that
 *   differs is outlined in the danger colour and says so.
 * - A day that ends before it starts is marked invalid.
 * - `start` / `end`: the times of a day not in the value (default 09:00 and 17:00).
 */
import { effect, type UiCleanup } from "../../core/signal.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { el, uid, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { getAt } from "../../schema/pointer.ts";
import { backwards, differs, sameAs, weekOf, type UiDayHours } from "./week-hours-model.ts";

interface UiWeekHoursOptions {
  reference?: unknown;
  referenceLabel?: string;
  start?: string;
  end?: string;
}

interface Row {
  row: HTMLElement;
  open: HTMLInputElement;
  start: HTMLInputElement;
  end: HTMLInputElement;
  note: HTMLElement;
}

export class UiWeekHours extends UiFieldElement {
  #group!: HTMLElement;
  #rows: Row[] = [];
  #first!: HTMLButtonElement;
  #ref!: HTMLButtonElement;
  #week: UiDayHours[] = weekOf(undefined);
  #reference: UiDayHours[] | null = null;
  #locked = false;

  protected get control(): HTMLElement {
    return this.#group;
  }

  get #options(): UiWeekHoursOptions {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as UiWeekHoursOptions;
  }

  protected build(): void {
    const id = uid("ui-week-hours");
    this.#group = el("div", { class: "ui-week-hours__days" });
    this.#group.setAttribute("role", "group");
    this.#group.setAttribute("aria-labelledby", `${this.id_}-label`);
    this.#rows = Array.from({ length: 7 }, (_, i) => {
      const name = el("span", { class: "ui-week-hours__day", id: `${id}-${i}` });
      const open = el("input", { type: "checkbox", class: "ui-choice__input ui-switch__input" });
      open.setAttribute("role", "switch");
      open.setAttribute("aria-labelledby", name.id);
      const start = el("input", { type: "time", class: "ui-control ui-week-hours__time", step: "300" });
      const end = el("input", { type: "time", class: "ui-control ui-week-hours__time", step: "300" });
      const dash = el("span", { class: "ui-week-hours__dash" }, "–");
      dash.setAttribute("aria-hidden", "true");
      const note = el("span", { class: "ui-week-hours__note", id: `${id}-${i}-note` });
      const row = el("div", { class: "ui-week-hours__row", "data-day": String(i + 1) }, el("label", { class: "ui-week-hours__open" }, open, name), start, dash, end, note);
      const change = (): void => {
        const d = this.#week[i]!;
        this.#set(this.#week.map((x) => (x === d ? { ...d, enabled: open.checked, start: start.value || d.start, end: end.value || d.end } : x)));
      };
      open.addEventListener("change", change);
      start.addEventListener("change", change);
      end.addEventListener("change", change);
      return { row, open, start, end, note };
    });
    this.#group.append(...this.#rows.map((r) => r.row));
    this.#first = el("button", { type: "button", class: "ui-button ui-week-hours__same", "data-ui-quiet": "" });
    this.#first.addEventListener("click", () => this.#set(sameAs(this.#week, this.#week[0]!)));
    this.#ref = el("button", { type: "button", class: "ui-button ui-week-hours__same", "data-ui-quiet": "", hidden: true });
    this.#ref.addEventListener("click", () => {
      if (this.#reference) this.#set(this.#reference.map((d) => ({ ...d })));
    });
    const box = el("div", { class: "ui-week-hours" }, this.#group, el("div", { class: "ui-week-hours__buttons" }, this.#first, this.#ref));
    this.frame(box);
  }

  protected override bound(form: UiForm, field: UiField): UiCleanup[] {
    // The reference may be another field of the form: followed as it changes.
    return [
      effect(() => {
        const r = this.#options.reference;
        const at = r && typeof r === "object" && !Array.isArray(r) ? (r as { $field?: string }).$field : undefined;
        const source = at ? getAt(form.value.value, at.startsWith("/") ? at : `/${at}`) : r;
        this.#reference = Array.isArray(source) ? weekOf(source) : null;
        this.show(field.value.peek());
      }),
    ];
  }

  #set(week: UiDayHours[]): void {
    this.#week = week;
    this.commit(week);
    this.field?.touch();
    this.#draw();
  }

  protected show(value: unknown): void {
    const o = this.#options;
    this.#week = weekOf(value, o.start, o.end);
    this.#draw();
  }

  #draw(): void {
    const locale = this.locale;
    const day = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
    const ref = this.#reference;
    const refName = t(locale, this.#options.referenceLabel ?? "ui.weekHours.reference");
    this.#rows.forEach((r, i) => {
      const d = this.#week[i]!;
      // 2024-01-01 was a Monday.
      r.row.querySelector(".ui-week-hours__day")!.textContent = day.format(Date.UTC(2024, 0, 1 + i));
      r.open.checked = d.enabled;
      r.start.value = d.start;
      r.end.value = d.end;
      for (const input of [r.open, r.start, r.end]) input.disabled = this.#locked;
      r.start.disabled ||= !d.enabled;
      r.end.disabled ||= !d.enabled;
      const name = day.format(Date.UTC(2024, 0, 1 + i));
      r.start.setAttribute("aria-label", t(locale, "ui.weekHours.start", { day: name }));
      r.end.setAttribute("aria-label", t(locale, "ui.weekHours.end", { day: name }));
      const wrong = backwards(d);
      const other = differs(d, ref?.[i]);
      r.row.toggleAttribute("data-ui-differs", other);
      if (wrong) r.end.setAttribute("aria-invalid", "true");
      else r.end.removeAttribute("aria-invalid");
      r.note.textContent = wrong ? t(locale, "ui.weekHours.backwards") : other ? t(locale, "ui.weekHours.differs", { reference: refName }) : "";
      for (const input of [r.open, r.start, r.end]) {
        if (r.note.textContent) input.setAttribute("aria-describedby", r.note.id);
        else input.removeAttribute("aria-describedby");
      }
    });
    this.#first.textContent = t(locale, "ui.weekHours.sameAs", { day: day.format(Date.UTC(2024, 0, 1)) });
    this.#first.disabled = this.#locked;
    this.#ref.hidden = !ref;
    this.#ref.disabled = this.#locked;
    this.#ref.textContent = t(locale, "ui.weekHours.sameAs", { day: refName });
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.#draw();
  }
}

if (!customElements.get("ui-week-hours")) customElements.define("ui-week-hours", UiWeekHours);
