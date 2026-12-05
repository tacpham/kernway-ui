/**
 * The value of ui-week-hours (DOM-free): one entry per day of the week, Monday (1) to Sunday (7),
 * `{ day, enabled, start, end }` with times as "HH:MM".
 */
export interface UiDayHours {
  day: number;
  enabled: boolean;
  start: string;
  end: string;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Seven days from `value` (any order, days missing filled closed with `start`–`end`). */
export function weekOf(value: unknown, start = "09:00", end = "17:00"): UiDayHours[] {
  const given = Array.isArray(value) ? (value as Partial<UiDayHours>[]) : [];
  return Array.from({ length: 7 }, (_, i) => {
    const day = i + 1;
    const d = given.find((x) => x && Number(x.day) === day);
    return {
      day,
      enabled: d?.enabled === true,
      start: typeof d?.start === "string" && TIME.test(d.start) ? d.start : start,
      end: typeof d?.end === "string" && TIME.test(d.end) ? d.end : end,
    };
  });
}

/** Every day as `day` (its switch and times). */
export function sameAs(week: readonly UiDayHours[], from: UiDayHours): UiDayHours[] {
  return week.map((d) => ({ ...d, enabled: from.enabled, start: from.start, end: from.end }));
}

/** Whether `d` differs from `ref` (a closed day matches a closed day, whatever its times). */
export function differs(d: UiDayHours, ref: UiDayHours | undefined): boolean {
  if (!ref) return false;
  if (d.enabled !== ref.enabled) return true;
  return d.enabled && (d.start !== ref.start || d.end !== ref.end);
}

/** An open day that ends before (or when) it starts. */
export const backwards = (d: UiDayHours): boolean => d.enabled && d.end <= d.start;
