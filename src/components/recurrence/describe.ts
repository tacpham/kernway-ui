/**
 * A recurrence rule in words (components.md 12.1): "Every 2 weeks on Monday and Wednesday, 10
 * times", "Every month on the last Friday, until March 31, 2027". DOM-free.
 */
import { t } from "../../dom/i18n.ts";
import { UI_WEEKDAYS, type UiRRule, type UiWeekday } from "./rrule.ts";

const UNIT = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" } as const;

/** A weekday's name in `locale` ("Monday"); `style` short gives "Mon". */
export function weekdayName(day: UiWeekday, locale: string, style: "long" | "short" = "long"): string {
  // 2024-01-01 was a Monday.
  return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: "UTC" }).format(Date.UTC(2024, 0, 1 + UI_WEEKDAYS.indexOf(day)));
}

/** A month's name in `locale` (1 → "January"). */
export function monthName(month: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(Date.UTC(2024, month - 1, 1));
}

/** "first", "second", "third", "fourth", "fifth", "last", "second to last"… */
export function ordinal(n: number, locale: string): string {
  return t(locale, `ui.recurrence.nth.${n}`);
}

const list = (items: string[], locale: string): string => new Intl.ListFormat(locale, { type: "conjunction" }).format(items);

export function describeRRule(rule: UiRRule, locale: string): string {
  const n = rule.interval;
  let text = n === 1 ? t(locale, `ui.recurrence.every.${rule.freq.toLowerCase()}`) : t(locale, "ui.recurrence.everyN", { span: new Intl.NumberFormat(locale, { style: "unit", unit: UNIT[rule.freq], unitDisplay: "long" }).format(n) });
  const days = (rule.byDay ?? []).filter((d) => d.n === undefined).map((d) => weekdayName(d.day, locale));
  const nth = (rule.byDay ?? []).filter((d) => d.n !== undefined).map((d) => t(locale, "ui.recurrence.theNth", { nth: ordinal(d.n!, locale), day: weekdayName(d.day, locale) }));
  const monthDays = (rule.byMonthDay ?? []).map((d) => (d === -1 ? t(locale, "ui.recurrence.lastDay") : d < 0 ? t(locale, "ui.recurrence.dayFromEnd", { n: -d - 1 }) : String(d)));
  const months = (rule.byMonth ?? []).map((m) => monthName(m, locale));
  if (days.length) text += ` ${t(locale, "ui.recurrence.onDays", { days: list(days, locale) })}`;
  if (rule.freq === "YEARLY" && months.length && monthDays.length && !nth.length && monthDays.every((d) => /^\d+$/.test(d)) && months.length === 1) {
    const date = new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", timeZone: "UTC" }).format(Date.UTC(2024, rule.byMonth![0]! - 1, rule.byMonthDay![0]!));
    text += ` ${t(locale, "ui.recurrence.onDate", { date })}`;
  } else {
    const counted = monthDays.filter((d) => /^\d+$/.test(d));
    const fromEnd = monthDays.filter((d) => !/^\d+$/.test(d));
    if (counted.length) text += ` ${t(locale, "ui.recurrence.onMonthDays", { days: list(counted, locale) })}`;
    if (fromEnd.length) text += ` ${t(locale, counted.length ? "ui.recurrence.andOn" : "ui.recurrence.on", { what: list(fromEnd, locale) })}`;
    if (nth.length) text += ` ${t(locale, "ui.recurrence.on", { what: list(nth, locale) })}`;
    if (months.length) text += ` ${t(locale, "ui.recurrence.inMonths", { months: list(months, locale) })}`;
  }
  if (rule.count === 1) text += t(locale, "ui.recurrence.once");
  else if (rule.count !== undefined) text += t(locale, "ui.recurrence.times", { n: new Intl.NumberFormat(locale).format(rule.count) });
  if (rule.until) {
    const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(Date.parse(`${rule.until.slice(0, 10)}T00:00:00Z`));
    text += t(locale, "ui.recurrence.until", { date });
  }
  return text;
}
