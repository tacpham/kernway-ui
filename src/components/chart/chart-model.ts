/**
 * Chart arithmetic (components.md 11), DOM-free: scales and ticks, stacking, paths, and turning the
 * contract's grouped totals (`groups`, backend-contract.md 2) into categories and series.
 */
import type { UiAggregateOp, UiGroupBucket, UiPage } from "../../data/types.ts";

export interface UiChartSeries {
  name: string;
  values: (number | null)[];
}

/** A point of a scatter chart: its series (an index into `series`) and, if it has one, its name. */
export interface UiChartPoint {
  x: number;
  y: number;
  series: number;
  label?: string;
}

/**
 * What every chart draws: categories along one axis, one value per category in each series. A
 * scatter chart draws `points` instead (its series then only name them; their values are empty).
 */
export interface UiChartData {
  categories: string[];
  series: UiChartSeries[];
  points?: UiChartPoint[];
}

/** "createdAt:month" → { field, bucket }; "region" → { field }. */
export function parseAxis(text: string): { field: string; bucket?: UiGroupBucket } {
  const [field = "", bucket] = text.split(":");
  return bucket ? { field, bucket: bucket as UiGroupBucket } : { field };
}

/** "total:sum" → { field, op } (op defaults to sum). */
export function parseMeasure(text: string): { field: string; op: UiAggregateOp } {
  const [field = "", op = "sum"] = text.trim().split(":");
  return { field, op: op as UiAggregateOp };
}

/** Round tick values covering [min, max]: steps of 1, 2 or 5 × 10ⁿ, about `count` of them. */
export function niceTicks(min: number, max: number, count = 5): { min: number; max: number; step: number; ticks: number[] } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1, step: 1, ticks: [0, 1] };
  if (min === max) {
    if (min === 0) return { min: 0, max: 1, step: 1, ticks: [0, 1] };
    [min, max] = min > 0 ? [0, min] : [min, 0];
  }
  const raw = (max - min) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const digits = Math.max(0, -Math.floor(Math.log10(step)));
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(digits)));
  return { min: lo, max: hi, step, ticks };
}

/** A linear scale: domain → range. */
export const linear = (d0: number, d1: number, r0: number, r1: number) => (v: number): number => (d1 === d0 ? r0 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0));

/** `n` bands across [start, end]: where band i starts, and the width of each (`gap` of a band left empty). */
export function bands(n: number, start: number, end: number, gap = 0.2): { at: (i: number) => number; width: number } {
  const slot = (end - start) / Math.max(1, n);
  return { at: (i) => start + i * slot + (slot * gap) / 2, width: slot * (1 - gap) };
}

/** Stacked series: for each series and category, [from, to]; positives stack up, negatives down. */
export function stack(series: readonly UiChartSeries[]): [number, number][][] {
  const n = Math.max(0, ...series.map((s) => s.values.length));
  const up = new Array<number>(n).fill(0);
  const down = new Array<number>(n).fill(0);
  return series.map((s) =>
    Array.from({ length: n }, (_, i): [number, number] => {
      const v = s.values[i] ?? 0;
      const base = v >= 0 ? up : down;
      const from = base[i]!;
      base[i] = from + v;
      return [from, from + v];
    }),
  );
}

/** The value range a chart must show (0 always included: bars and areas start there). */
export function extent(data: UiChartData, stacked: boolean): [number, number] {
  const values = stacked ? stack(data.series).flat(2) : data.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  return [Math.min(0, ...values), Math.max(0, ...values)];
}

const f = (n: number): string => String(Math.round(n * 100) / 100);

/** An SVG path through the points; a null point breaks the line. */
export function linePath(points: readonly ([number, number] | null)[]): string {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (!p) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${f(p[0])} ${f(p[1])}`;
    pen = true;
  }
  return d;
}

/** A closed area between a top line and a bottom line (same x positions). */
export function areaPath(top: readonly [number, number][], bottom: readonly [number, number][]): string {
  if (!top.length) return "";
  return `${linePath(top)}${[...bottom].reverse().map((p) => `L${f(p[0])} ${f(p[1])}`).join("")}Z`;
}

/** Show every `step`-th category label so labels about `label` px wide fit in `width` px. */
export const labelStep = (count: number, width: number, label: number): number => Math.max(1, Math.ceil((count * (label + 8)) / Math.max(1, width)));

/** The bucket after `key` ("2026-12" → "2027-01", "2026-W52" → "2026-W53" or "2027-W01"). */
export function nextBucket(key: string, bucket: UiGroupBucket): string {
  const y = Number(key.slice(0, 4));
  if (bucket === "year") return String(y + 1);
  if (bucket === "quarter") {
    const q = Number(key.slice(6));
    return q === 4 ? `${y + 1}-Q1` : `${y}-Q${q + 1}`;
  }
  if (bucket === "month") {
    const m = Number(key.slice(5, 7));
    return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  }
  if (bucket === "day") return new Date(Date.parse(`${key}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  // Weeks: the Monday of week w is Jan 4th's Monday + (w - 1) weeks; the next week's Thursday names it.
  const jan4 = Date.UTC(y, 0, 4);
  const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * 86_400_000 + (Number(key.slice(6)) - 1) * 7 * 86_400_000;
  const thursday = new Date(monday + 10 * 86_400_000);
  const ty = thursday.getUTCFullYear();
  const tJan4 = Date.UTC(ty, 0, 4);
  const firstMonday = tJan4 - ((new Date(tJan4).getUTCDay() + 6) % 7) * 86_400_000;
  return `${ty}-W${String(1 + Math.floor((thursday.getTime() - firstMonday) / (7 * 86_400_000))).padStart(2, "0")}`;
}

/** Every bucket from the first key to the last, so a time axis has no silent gaps. */
export function fillBuckets(keys: readonly string[], bucket: UiGroupBucket, most = 1000): string[] {
  const sorted = [...keys].sort();
  if (sorted.length < 2) return sorted;
  const out = [sorted[0]!];
  while (out.at(-1)! < sorted.at(-1)! && out.length < most) out.push(nextBucket(out.at(-1)!, bucket));
  return out;
}

/** A bucket key as people read it: "Mar 2026", "Q1 2026", "W11 2026", "10 Mar 2026", "2026". */
export function bucketLabel(key: string, bucket: UiGroupBucket | undefined, locale: string): string {
  if (bucket === "month" && /^\d{4}-\d{2}$/.test(key)) return new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));
  if (bucket === "day" && /^\d{4}-\d{2}-\d{2}$/.test(key)) return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${key}T00:00:00Z`));
  if (bucket === "quarter") return `${key.slice(5)} ${key.slice(0, 4)}`;
  if (bucket === "week") return `${key.slice(5)} ${key.slice(0, 4)}`;
  return key;
}

/**
 * Grouped totals → chart data. One group field: the measures are the series. Two (`x` then the
 * series field): one series per value of the second, one measure. A time axis is filled in (no value
 * is 0 for sum and count, else a gap).
 */
export function chartFromGroups(groups: NonNullable<UiPage["groups"]>, measures: readonly { field: string; op: UiAggregateOp }[], bucket?: UiGroupBucket, names: readonly string[] = []): UiChartData {
  const key = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
  let categories = [...new Set(groups.map((g) => key(g.key[0])))];
  if (bucket) categories = fillBuckets(categories.filter(Boolean), bucket).concat(categories.includes("") ? [""] : []);
  const at = new Map(categories.map((c, i) => [c, i]));
  const blank = (op: UiAggregateOp): number | null => (op === "sum" || op === "count" ? 0 : null);
  const two = groups.some((g) => g.key.length > 1);
  if (!two) {
    return {
      categories,
      series: measures.map((m, i) => {
        const values = categories.map(() => blank(m.op));
        for (const g of groups) values[at.get(key(g.key[0]))!] = g.aggregates[m.field]?.[m.op] ?? blank(m.op);
        return { name: names[i] ?? m.field, values };
      }),
    };
  }
  const m = measures[0]!;
  const seriesKeys = [...new Set(groups.map((g) => key(g.key[1])))];
  return {
    categories,
    series: seriesKeys.map((s) => {
      const values = categories.map(() => blank(m.op));
      for (const g of groups) if (key(g.key[1]) === s) values[at.get(key(g.key[0]))!] = g.aggregates[m.field]?.[m.op] ?? blank(m.op);
      return { name: s, values };
    }),
  };
}

/**
 * Rows → scatter points: `x` and `y` numeric fields (rows missing either are left out), `series` a
 * field whose values become the series, `label` a field naming each point. Sorted by x, then y, so
 * the keyboard goes left to right.
 */
export function pointsFromRows(rows: readonly Record<string, unknown>[], x: string, y: string, series?: string | null, label?: string | null, name = y): UiChartData {
  const names: string[] = [];
  const points: UiChartPoint[] = [];
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  for (const row of rows) {
    const px = num(row[x]);
    const py = num(row[y]);
    if (px === null || py === null) continue;
    const s = series ? String(row[series] ?? "") : name;
    let i = names.indexOf(s);
    if (i < 0) i = names.push(s) - 1;
    const l = label ? row[label] : undefined;
    points.push({ x: px, y: py, series: i, ...(l !== undefined && l !== null ? { label: String(l) } : {}) });
  }
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  return { categories: [], series: names.map((n) => ({ name: n, values: [] })), points };
}

/** A pie slice (or a donut's, with `inner` > 0) from angle a0 to a1 (radians, 0 at the top, clockwise). */
export function arcPath(cx: number, cy: number, outer: number, inner: number, a0: number, a1: number): string {
  const pt = (r: number, a: number): string => `${f(cx + r * Math.sin(a))} ${f(cy - r * Math.cos(a))}`;
  // A full circle: two halves (one arc cannot start and end at the same point).
  if (a1 - a0 >= Math.PI * 2 - 1e-9) {
    const ring = (r: number): string => `M${pt(r, 0)}A${f(r)} ${f(r)} 0 1 1 ${pt(r, Math.PI)}A${f(r)} ${f(r)} 0 1 1 ${pt(r, 0)}Z`;
    return ring(outer) + (inner > 0 ? ring(inner) : "");
  }
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const out = `M${pt(outer, a0)}A${f(outer)} ${f(outer)} 0 ${large} 1 ${pt(outer, a1)}`;
  return inner > 0 ? `${out}L${pt(inner, a1)}A${f(inner)} ${f(inner)} 0 ${large} 0 ${pt(inner, a0)}Z` : `${out}L${f(cx)} ${f(cy)}Z`;
}

/** Shares of a whole: each slice's start and end angle (negative and missing values count as 0). */
export function slices(values: readonly (number | null)[]): { a0: number; a1: number; share: number }[] {
  const total = values.reduce<number>((s, v) => s + Math.max(0, v ?? 0), 0);
  let a = 0;
  return values.map((v) => {
    const share = total > 0 ? Math.max(0, v ?? 0) / total : 0;
    const a0 = a;
    a += share * Math.PI * 2;
    return { a0, a1: a, share };
  });
}

/**
 * How a measurement reads, as HTML's <meter> does it: `low` and `high` cut [min, max] into three
 * regions, `optimum` says which one is best. In it: good; next to it: fair; across: poor. Without
 * `low` and `high` there is nothing to judge: neutral.
 */
export function meterState(value: number, o: { min: number; max: number; low?: number; high?: number; optimum?: number }): "good" | "fair" | "poor" | "neutral" {
  if (o.low === undefined && o.high === undefined) return "neutral";
  const low = Math.max(o.min, o.low ?? o.min);
  const high = Math.min(o.max, Math.max(low, o.high ?? o.max));
  const optimum = o.optimum ?? (o.min + o.max) / 2;
  const region = (v: number): number => (v < low ? 0 : v > high ? 2 : 1);
  const d = Math.abs(region(value) - region(optimum));
  return d === 0 ? "good" : d === 1 ? "fair" : "poor";
}
