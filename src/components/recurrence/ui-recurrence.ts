/**
 * <ui-recurrence path="/repeat">: how a thing repeats (components.md 12.1), stored as an RFC 5545
 * RRULE string ("FREQ=WEEKLY;BYDAY=MO,WE;COUNT=10"); "Does not repeat" is no value. Repeat (daily,
 * weekly, monthly, yearly) every n; weekly on chosen weekdays (toggle buttons); monthly or yearly on
 * a day of the month (or its last day) or on the first … last weekday; ends never, after n times or
 * on a date. The rule is said in words below it ("Every 2 weeks on Monday and Wednesday, 10 times"),
 * read out as it changes. A stored rule richer than these controls (made elsewhere) is kept, and said,
 * until a control here is changed.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { describeRRule, monthName, ordinal, weekdayName } from "./describe.ts";
import { formatRRule, parseRRule, UI_WEEKDAYS, type UiFreq, type UiRRule, type UiWeekday } from "./rrule.ts";

/** Whether the controls here can show `rule` exactly. */
function editable(r: UiRRule): boolean {
  const ordinals = (r.byDay ?? []).filter((d) => d.n !== undefined);
  const plain = (r.byDay ?? []).filter((d) => d.n === undefined);
  const md = r.byMonthDay ?? [];
  if (r.freq === "DAILY") return !r.byDay && !r.byMonthDay && !r.byMonth;
  if (r.freq === "WEEKLY") return !ordinals.length && !r.byMonthDay && !r.byMonth;
  const inMonth = !plain.length && md.length + ordinals.length <= 1 && (md[0] === undefined || md[0] > 0 || md[0] === -1) && (ordinals[0]?.n === undefined || (ordinals[0].n >= 1 && ordinals[0].n <= 4) || ordinals[0].n === -1);
  if (r.freq === "MONTHLY") return inMonth && !r.byMonth;
  return inMonth && (r.byMonth?.length ?? 0) <= 1;
}

export class UiRecurrence extends UiFieldElement {
  protected group!: HTMLElement;
  #freq!: HTMLSelectElement;
  #interval!: HTMLInputElement;
  #unit!: HTMLElement;
  #days!: HTMLElement;
  #monthRow!: HTMLElement;
  #month!: HTMLSelectElement;
  #byDate!: HTMLInputElement;
  #byWeekday!: HTMLInputElement;
  #monthDay!: HTMLSelectElement;
  #nth!: HTMLSelectElement;
  #weekday!: HTMLSelectElement;
  #ends!: HTMLFieldSetElement;
  #endRadios: Record<"never" | "count" | "until", HTMLInputElement> = {} as never;
  #count!: HTMLInputElement;
  #until!: HTMLInputElement;
  #said!: HTMLElement;
  #note!: HTMLElement;
  #shown: string | undefined = "\0";
  /** A stored rule these controls cannot show: its details stay hidden until a control changes. */
  #custom = false;

  protected get control(): HTMLElement {
    return this.group;
  }

  protected build(): void {
    const locale = this.locale;
    const id = this.id_;
    const select = (label: string, options: [string, string][], cls = ""): HTMLSelectElement => {
      const s = el("select", { class: `ui-control ${cls}`.trim() }, ...options.map(([v, text]) => el("option", { value: v }, text)));
      s.setAttribute("aria-label", label);
      s.addEventListener("change", () => this.#commit());
      return s;
    };
    this.#freq = select(t(locale, "ui.recurrence.repeat"), [["", t(locale, "ui.recurrence.none")], ...(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const).map((f): [string, string] => [f, t(locale, `ui.recurrence.${f.toLowerCase()}`)])], "ui-recurrence__freq");
    this.#freq.id = `${id}-freq`;
    (this.labelEl as HTMLLabelElement).htmlFor = this.#freq.id;
    this.#interval = el("input", { class: "ui-control ui-recurrence__interval", type: "number", min: "1", step: "1", value: "1", inputMode: "numeric" });
    this.#interval.setAttribute("aria-label", t(locale, "ui.recurrence.interval"));
    this.#interval.addEventListener("input", () => this.#commit());
    this.#unit = el("span", { class: "ui-recurrence__unit" });
    const every = el("span", { class: "ui-recurrence__every" }, el("span", {}, t(locale, "ui.recurrence.interval")), this.#interval, this.#unit);
    // Weekdays: toggle buttons, Monday first.
    this.#days = el("div", { class: "ui-recurrence__days" });
    this.#days.setAttribute("role", "group");
    this.#days.setAttribute("aria-label", t(locale, "ui.recurrence.days"));
    for (const d of UI_WEEKDAYS) {
      const b = el("button", { class: "ui-recurrence__day", type: "button", "data-ui-day": d }, weekdayName(d, locale, "short"));
      b.setAttribute("aria-label", weekdayName(d, locale));
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => {
        const on = b.getAttribute("aria-pressed") === "true";
        // At least one day stays on.
        if (on && this.#days.querySelectorAll('[aria-pressed="true"]').length === 1) return;
        b.setAttribute("aria-pressed", String(!on));
        this.#commit();
      });
      this.#days.append(b);
    }
    // Monthly and yearly: a day of the month, or the nth weekday.
    this.#month = select(t(locale, "ui.recurrence.month"), Array.from({ length: 12 }, (_, i): [string, string] => [String(i + 1), monthName(i + 1, locale)]));
    const radio = (name: string, value: string, label: string): HTMLInputElement => {
      const r = el("input", { type: "radio", name, value, class: "ui-choice__input" });
      r.setAttribute("aria-label", label);
      r.addEventListener("change", () => this.#commit());
      return r;
    };
    this.#byDate = radio(`${id}-by`, "date", t(locale, "ui.recurrence.byDate"));
    this.#byWeekday = radio(`${id}-by`, "weekday", t(locale, "ui.recurrence.byWeekday"));
    this.#monthDay = select(t(locale, "ui.recurrence.byDate"), [...Array.from({ length: 31 }, (_, i): [string, string] => [String(i + 1), String(i + 1)]), ["-1", t(locale, "ui.recurrence.lastDay")]]);
    this.#nth = select(t(locale, "ui.recurrence.byWeekday"), [1, 2, 3, 4, -1].map((n): [string, string] => [String(n), ordinal(n, locale)]));
    this.#weekday = select(t(locale, "ui.recurrence.days"), UI_WEEKDAYS.map((d): [string, string] => [d, weekdayName(d, locale)]));
    const choose = (r: HTMLInputElement, ...ctl: HTMLElement[]): void => ctl.forEach((c) => c.addEventListener("focus", () => (r.checked = true)));
    choose(this.#byDate, this.#monthDay);
    choose(this.#byWeekday, this.#nth, this.#weekday);
    const line = (...kids: (Node | string)[]): HTMLElement => el("label", { class: "ui-choice ui-recurrence__line" }, ...kids);
    this.#monthRow = el(
      "div",
      { class: "ui-recurrence__month" },
      el("span", { class: "ui-recurrence__line ui-recurrence__in-month" }, this.#month),
      line(this.#byDate, el("span", {}, t(locale, "ui.recurrence.byDate")), this.#monthDay),
      line(this.#byWeekday, el("span", {}, t(locale, "ui.recurrence.byWeekday")), this.#nth, this.#weekday),
    );
    // Ends: never, after n, on a date.
    this.#ends = el("fieldset", { class: "ui-recurrence__ends" }, el("legend", {}, t(locale, "ui.recurrence.ends")));
    this.#count = el("input", { class: "ui-control ui-recurrence__count", type: "number", min: "1", step: "1", value: "10", inputMode: "numeric" });
    this.#count.setAttribute("aria-label", t(locale, "ui.recurrence.occurrences"));
    this.#until = el("input", { class: "ui-control", type: "date" });
    this.#until.setAttribute("aria-label", t(locale, "ui.recurrence.onDay"));
    for (const c of [this.#count, this.#until]) c.addEventListener("input", () => this.#commit());
    for (const [k, label, ...rest] of [["never", t(locale, "ui.recurrence.never")], ["count", t(locale, "ui.recurrence.after"), this.#count, el("span", {}, t(locale, "ui.recurrence.occurrences"))], ["until", t(locale, "ui.recurrence.onDay"), this.#until]] as [string, string, ...HTMLElement[]][]) {
      const r = radio(`${id}-end`, k, label);
      this.#endRadios[k as "never"] = r;
      for (const c of rest) if (c instanceof HTMLInputElement) choose(r, c);
      this.#ends.append(line(r, el("span", {}, label), ...rest));
    }
    this.#said = el("p", { class: "ui-recurrence__said" });
    this.#said.setAttribute("aria-live", "polite");
    this.#note = el("p", { class: "ui-recurrence__note", hidden: true });
    this.group = el("div", { class: "ui-recurrence__body" }, el("div", { class: "ui-recurrence__head" }, this.#freq, every), this.#days, this.#monthRow, this.#ends, this.#note, this.#said);
    this.group.setAttribute("role", "group");
    this.group.setAttribute("aria-labelledby", this.labelEl.id);
    this.frame(this.group);
    this.#layout(null);
  }

  /** The sections the frequency needs. */
  #layout(freq: UiFreq | null): void {
    const locale = this.locale;
    const unit = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" } as const;
    const n = Math.max(1, Number(this.#interval.value) || 1);
    this.#unit.textContent = freq ? new Intl.NumberFormat(locale, { style: "unit", unit: unit[freq], unitDisplay: "long" }).formatToParts(n).filter((p) => p.type === "unit").map((p) => p.value).join("") : "";
    (this.#interval.parentElement as HTMLElement).hidden = !freq;
    this.#days.hidden = freq !== "WEEKLY" || this.#custom;
    this.#monthRow.hidden = (freq !== "MONTHLY" && freq !== "YEARLY") || this.#custom;
    (this.#month.parentElement as HTMLElement).hidden = freq !== "YEARLY";
    this.#ends.hidden = !freq;
  }

  /** The rule the controls say (null: does not repeat). */
  #rule(): UiRRule | null {
    const freq = (this.#freq.value || null) as UiFreq | null;
    if (!freq) return null;
    const rule: UiRRule = { freq, interval: Math.max(1, Math.floor(Number(this.#interval.value) || 1)) };
    if (freq === "WEEKLY") rule.byDay = [...this.#days.querySelectorAll<HTMLElement>('[aria-pressed="true"]')].map((b) => ({ day: b.dataset["uiDay"] as UiWeekday }));
    if (freq === "MONTHLY" || freq === "YEARLY") {
      if (this.#byWeekday.checked) rule.byDay = [{ day: this.#weekday.value as UiWeekday, n: Number(this.#nth.value) || 1 }];
      else rule.byMonthDay = [Number(this.#monthDay.value)];
      if (freq === "YEARLY") rule.byMonth = [Number(this.#month.value)];
    }
    if (this.#endRadios.count.checked) rule.count = Math.max(1, Math.floor(Number(this.#count.value) || 1));
    if (this.#endRadios.until.checked && this.#until.value) rule.until = this.#until.value;
    return rule;
  }

  #commit(): void {
    this.#custom = false;
    const rule = this.#rule();
    this.#layout(rule?.freq ?? null);
    const text = rule ? formatRRule(rule) : undefined;
    this.#shown = text;
    this.#note.hidden = true;
    this.#say(rule);
    this.commit(text);
  }

  #say(rule: UiRRule | null): void {
    this.#said.textContent = rule ? describeRRule(rule, this.locale) : "";
    this.#said.hidden = !rule;
  }

  protected show(value: unknown): void {
    const text = typeof value === "string" && value.trim() ? value.trim() : undefined;
    if (text === this.#shown) return;
    this.#shown = text;
    const locale = this.locale;
    const rule = text ? parseRRule(text) : null;
    // Sensible starting points for the controls a rule leaves out: today.
    const today = new Date();
    const todayDay = UI_WEEKDAYS[(today.getDay() + 6) % 7]!;
    this.#freq.value = rule?.freq ?? "";
    this.#interval.value = String(rule?.interval ?? 1);
    const days = new Set((rule?.byDay ?? []).filter((d) => d.n === undefined).map((d) => d.day));
    if (!days.size) days.add(todayDay);
    for (const b of this.#days.querySelectorAll<HTMLElement>("button")) b.setAttribute("aria-pressed", String(days.has(b.dataset["uiDay"] as UiWeekday)));
    const nth = rule?.byDay?.find((d) => d.n !== undefined);
    this.#byWeekday.checked = !!nth;
    this.#byDate.checked = !nth;
    this.#monthDay.value = String(rule?.byMonthDay?.[0] ?? today.getDate());
    if (!this.#monthDay.value) this.#monthDay.value = "1";
    this.#nth.value = String(nth?.n ?? 1);
    if (!this.#nth.value) this.#nth.value = "1";
    this.#weekday.value = nth?.day ?? todayDay;
    this.#month.value = String(rule?.byMonth?.[0] ?? today.getMonth() + 1);
    const end = rule?.count !== undefined ? "count" : rule?.until ? "until" : "never";
    this.#endRadios[end].checked = true;
    if (rule?.count !== undefined) this.#count.value = String(rule.count);
    this.#until.value = rule?.until?.slice(0, 10) ?? "";
    const odd = !!text && (!rule || !editable(rule));
    this.#custom = odd;
    this.#layout(rule?.freq ?? null);
    this.#say(rule);
    // The note says it in words already.
    if (odd) this.#said.hidden = true;
    this.#note.hidden = !odd;
    if (odd) this.#note.textContent = rule ? t(locale, "ui.recurrence.custom", { text: describeRRule(rule, locale) }) : t(locale, "ui.recurrence.unreadable", { text });
  }

  protected lock(locked: boolean): void {
    for (const c of this.group.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>("input, select, button")) c.disabled = locked;
  }
}

if (!customElements.get("ui-recurrence")) customElements.define("ui-recurrence", UiRecurrence);
