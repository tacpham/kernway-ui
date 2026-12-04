/**
 * Grouped totals (backend-contract.md 2, `group=`), DOM-free: what a chart asks for in one request.
 * Rows matching the filter are grouped by one or two fields; a date or date-time field can be put in
 * buckets (day, ISO week, month, quarter, year), in the time zone `tz` (default UTC). Each group has
 * its key (one value per group field) and the totals asked for with `aggregate`. Groups come ordered
 * by key, empty values (null) first.
 */
import type { UiAggregate, UiFilter, UiGroup, UiGroupBucket, UiPage, UiRecord } from "./types.ts";

export const UI_GROUP_BUCKETS: readonly UiGroupBucket[] = ["day", "week", "month", "quarter", "year"];

/** The calendar day ("YYYY-MM-DD") of a date or date-time value in `tz`; null when it is neither. */
function dayOf(v: unknown, tz: string): string | null {
  if (typeof v !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return null;
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(t);
  const get = (k: string): string => p.find((x) => x.type === k)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** The bucket a value falls in: "2026-03-10", "2026-W11", "2026-03", "2026-Q1", "2026". */
export function bucketOf(v: unknown, bucket: UiGroupBucket, tz = "UTC"): string | null {
  const day = dayOf(v, tz);
  if (!day) return null;
  const y = day.slice(0, 4);
  const m = Number(day.slice(5, 7));
  if (bucket === "day") return day;
  if (bucket === "month") return day.slice(0, 7);
  if (bucket === "quarter") return `${y}-Q${Math.ceil(m / 3)}`;
  if (bucket === "year") return y;
  // ISO week: the week's Thursday decides its year.
  const d = new Date(`${day}T00:00:00Z`);
  const thursday = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * 86_400_000);
  const year = thursday.getUTCFullYear();
  const week = 1 + Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * 86_400_000));
  return `${year}-W${String(week).padStart(2, "0")}`;
}

type Key = string | number | boolean | null;

const order = (a: Key, b: Key): number =>
  a === b ? 0 : a === null ? -1 : b === null ? 1 : typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));

/** The groups of `rows`, each with the totals `total(rows)` gives for its rows. */
export function groupRows(
  rows: readonly UiRecord[],
  by: readonly UiGroup[],
  asked: readonly UiAggregate[],
  total: (rows: readonly UiRecord[], asked: readonly UiAggregate[]) => NonNullable<UiPage["aggregates"]>,
  tz = "UTC",
): NonNullable<UiPage["groups"]> {
  const groups = new Map<string, { key: Key[]; rows: UiRecord[] }>();
  for (const r of rows) {
    const key = by.map(({ field, bucket }): Key => {
      const v = r[field];
      if (bucket) return bucketOf(v, bucket, tz);
      if (v && typeof v === "object" && "id" in v) return (v as { id: Key }).id;
      return v === undefined || v === "" ? null : (v as Key);
    });
    const id = JSON.stringify(key);
    const g = groups.get(id) ?? { key, rows: [] };
    g.rows.push(r);
    groups.set(id, g);
  }
  return [...groups.values()]
    .sort((a, b) => a.key.reduce<number>((c, k, i) => c || order(k, b.key[i] ?? null), 0))
    .map((g) => ({ key: g.key, aggregates: total(g.rows, asked) }));
}

/** The days a bucket key covers, as `[first, after]` ("2026-03" → ["2026-03-01", "2026-04-01"]); null when it is not one. */
export function bucketRange(key: string, bucket: UiGroupBucket): [string, string] | null {
  const day = (t: number): string => new Date(t).toISOString().slice(0, 10);
  let m: RegExpExecArray | null;
  if (bucket === "day" && (m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key))) {
    const t = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!);
    return [day(t), day(t + 86_400_000)];
  }
  if (bucket === "month" && (m = /^(\d{4})-(\d{2})$/.exec(key))) return [day(Date.UTC(+m[1]!, +m[2]! - 1, 1)), day(Date.UTC(+m[1]!, +m[2]!, 1))];
  if (bucket === "quarter" && (m = /^(\d{4})-Q([1-4])$/.exec(key))) return [day(Date.UTC(+m[1]!, (+m[2]! - 1) * 3, 1)), day(Date.UTC(+m[1]!, +m[2]! * 3, 1))];
  if (bucket === "year" && /^\d{4}$/.test(key)) return [`${key}-01-01`, `${+key + 1}-01-01`];
  if (bucket === "week" && (m = /^(\d{4})-W(\d{2})$/.exec(key))) {
    // Week 1 holds 4 January; weeks start on Monday.
    const jan4 = Date.UTC(+m[1]!, 0, 4);
    const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * 86_400_000 + (+m[2]! - 1) * 7 * 86_400_000;
    return [day(monday), day(monday + 7 * 86_400_000)];
  }
  return null;
}

/**
 * The filter that reads one group's rows (a table opening a group): its key as a value, a bucket as
 * a range of days, no value as `null=true`; added to `filter` (beside it, or with `$and` when the
 * field is already filtered).
 */
export function groupFilter(filter: UiFilter | undefined, group: UiGroup, key: Key): UiFilter {
  const range = key !== null && group.bucket ? bucketRange(String(key), group.bucket) : null;
  const own: UiFilter = { [group.field]: key === null ? { null: true } : range ? { gte: range[0], lt: range[1] } : (key as string | number | boolean) };
  if (!filter) return own;
  return group.field in filter ? { $and: [filter, own] } : { ...filter, ...own };
}
