/**
 * A month on screen, with no DOM (components.md 4): the weeks of a month starting on the locale's
 * first day, ISO week numbers, the keyboard moves of the WAI-ARIA date grid, and which days can be
 * chosen. Days are "YYYY-MM-DD" strings, counted at UTC noon so no clock change can move them.
 */
const DAY = 86_400_000;
const pad = (n: number, w = 2): string => String(n).padStart(w, "0");
export const dayNumber = (d: string): number => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / DAY;
export const dayString = (n: number): string => new Date(n * DAY).toISOString().slice(0, 10);
export const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
/** 1 = Monday … 7 = Sunday. */
export const weekday = (d: string): number => ((new Date(dayNumber(d) * DAY).getUTCDay() + 6) % 7) + 1;

/** "2026-12-15" → "2026-12-01". */
export const monthOf = (d: string): string => `${d.slice(0, 7)}-01`;

/** The first day of the month `n` months from `month` (a day of it). */
export function addMonths(month: string, n: number): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + n;
  return `${pad(y + Math.floor(m / 12), 4)}-${pad((((m % 12) + 12) % 12) + 1)}-01`;
}

/** `d` moved by `n` months, kept in the target month (Jan 31 + 1 month = Feb 28/29). */
export function shiftMonths(d: string, n: number): string {
  const first = addMonths(d, n);
  const last = dayString(dayNumber(addMonths(first, 1)) - 1);
  return `${first.slice(0, 8)}${pad(Math.min(Number(d.slice(8, 10)), Number(last.slice(8, 10))))}`;
}

/** The locale's first day of the week (1 = Monday … 7 = Sunday). */
export function weekStartOf(locale: string): number {
  try {
    const l = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    return l.getWeekInfo?.().firstDay ?? l.weekInfo?.firstDay ?? 1;
  } catch {
    return 1;
  }
}

/** ISO 8601 week number and its year: "2026-12-31" → { year: 2026, week: 53 }. */
export function isoWeek(d: string): { year: number; week: number } {
  const n = dayNumber(d);
  const thursday = n - weekday(d) + 4;
  const year = Number(dayString(thursday).slice(0, 4));
  return { year, week: Math.floor((thursday - dayNumber(`${pad(year, 4)}-01-01`)) / 7) + 1 };
}

/** The Monday of ISO week `week` of `year`. */
export function isoWeekStart(year: number, week: number): string {
  const jan4 = `${pad(year, 4)}-01-04`;
  return dayString(dayNumber(jan4) - weekday(jan4) + 1 + (week - 1) * 7);
}

/** The 6 weeks shown for `month`: each a row of 7 days starting on `weekStart`. */
export function monthWeeks(month: string, weekStart = 1): string[][] {
  const first = monthOf(month);
  const back = (weekday(first) - weekStart + 7) % 7;
  const start = dayNumber(first) - back;
  return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, i) => dayString(start + w * 7 + i)));
}

export interface UiDayRules {
  min?: string;
  max?: string;
  /** true for a day that cannot be chosen (a holiday). */
  blocked?: (day: string) => boolean;
}

export function dayAllowed(d: string, r: UiDayRules): boolean {
  return !(r.min && d < r.min) && !(r.max && d > r.max) && !r.blocked?.(d);
}

/**
 * Where a key moves the keyboard day: arrows a day or a week (Left/Right swap in RTL), Home/End
 * the start and end of the week, PageUp/PageDown a month, with Shift a year. null: not a move.
 */
export function moveDay(d: string, key: string, o: { shift?: boolean; rtl?: boolean; weekStart?: number } = {}): string | null {
  const n = dayNumber(d);
  const ws = o.weekStart ?? 1;
  switch (key) {
    case "ArrowLeft":
      return dayString(n + (o.rtl ? 1 : -1));
    case "ArrowRight":
      return dayString(n + (o.rtl ? -1 : 1));
    case "ArrowUp":
      return dayString(n - 7);
    case "ArrowDown":
      return dayString(n + 7);
    case "Home":
      return dayString(n - ((weekday(d) - ws + 7) % 7));
    case "End":
      return dayString(n + 6 - ((weekday(d) - ws + 7) % 7));
    case "PageUp":
      return shiftMonths(d, o.shift ? -12 : -1);
    case "PageDown":
      return shiftMonths(d, o.shift ? 12 : 1);
    default:
      return null;
  }
}
