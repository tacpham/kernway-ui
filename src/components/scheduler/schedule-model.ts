/**
 * The arithmetic of ui-scheduler (components.md 12.2), DOM-free: the days a view shows, the window it
 * reads, a series expanded into its occurrences, events laid out side by side in a day column and in
 * lanes across a week, and drag positions snapped to the grid. Times are instants (ms) shown in a
 * display time zone; a day is "YYYY-MM-DD" in that zone.
 */
import { localToUtc, utcToLocal } from "../date/date-format.ts";
import { occurrences, parseRRule } from "../recurrence/rrule.ts";

/** An event as the server sends it. All-day events have dates ("2026-12-02"), their end the day after. */
export interface UiEvent {
  id: string | number;
  title: string;
  start: string;
  end: string;
  allDay?: boolean;
  /** An RRULE ("FREQ=WEEKLY;BYDAY=MO"): the event is a series' first occurrence. */
  rrule?: string;
  /** The series' IANA zone (its wall clock repeats); default: the display zone. */
  tz?: string;
  /** Starts taken out of the series, wall-clock in its zone ("2026-12-09T09:00"). */
  exdates?: string[];
  /** A tone for its colour: one of the theme's chart colours, 1–12. */
  color?: number;
  /** The resource (person, room) it belongs to, for ui-resource-timeline. */
  resource?: string | number;
  [field: string]: unknown;
}

/** One occurrence on the calendar. */
export interface UiOccurrence {
  event: UiEvent;
  start: number;
  end: number;
  allDay: boolean;
  /** Unique per occurrence: the id, and for a series the start ("7@2026-12-09T09:00"). */
  key: string;
  /** Its start on the series' wall clock (a series only). */
  local?: string;
}

export type UiView = "month" | "week" | "day" | "list";

const DAY = 86_400_000;
export const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / DAY;
export const dateOf = (n: number): string => new Date(n * DAY).toISOString().slice(0, 10);
/** 0 = Monday. */
export const weekdayOf = (date: string): number => (new Date(dayNumber(date) * DAY).getUTCDay() + 6) % 7;
export const addDays = (date: string, n: number): string => dateOf(dayNumber(date) + n);

/** The day of instant `ms` in `zone`. */
export function dayIn(ms: number, zone?: string): string {
  return utcToLocal(new Date(ms).toISOString(), zone).slice(0, 10);
}

/** The instant a day (or a wall-clock time on it) begins in `zone`. */
export function instant(date: string, zone?: string, time = "00:00"): number {
  return Date.parse(localToUtc(`${date}T${time}`, zone) ?? `${date}T${time}:00Z`);
}

/** The days a view shows around `anchor`: a day; a week from `weekStart` (0 Monday … 6 Sunday); whole weeks covering the month. */
export function viewDays(view: UiView, anchor: string, weekStart = 0): string[] {
  if (view === "day") return [anchor];
  const back = (date: string): string => addDays(date, -((weekdayOf(date) - weekStart + 7) % 7));
  if (view === "week") {
    const first = back(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(first, i));
  }
  const monthStart = `${anchor.slice(0, 7)}-01`;
  const first = back(monthStart);
  const nextMonth = addDays(monthStart, 32).slice(0, 7);
  const days: string[] = [];
  for (let d = first; days.length % 7 !== 0 || d.slice(0, 7) < nextMonth; d = addDays(d, 1)) days.push(d);
  return days;
}

/** The anchor `step` views later (or earlier): a day, a week, a month (the list view moves by months). */
export function moveAnchor(view: UiView, anchor: string, step: number): string {
  if (view === "day") return addDays(anchor, step);
  if (view === "week") return addDays(anchor, step * 7);
  const [y, m] = anchor.split("-").map(Number) as [number, number];
  const total = y * 12 + (m - 1) + step;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const len = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(Number(anchor.slice(8)), len)).padStart(2, "0")}`;
}

/** The days covered by occurrence `o` (an all-day end is exclusive; a timed one ending at midnight ends the day before). */
export function daysOf(o: UiOccurrence, zone?: string): string[] {
  const first = dayIn(o.start, zone);
  const last = o.allDay ? addDays(dayIn(o.end, "UTC"), -1) : dayIn(Math.max(o.start, o.end - 1), zone);
  const out: string[] = [];
  for (let d = o.allDay ? dayIn(o.start, "UTC") : first; d <= last && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out.length ? out : [first];
}

/**
 * The occurrences of `events` that touch [from, to) (ms). A series is expanded on its zone's wall
 * clock; its occurrences keep the first one's length. All-day events are dates: they are read as UTC
 * days and shown on those days in any zone.
 */
export function expand(events: readonly UiEvent[], from: number, to: number, zone?: string): UiOccurrence[] {
  const out: UiOccurrence[] = [];
  for (const e of events) {
    const allDay = e.allDay === true;
    const s = allDay ? Date.parse(`${e.start.slice(0, 10)}T00:00:00Z`) : Date.parse(e.start);
    const en = allDay ? Date.parse(`${e.end.slice(0, 10)}T00:00:00Z`) : Date.parse(e.end);
    if (Number.isNaN(s)) continue;
    const length = Math.max(0, (Number.isNaN(en) ? s : en) - s);
    const rule = e.rrule ? parseRRule(e.rrule) : null;
    if (!rule) {
      if (s < to && (length ? s + length > from : s >= from)) out.push({ event: e, start: s, end: s + length, allDay, key: String(e.id) });
      continue;
    }
    const tz = allDay ? "UTC" : e.tz ?? zone;
    const local = (ms: number): string => utcToLocal(new Date(ms).toISOString(), tz);
    const starts = occurrences(rule, allDay ? `${e.start.slice(0, 10)}T00:00` : local(s), {
      from: local(from - length - (allDay ? DAY : 0)),
      to: local(to + DAY),
      except: e.exdates ?? [],
      ...(tz ? { timeZone: tz } : {}),
      toLocal: utcToLocal,
      limit: 2000,
    });
    for (const at of starts) {
      const start = Date.parse(localToUtc(at, tz) ?? `${at}:00Z`);
      if (start < to && start + length > from) out.push({ event: e, start, end: start + length, allDay, key: `${e.id}@${at}`, local: at });
    }
  }
  return out.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start) || String(a.event.title).localeCompare(String(b.event.title)));
}

/** Where a timed occurrence sits in a day column: top and height as fractions of the day, and its column among those it overlaps. */
export interface UiPlaced {
  o: UiOccurrence;
  top: number;
  height: number;
  col: number;
  cols: number;
}

/** Timed occurrences of one day, side by side where they overlap (each group of overlaps shares its column count). */
export function placeDay(list: readonly UiOccurrence[], dayStart: number, dayEnd: number, minHeight = 0): UiPlaced[] {
  const span = dayEnd - dayStart;
  const items = list
    .filter((o) => !o.allDay && o.start < dayEnd && o.end > dayStart)
    .map((o) => {
      const top = (Math.max(o.start, dayStart) - dayStart) / span;
      const bottom = (Math.min(Math.max(o.end, o.start + 1), dayEnd) - dayStart) / span;
      return { o, top, height: Math.max(minHeight, bottom - top), col: 0, cols: 1 };
    })
    .sort((a, b) => a.top - b.top || b.height - a.height);
  let group: typeof items = [];
  let groupEnd = -1;
  const ends: number[] = [];
  const close = (): void => {
    const cols = Math.max(1, ...group.map((p) => p.col + 1));
    for (const p of group) p.cols = cols;
    group = [];
    ends.length = 0;
  };
  for (const p of items) {
    if (group.length && p.top >= groupEnd) close();
    let col = ends.findIndex((e) => e <= p.top + 1e-9);
    if (col < 0) col = ends.length;
    ends[col] = p.top + p.height;
    p.col = col;
    group.push(p);
    groupEnd = Math.max(groupEnd, p.top + p.height);
  }
  if (group.length) close();
  return items;
}

/** A bar across the days of one week row: its first column, how many days, its lane. */
export interface UiBar {
  o: UiOccurrence;
  col: number;
  span: number;
  lane: number;
  /** It goes on before this week / after it. */
  before: boolean;
  after: boolean;
}

/** Occurrences across a row of days (a week), in lanes so none overlap; multi-day ones first. */
export function placeRow(list: readonly UiOccurrence[], days: readonly string[], zone?: string): UiBar[] {
  const at = new Map(days.map((d, i) => [d, i]));
  const bars: UiBar[] = [];
  const sorted = [...list].sort((a, b) => daysOf(b, zone).length - daysOf(a, zone).length || a.start - b.start);
  const lanes: number[][] = [];
  for (const o of sorted) {
    const covered = daysOf(o, zone);
    const cols = covered.map((d) => at.get(d)).filter((c): c is number => c !== undefined);
    if (!cols.length) continue;
    const col = Math.min(...cols);
    const span = Math.max(...cols) - col + 1;
    let lane = lanes.findIndex((used) => used.every((c) => c < col || c >= col + span));
    if (lane < 0) lane = lanes.push([]) - 1;
    for (let c = col; c < col + span; c++) lanes[lane]!.push(c);
    bars.push({ o, col, span, lane, before: covered[0]! < days[0]!, after: covered.at(-1)! > days.at(-1)! });
  }
  return bars.sort((a, b) => a.lane - b.lane || a.col - b.col);
}

/** `ms` rounded to the nearest `minutes` (in UTC steps, which match whole-hour zones and most others). */
export const snap = (ms: number, minutes = 15): number => Math.round(ms / (minutes * 60_000)) * minutes * 60_000;
