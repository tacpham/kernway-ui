/**
 * Periods (components.md 4.4), DOM-free: a month, a quarter, a year or an ISO week.
 * - One period is stored as its ISO code: "2026-12", "2026-Q4", "2026", "2026-W49".
 * - A range of periods is stored as ui-date-range stores dates, half-open:
 *   January to March 2026 is `{ "from": "2026-01-01", "to": "2026-04-01" }`, so the server filters a
 *   range of months the way it filters a range of days.
 * The picker shows a page of periods at a time: the months or quarters of a year, 12 years, or the
 * weeks that touch a month.
 */
import { addMonths, dayNumber, dayString, isoWeek, isoWeekStart, monthWeeks } from "../calendar/calendar-model.ts";

export type UiPeriodKind = "month" | "quarter" | "year" | "week";

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");
const PATTERN: Record<UiPeriodKind, RegExp> = {
  month: /^(\d{4})-(\d{2})$/,
  quarter: /^(\d{4})-Q([1-4])$/,
  year: /^(\d{4})$/,
  week: /^(\d{4})-W(\d{2})$/,
};

export function isPeriod(kind: UiPeriodKind, code: unknown): code is string {
  if (typeof code !== "string") return false;
  const m = PATTERN[kind].exec(code);
  if (!m) return false;
  if (kind === "month") return Number(m[2]) >= 1 && Number(m[2]) <= 12;
  if (kind === "week") return Number(m[2]) >= 1 && isoWeek(isoWeekStart(Number(m[1]), Number(m[2]))).week === Number(m[2]);
  return true;
}

/** The period of `kind` holding day `d`. */
export function periodOf(kind: UiPeriodKind, d: string): string {
  const y = d.slice(0, 4);
  const m = Number(d.slice(5, 7));
  switch (kind) {
    case "month":
      return d.slice(0, 7);
    case "quarter":
      return `${y}-Q${Math.ceil(m / 3)}`;
    case "year":
      return y;
    case "week": {
      const w = isoWeek(d);
      return `${pad(w.year, 4)}-W${pad(w.week)}`;
    }
  }
}

/** The first day of a period. */
export function periodStart(kind: UiPeriodKind, code: string): string {
  const m = PATTERN[kind].exec(code)!;
  const y = Number(m[1]);
  switch (kind) {
    case "month":
      return `${code}-01`;
    case "quarter":
      return `${pad(y, 4)}-${pad((Number(m[2]) - 1) * 3 + 1)}-01`;
    case "year":
      return `${code}-01-01`;
    case "week":
      return isoWeekStart(y, Number(m[2]));
  }
}

/** The first day after a period. */
export function periodEnd(kind: UiPeriodKind, code: string): string {
  const start = periodStart(kind, code);
  if (kind === "week") return dayString(dayNumber(start) + 7);
  return addMonths(start, kind === "month" ? 1 : kind === "quarter" ? 3 : 12);
}

/** The period `n` periods away. */
export function stepPeriod(kind: UiPeriodKind, code: string, n: number): string {
  const start = periodStart(kind, code);
  if (kind === "week") return periodOf("week", dayString(dayNumber(start) + 7 * n));
  return periodOf(kind, addMonths(start, n * (kind === "month" ? 1 : kind === "quarter" ? 3 : 12)));
}

/** A period as people read it in `locale`: "December 2026", "Q4 2026", "2026", "W49 2026". */
export function periodLabel(kind: UiPeriodKind, code: string, locale: string, style: "long" | "short" = "long"): string {
  const m = PATTERN[kind].exec(code);
  if (!m) return code;
  const y = new Intl.NumberFormat(locale, { useGrouping: false }).format(Number(m[1]));
  switch (kind) {
    case "month":
      return new Intl.DateTimeFormat(locale, { month: style, year: "numeric", timeZone: "UTC" }).format(new Date(`${code}-15T12:00:00Z`));
    case "quarter":
      return `Q${m[2]} ${y}`;
    case "year":
      return y;
    case "week":
      return `W${m[2]} ${y}`;
  }
}

/** A page of the picker: a key for it, its title, and its periods in rows. */
export interface UiPeriodPage {
  key: string;
  rows: string[][];
}

/** The page holding `code`: a year of months (4×3) or quarters (1×4), 12 years (4×3), a month of weeks. */
export function periodPage(kind: UiPeriodKind, code: string): UiPeriodPage {
  const start = periodStart(kind, code);
  const y = Number(start.slice(0, 4));
  const rows = (items: string[], cols: number): string[][] => Array.from({ length: Math.ceil(items.length / cols) }, (_, i) => items.slice(i * cols, i * cols + cols));
  switch (kind) {
    case "month":
      return { key: pad(y, 4), rows: rows(Array.from({ length: 12 }, (_, i) => `${pad(y, 4)}-${pad(i + 1)}`), 3) };
    case "quarter":
      return { key: pad(y, 4), rows: rows([1, 2, 3, 4].map((q) => `${pad(y, 4)}-Q${q}`), 4) };
    case "year": {
      const first = y - (((y % 12) + 12) % 12);
      return { key: pad(first, 4), rows: rows(Array.from({ length: 12 }, (_, i) => pad(first + i, 4)), 3) };
    }
    case "week": {
      // The month of the week's Thursday, as ISO counts a week in the year of its Thursday.
      const month = dayString(dayNumber(start) + 3).slice(0, 7);
      // Each week on one page: the month of its Thursday (so W53 2026 is December's, not January's).
      const weeks = monthWeeks(`${month}-01`, 1).filter((w) => w[3]!.startsWith(month));
      return { key: month, rows: weeks.map((w) => [periodOf("week", w[0]!)]) };
    }
  }
}

/** The page before or after (`n` = -1 / 1). */
export function stepPage(kind: UiPeriodKind, page: UiPeriodPage, n: number): UiPeriodPage {
  const first = page.rows[0]![0]!;
  if (kind === "week") return periodPage(kind, periodOf("week", addMonths(`${page.key}-01`, n).slice(0, 8) + "15"));
  return periodPage(kind, stepPeriod(kind, first, n * (kind === "year" ? 12 : kind === "month" ? 12 : 4)));
}

/** A `min` / `max` given as a period code or a date → a date (`max`: the period's last day). */
export function limitDay(kind: UiPeriodKind, x: unknown, end: "min" | "max"): string | undefined {
  if (isPeriod(kind, x)) return end === "min" ? periodStart(kind, x) : dayString(dayNumber(periodEnd(kind, x)) - 1);
  return typeof x === "string" && /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10) : undefined;
}

/** Whether a period lies inside [min, max] (dates). */
export function periodAllowed(kind: UiPeriodKind, code: string, min?: string, max?: string): boolean {
  return !(min && periodStart(kind, code) < min) && !(max && dayString(dayNumber(periodEnd(kind, code)) - 1) > max);
}

/** A range of periods (both ends included) → the stored half-open dates. */
export function periodRangeValue(kind: UiPeriodKind, from: string, to: string): { from: string; to: string } {
  const [a, b] = [from, to].sort((x, y) => (periodStart(kind, x) < periodStart(kind, y) ? -1 : 1)) as [string, string];
  return { from: periodStart(kind, a), to: periodEnd(kind, b) };
}

/** Stored half-open dates → the first and last periods. */
export function periodRangeOf(kind: UiPeriodKind, v: unknown): { from?: string; to?: string } {
  if (!v || typeof v !== "object") return {};
  const { from, to } = v as { from?: unknown; to?: unknown };
  const day = (x: unknown): string | undefined => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10) : undefined);
  const out: { from?: string; to?: string } = {};
  const f = day(from);
  const t = day(to);
  if (f) out.from = periodOf(kind, f);
  if (t) out.to = periodOf(kind, dayString(dayNumber(t) - 1));
  return out;
}
