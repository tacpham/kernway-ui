/**
 * Timelines (components.md 10.2), DOM-free: events grouped by the day they happened on in a time
 * zone, newest first unless asked otherwise, and a day's distance from today ("today", "yesterday").
 */
export interface UiTimelineItem {
  /** When: an ISO date-time with its offset ("2026-12-04T14:05:00Z"), or a date ("2026-12-04"). */
  at: string;
  title: string;
  text?: string;
  /** Who did it. */
  by?: string;
  tone?: "info" | "success" | "warning" | "danger";
}

export interface UiTimelineDay {
  /** YYYY-MM-DD in the time zone. */
  day: string;
  items: UiTimelineItem[];
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export const isDateOnly = (at: string): boolean => DATE_ONLY.test(at);

/** The calendar day of `at` in `timeZone` (a bare date is its own day). */
export function dayOf(at: string, timeZone?: string): string {
  if (isDateOnly(at)) return at;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(at));
  const get = (type: string): string => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** A sortable instant: a bare date counts as the start of its day in UTC. */
const instant = (at: string): number => Date.parse(isDateOnly(at) ? `${at}T00:00:00Z` : at);

/** Events grouped by day, days and the events in them newest first (or oldest first with `asc`). */
export function groupByDay(items: readonly UiTimelineItem[], timeZone?: string, asc = false): UiTimelineDay[] {
  const sign = asc ? 1 : -1;
  const sorted = items.filter((i) => !Number.isNaN(instant(i.at))).sort((a, b) => sign * (instant(a.at) - instant(b.at)));
  const days: UiTimelineDay[] = [];
  for (const item of sorted) {
    const day = dayOf(item.at, timeZone);
    const last = days.at(-1);
    if (last?.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return days;
}

/** Whole days from `today` to `day` (both YYYY-MM-DD): -1 is yesterday. */
export function daysFrom(today: string, day: string): number {
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}
