/**
 * Recurrence rules as RFC 5545 writes them (components.md 12.1), DOM-free: read and write an RRULE,
 * and list the occurrences of a series. Occurrences are wall-clock times ("2026-12-07T09:00") in the
 * series' own time zone: a meeting at 09:00 in Berlin stays at 09:00 across a clock change; the
 * caller turns each into an instant with that zone (date-format.ts `localToUtc`).
 *
 * Supported: FREQ (DAILY, WEEKLY, MONTHLY, YEARLY), INTERVAL, BYDAY (with an ordinal for monthly and
 * yearly: 2MO, -1FR), BYMONTHDAY (negative counts from the end), BYMONTH, COUNT, UNTIL, WKST=MO. An
 * ordinal BYDAY in a yearly rule counts within each BYMONTH month. Others (BYSETPOS, BYWEEKNO,
 * BYYEARDAY, hourly and finer) are refused by `parseRRule`, so nothing is quietly misread.
 */

export type UiFreq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type UiWeekday = "MO" | "TU" | "WE" | "TH" | "FR" | "SA" | "SU";
export const UI_WEEKDAYS: readonly UiWeekday[] = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

export interface UiRRule {
  freq: UiFreq;
  interval: number;
  /** Weekdays, each with an ordinal in monthly and yearly rules (2: the second; -1: the last). */
  byDay?: { day: UiWeekday; n?: number }[];
  byMonthDay?: number[];
  byMonth?: number[];
  count?: number;
  /** The last day ("2027-03-31") or instant ("2027-03-31T22:59:59Z") a series may start on. */
  until?: string;
}

const FREQS: readonly UiFreq[] = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];
const DAY = 86_400_000;

/** "FREQ=WEEKLY;BYDAY=MO,WE" (an "RRULE:" in front is fine) → a rule; null when it cannot be read. */
export function parseRRule(text: string): UiRRule | null {
  const body = text.trim().replace(/^RRULE:/i, "");
  if (!body) return null;
  const parts = new Map<string, string>();
  for (const p of body.split(";")) {
    const [k, v] = p.split("=");
    if (!k || v === undefined || parts.has(k.toUpperCase())) return null;
    parts.set(k.toUpperCase(), v.toUpperCase());
  }
  const freq = parts.get("FREQ") as UiFreq | undefined;
  if (!freq || !FREQS.includes(freq)) return null;
  const rule: UiRRule = { freq, interval: 1 };
  const ints = (v: string, lo: number, hi: number, zero = false): number[] | null => {
    const out = v.split(",").map(Number);
    return out.every((n) => Number.isInteger(n) && Math.abs(n) >= (zero ? 0 : 1) && n >= -hi && n <= hi && (n > 0 || lo < 0)) ? out : null;
  };
  for (const [k, v] of parts) {
    if (k === "FREQ") continue;
    if (k === "INTERVAL") {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1) return null;
      rule.interval = n;
    } else if (k === "COUNT") {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1) return null;
      rule.count = n;
    } else if (k === "UNTIL") {
      const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(v);
      if (!m) return null;
      rule.until = m[4] ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${m[7] ? "Z" : ""}` : `${m[1]}-${m[2]}-${m[3]}`;
    } else if (k === "BYDAY") {
      const days = v.split(",").map((d) => /^([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$/.exec(d));
      if (days.some((d) => !d || (d[1] !== undefined && (Number(d[1]) === 0 || Math.abs(Number(d[1])) > 53)))) return null;
      rule.byDay = days.map((d) => (d![1] !== undefined ? { day: d![2] as UiWeekday, n: Number(d![1]) } : { day: d![2] as UiWeekday }));
    } else if (k === "BYMONTHDAY") {
      const days = ints(v, -31, 31);
      if (!days) return null;
      rule.byMonthDay = days;
    } else if (k === "BYMONTH") {
      const months = ints(v, 1, 12);
      if (!months) return null;
      rule.byMonth = months;
    } else if (k === "WKST") {
      if (v !== "MO") return null;
    } else return null;
  }
  if (rule.count !== undefined && rule.until !== undefined) return null;
  // An ordinal weekday only means something within a month or a year.
  if (rule.byDay?.some((d) => d.n !== undefined) && (freq === "DAILY" || freq === "WEEKLY")) return null;
  return rule;
}

/** The rule as text, its parts in a fixed order: "FREQ=MONTHLY;INTERVAL=2;BYDAY=-1FR;COUNT=6". */
export function formatRRule(rule: UiRRule): string {
  const parts = [`FREQ=${rule.freq}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.byMonth?.length) parts.push(`BYMONTH=${rule.byMonth.join(",")}`);
  if (rule.byMonthDay?.length) parts.push(`BYMONTHDAY=${rule.byMonthDay.join(",")}`);
  if (rule.byDay?.length) parts.push(`BYDAY=${rule.byDay.map((d) => `${d.n ?? ""}${d.day}`).join(",")}`);
  if (rule.count !== undefined) parts.push(`COUNT=${rule.count}`);
  if (rule.until) parts.push(`UNTIL=${rule.until.replace(/[-:]/g, "")}`);
  return parts.join(";");
}

/** Days since 1970-01-01 of "YYYY-MM-DD"; and back. */
const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / DAY;
const dateOf = (n: number): string => new Date(n * DAY).toISOString().slice(0, 10);
const weekdayOf = (n: number): number => (new Date(n * DAY).getUTCDay() + 6) % 7; // 0 = Monday
/** Series end at the year 9999, as ISO dates do. */
const LAST_YEAR = 9999;
const LAST_DAY = Date.UTC(9999, 11, 25) / DAY;
const daysIn = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The days of month (y, m) the rule picks, as day numbers, in order. */
function monthDays(rule: UiRRule, y: number, m: number, startDay: number): number[] {
  const len = daysIn(y, m);
  const first = dayNumber(`${y}-${String(m).padStart(2, "0")}-01`);
  let picked: number[] | null = null;
  if (rule.byMonthDay?.length) picked = rule.byMonthDay.map((d) => (d > 0 ? d : len + d + 1)).filter((d) => d >= 1 && d <= len);
  if (rule.byDay?.length) {
    const byDay = new Set<number>();
    for (const { day, n } of rule.byDay) {
      const wd = UI_WEEKDAYS.indexOf(day);
      const all = Array.from({ length: len }, (_, i) => i + 1).filter((d) => weekdayOf(first + d - 1) === wd);
      if (n === undefined) all.forEach((d) => byDay.add(d));
      else {
        const d = n > 0 ? all[n - 1] : all[all.length + n];
        if (d !== undefined) byDay.add(d);
      }
    }
    picked = picked ? picked.filter((d) => byDay.has(d)) : [...byDay];
  }
  if (!picked) picked = startDay <= len ? [startDay] : [];
  return [...new Set(picked)].sort((a, b) => a - b).map((d) => first + d - 1);
}

export interface UiOccurrenceRange {
  /** Wall-clock times from this one on ("2026-12-01T00:00"). */
  from?: string;
  /** Before this one. */
  to?: string;
  /** At most this many (after `from`). */
  limit?: number;
  /** Starts taken out of the series (wall-clock, as they would have been). */
  except?: readonly string[];
  /** The series' zone: needed only to read an UNTIL given as an instant. */
  timeZone?: string;
  /** For an UNTIL instant: instant → wall clock in `timeZone`. */
  toLocal?: (iso: string, zone?: string) => string;
}

/**
 * The starts of a series beginning at `start` (wall clock, "2026-12-02T09:00"), in order. The first
 * start is always one of them (as in RFC 5545); COUNT counts from it. Stops after 100,000 steps or
 * at the year 9999, so a rule that never matches ends.
 */
export function occurrences(rule: UiRRule, start: string, range: UiOccurrenceRange = {}): string[] {
  const time = start.slice(10); // "T09:00"
  const startDay = dayNumber(start.slice(0, 10));
  const [sy, sm, sd] = start.slice(0, 10).split("-").map(Number) as [number, number, number];
  const until = rule.until
    ? rule.until.length === 10
      ? `${rule.until}T23:59:59`
      : rule.until.endsWith("Z") && range.toLocal
        ? range.toLocal(rule.until, range.timeZone)
        : rule.until.slice(0, 19)
    : null;
  const except = new Set((range.except ?? []).map((e) => e.slice(0, 16)));
  const out: string[] = [];
  let counted = 0;
  const limit = range.limit ?? Infinity;
  const months = rule.byMonth?.length ? new Set(rule.byMonth) : null;
  // Each candidate day in order; returns false to stop.
  const take = (day: number): boolean => {
    if (day < startDay) return true;
    const at = `${dateOf(day)}${time}`;
    if (until && at > until) return false;
    if (day !== startDay) {
      const m = Number(dateOf(day).slice(5, 7));
      if (months && !months.has(m)) return true;
    }
    counted++;
    if (rule.count !== undefined && counted > rule.count) return false;
    if (range.to && at >= range.to) return false;
    if ((!range.from || at >= range.from) && !except.has(at)) out.push(at);
    return out.length < limit;
  };
  // The first start always counts, whether or not the rule picks its day.
  const firstPicked = (days: number[]): number[] => (days.includes(startDay) ? days : [...days, startDay].sort((a, b) => a - b));
  let first = true;
  for (let step = 0; step < 100_000; step++) {
    let days: number[];
    if (rule.freq === "DAILY") {
      const day = startDay + step * rule.interval;
      if (day > LAST_DAY) return out;
      const wd = weekdayOf(day);
      const dom = Number(dateOf(day).slice(8));
      const ok = (!rule.byDay?.length || rule.byDay.some((d) => UI_WEEKDAYS.indexOf(d.day) === wd)) && (!rule.byMonthDay?.length || rule.byMonthDay.includes(dom));
      days = ok || day === startDay ? [day] : [];
    } else if (rule.freq === "WEEKLY") {
      const monday = startDay - weekdayOf(startDay) + step * 7 * rule.interval;
      if (monday > LAST_DAY) return out;
      const wds = rule.byDay?.length ? rule.byDay.map((d) => UI_WEEKDAYS.indexOf(d.day)) : [weekdayOf(startDay)];
      days = [...new Set(wds)].sort((a, b) => a - b).map((w) => monday + w);
    } else if (rule.freq === "MONTHLY") {
      const total = sm - 1 + step * rule.interval;
      if (sy + Math.floor(total / 12) > LAST_YEAR) return out;
      days = monthDays(rule, sy + Math.floor(total / 12), (total % 12) + 1, sd);
    } else {
      const y = sy + step * rule.interval;
      if (y > LAST_YEAR) return out;
      days = (rule.byMonth?.length ? [...rule.byMonth].sort((a, b) => a - b) : [sm]).flatMap((m) => monthDays(rule, y, m, sd));
    }
    if (first) {
      days = firstPicked(days);
      first = false;
    }
    for (const day of days) if (!take(day)) return out;
  }
  return out;
}
