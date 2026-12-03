/**
 * Date ranges (components.md 4.2, acceptance C4), DOM-free.
 * - What people pick and read has both ends included: "Dec 1 to Dec 5" (`UiDayRange` of dates).
 * - What is stored and sent is half-open, `to` excluded (the conformance suite's rule):
 *   dates `{ from: "2026-12-01", to: "2026-12-06" }`, or for `datetime-range` instants in UTC, from
 *   00:00 of `from` to 00:00 of the day after `to` in the display time zone. A record at
 *   23:59:59.5 on Dec 5 is inside. `toValue` / `fromValue` convert; the validator checks the value.
 * - Presets are computed in the display time zone, from "now".
 */
import { localToUtc, utcToLocal } from "../date/date-format.ts";

export interface UiDayRange {
  from?: string;
  to?: string;
}

export interface UiRangeRules {
  min?: string;
  max?: string;
  maxSpanDays?: number;
  openEnded?: boolean;
}

export const UI_RANGE_PRESETS = ["today", "yesterday", "last7", "last30", "thisWeek", "thisMonth", "lastMonth", "thisQuarter", "thisYear"] as const;
export type UiRangePreset = (typeof UI_RANGE_PRESETS)[number];

const DAY = 86_400_000;
/** Calendar arithmetic on date strings (UTC noon: no clock change can move the day). */
const toDays = (d: string): number => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / DAY;
const fromDays = (n: number): string => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (d: string, n: number): string => fromDays(toDays(d) + n);
const ymd = (y: number, m: number, d: number): string => fromDays(Date.UTC(y, m - 1, d) / DAY);

/** The date it is now in `zone`. */
export function today(zone?: string, now = Date.now()): string {
  return utcToLocal(new Date(now).toISOString(), zone).slice(0, 10);
}

/**
 * A preset in `zone`. Weeks start on `weekStart` (1 = Monday … 7 = Sunday, from the locale);
 * ranges that run to today end today, not at the end of the period.
 */
export function presetRange(preset: UiRangePreset, zone?: string, now = Date.now(), weekStart = 1): Required<UiDayRange> {
  const t = today(zone, now);
  const y = Number(t.slice(0, 4));
  const m = Number(t.slice(5, 7));
  switch (preset) {
    case "today":
      return { from: t, to: t };
    case "yesterday":
      return { from: addDays(t, -1), to: addDays(t, -1) };
    case "last7":
      return { from: addDays(t, -6), to: t };
    case "last30":
      return { from: addDays(t, -29), to: t };
    case "thisWeek": {
      const weekday = ((new Date(toDays(t) * DAY).getUTCDay() + 6) % 7) + 1; // 1 = Monday
      return { from: addDays(t, -((weekday - weekStart + 7) % 7)), to: t };
    }
    case "thisMonth":
      return { from: ymd(y, m, 1), to: t };
    case "lastMonth":
      return { from: ymd(y, m - 1, 1), to: ymd(y, m, 0) };
    case "thisQuarter":
      return { from: ymd(y, m - ((m - 1) % 3), 1), to: t };
    case "thisYear":
      return { from: ymd(y, 1, 1), to: t };
  }
}

/**
 * A picked range → the stored half-open value: dates (`to` + 1 day), or with `instants` the UTC
 * instants of 00:00 in `zone`. An empty range is undefined ("no value").
 */
export function toValue(r: UiDayRange, instants = false, zone?: string): UiDayRange | undefined {
  if (!r.from && !r.to) return undefined;
  const out: UiDayRange = {};
  const at = (d: string): string => (instants ? (localToUtc(`${d}T00:00`, zone) ?? d) : d);
  if (r.from) out.from = at(r.from);
  if (r.to) out.to = at(addDays(r.to, 1));
  return out;
}

/** A stored value → the range people read (`to` back to the last day included). */
export function fromValue(v: unknown, instants = false, zone?: string): UiDayRange {
  if (!v || typeof v !== "object") return {};
  const { from, to } = v as { from?: unknown; to?: unknown };
  const day = (x: unknown): string | undefined => {
    if (typeof x !== "string") return undefined;
    const d = instants ? utcToLocal(x, zone).slice(0, 10) : x.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined;
  };
  const out: UiDayRange = {};
  const f = day(from);
  const t = day(to);
  if (f) out.from = f;
  if (t) out.to = addDays(t, -1);
  return out;
}

/** The `{min, max}` a date input may take next, so the calendar itself refuses from > to and too long a span. */
export function pickLimits(r: UiDayRange, end: "from" | "to", rules: UiRangeRules = {}): { min?: string; max?: string } {
  const out: { min?: string; max?: string } = {};
  const span = rules.maxSpanDays;
  if (end === "from") {
    const max = [rules.max, r.to].filter((x): x is string => !!x).sort()[0];
    const min = [rules.min, r.to && span ? addDays(r.to, 1 - span) : undefined].filter((x): x is string => !!x).sort().at(-1);
    if (min) out.min = min;
    if (max) out.max = max;
  } else {
    const min = [rules.min, r.from].filter((x): x is string => !!x).sort().at(-1);
    const max = [rules.max, r.from && span ? addDays(r.from, span - 1) : undefined].filter((x): x is string => !!x).sort()[0];
    if (min) out.min = min;
    if (max) out.max = max;
  }
  return out;
}

