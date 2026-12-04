/**
 * The parts of ui-gantt that need no DOM: tasks from records, the outline (parents and their
 * children, summary dates), the days shown, the scale's header, finish-to-start conflicts, and moves.
 * Dates are calendar days ("2027-03-01"), a task's `end` is its last day (a one-day task starts and
 * ends on the same day).
 */
import { addDays, dayNumber } from "../scheduler/schedule-model.ts";

export type UiGanttScale = "day" | "week" | "month";

export interface UiTask {
  id: string | number;
  name: string;
  start: string;
  end: string;
  /** Done, 0 to 100. */
  progress?: number;
  /** Tasks that must finish before this one starts. */
  dependsOn?: (string | number)[];
  parent?: string | number | null;
  /** A milestone: one day, drawn as a diamond. */
  milestone?: boolean;
}

/** Field names of the records (`fields` of ui-gantt). */
export interface UiTaskFields {
  name: string;
  start: string;
  end: string;
  progress: string;
  dependsOn: string;
  parent: string;
  milestone: string;
}

export const DEFAULT_FIELDS: UiTaskFields = { name: "name", start: "start", end: "end", progress: "progress", dependsOn: "dependsOn", parent: "parent", milestone: "milestone" };

const day = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** A record as a task, or null when it has no start. A missing or earlier end is its start. */
export function taskOf(record: Record<string, unknown>, f: UiTaskFields = DEFAULT_FIELDS): UiTask | null {
  const start = day(record[f.start]);
  const id = record["id"];
  if (!start || (typeof id !== "string" && typeof id !== "number")) return null;
  let end = day(record[f.end]) ?? start;
  if (end < start) end = start;
  const deps = record[f.dependsOn];
  const progress = Number(record[f.progress]);
  const parent = record[f.parent];
  const milestone = record[f.milestone] === true;
  return {
    id,
    name: String(record[f.name] ?? id),
    start,
    end: milestone ? start : end,
    ...(Number.isFinite(progress) ? { progress: Math.min(100, Math.max(0, progress)) } : {}),
    ...(Array.isArray(deps) && deps.length ? { dependsOn: deps.filter((d): d is string | number => typeof d === "string" || typeof d === "number") } : {}),
    ...(typeof parent === "string" || typeof parent === "number" ? { parent } : {}),
    ...(milestone ? { milestone } : {}),
  };
}

/** Days from `a` to `b` (b - a). */
export const daysBetween = (a: string, b: string): number => dayNumber(b) - dayNumber(a);

export interface UiGanttRow {
  task: UiTask;
  depth: number;
  /** Ids of its children (a summary row when not empty). */
  children: (string | number)[];
}

/**
 * The outline: each task after its parent, children in the order given. A parent's dates span its
 * children's, its progress is theirs weighted by length. A parent that is missing or that would make
 * a loop makes the task a top one.
 */
export function outline(tasks: readonly UiTask[]): UiGanttRow[] {
  const byId = new Map(tasks.map((t) => [t.id, t] as const));
  const kids = new Map<string | number, UiTask[]>();
  const top: UiTask[] = [];
  const rootOf = (t: UiTask): boolean => {
    // Walks up; a loop or a missing parent puts the task at the top.
    const seen = new Set([t.id]);
    for (let p = t.parent; p !== undefined && p !== null; p = byId.get(p)?.parent) {
      if (!byId.has(p) || seen.has(p)) return true;
      seen.add(p);
    }
    return false;
  };
  for (const t of tasks) {
    if (t.parent === undefined || t.parent === null || rootOf(t)) top.push(t);
    else kids.set(t.parent, [...(kids.get(t.parent) ?? []), t]);
  }
  const rows: UiGanttRow[] = [];
  const visit = (t: UiTask, depth: number): UiTask => {
    const at = rows.length;
    rows.push({ task: t, depth, children: [] });
    const children = (kids.get(t.id) ?? []).map((c) => visit(c, depth + 1));
    if (!children.length) return t;
    let start = children[0]!.start;
    let end = children[0]!.end;
    let length = 0;
    let done = 0;
    for (const c of children) {
      if (c.start < start) start = c.start;
      if (c.end > end) end = c.end;
      const n = daysBetween(c.start, c.end) + 1;
      length += n;
      done += (n * (c.progress ?? 0)) / 100;
    }
    const summary: UiTask = { ...t, start, end, progress: Math.round((done / length) * 100) };
    delete summary.milestone;
    rows[at] = { task: summary, depth, children: children.map((c) => c.id) };
    return summary;
  };
  for (const t of top) visit(t, 0);
  return rows;
}

/** The rows shown when the parents in `collapsed` are folded. */
export function shownRows(rows: readonly UiGanttRow[], collapsed: ReadonlySet<string | number>): UiGanttRow[] {
  const out: UiGanttRow[] = [];
  let hideBelow = Infinity;
  for (const r of rows) {
    if (r.depth > hideBelow) continue;
    hideBelow = Infinity;
    out.push(r);
    if (r.children.length && collapsed.has(r.task.id)) hideBelow = r.depth;
  }
  return out;
}

/** The days shown: from a few days before the first task to some days past the last, whole weeks or months for those scales. */
export function range(tasks: readonly UiTask[], scale: UiGanttScale, today: string): { from: string; to: string } {
  let from = today;
  let to = today;
  for (const t of tasks) {
    if (t.start < from) from = t.start;
    if (t.end > to) to = t.end;
  }
  from = addDays(from, -2);
  to = addDays(to, scale === "day" ? 7 : 14);
  if (scale === "week") {
    // Monday to Sunday.
    const wd = (dayNumber(from) + 3) % 7;
    from = addDays(from, -wd);
    to = addDays(to, 6 - ((dayNumber(to) + 3) % 7));
  } else if (scale === "month") {
    from = `${from.slice(0, 7)}-01`;
    const [y, m] = to.split("-").map(Number);
    to = addDays(new Date(Date.UTC(y!, m!, 1)).toISOString().slice(0, 10), -1);
  }
  return { from, to };
}

export interface UiTick {
  /** Days from the range's start. */
  at: number;
  days: number;
  label: string;
  /** The full name, for people who cannot see the short one. */
  title: string;
}

const fmt = (locale: string, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" });
const utc = (d: string): number => dayNumber(d) * 86_400_000;

/**
 * The header's two lines: day scale, months over days; week scale, months over weeks (by their
 * Monday); month scale, years over months.
 */
export function ticks(from: string, to: string, scale: UiGanttScale, locale: string): [UiTick[], UiTick[]] {
  const total = daysBetween(from, to) + 1;
  const cut = (key: (d: string) => string, label: (d: string) => string, title: (d: string) => string, starts?: (d: string, i: number) => boolean): UiTick[] => {
    const out: UiTick[] = [];
    for (let i = 0; i < total; i++) {
      const d = addDays(from, i);
      const k = key(d);
      const last = out.at(-1);
      if (last && (starts ? !starts(d, i) : (last as UiTick & { k?: string }).k === k)) {
        last.days++;
        continue;
      }
      out.push(Object.assign({ at: i, days: 1, label: label(d), title: title(d) }, { k }));
    }
    return out.map(({ at, days, label: l, title: tt }) => ({ at, days, label: l, title: tt }));
  };
  const month = (d: string): string => d.slice(0, 7);
  const monthLong = fmt(locale, { month: "long", year: "numeric" });
  const monthShort = fmt(locale, { month: scale === "month" ? "short" : "long", ...(scale === "month" ? {} : { year: "numeric" }) });
  const months = cut(month, (d) => monthShort.format(utc(d)), (d) => monthLong.format(utc(d)));
  if (scale === "month") {
    const years = cut((d) => d.slice(0, 4), (d) => d.slice(0, 4), (d) => d.slice(0, 4));
    return [years, months];
  }
  if (scale === "day") {
    const dayFull = fmt(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return [months, cut((d) => d, (d) => String(Number(d.slice(8))), (d) => dayFull.format(utc(d)))];
  }
  const short = fmt(locale, { day: "numeric", month: "short" });
  const weeks = cut((d) => d, (d) => short.format(utc(d)), (d) => short.format(utc(d)), (d) => (dayNumber(d) + 3) % 7 === 0);
  return [months, weeks];
}

/** Finish-to-start conflicts: for each task, the tasks it depends on that end on or after its start. */
export function conflicts(tasks: readonly UiTask[]): Map<string | number, (string | number)[]> {
  const byId = new Map(tasks.map((t) => [t.id, t] as const));
  const out = new Map<string | number, (string | number)[]>();
  for (const t of tasks) {
    const late = (t.dependsOn ?? []).filter((d) => {
      const dep = byId.get(d);
      return dep !== undefined && dep.end >= t.start;
    });
    if (late.length) out.set(t.id, late);
  }
  return out;
}

/** A task moved by `days` (`"move"`), or its end moved (`"end"`, never before its start; a milestone moves whole). */
export function shift(task: UiTask, days: number, mode: "move" | "end"): { start: string; end: string } {
  if (mode === "end" && !task.milestone) {
    const end = addDays(task.end, days);
    return { start: task.start, end: end < task.start ? task.start : end };
  }
  return { start: addDays(task.start, days), end: addDays(task.end, days) };
}
