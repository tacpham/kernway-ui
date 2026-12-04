/**
 * Durations (components.md 4.5), DOM-free. A duration is a whole number of seconds while edited;
 * it is stored as the schema says:
 * - an `integer` field: a count of `x-ui-options.unit` ("minute" by default; "second", "hour", "day"),
 * - a `string` field: ISO 8601 ("PT2H30M", "P1DT4H"; days are 24 hours, no months or years, as
 *   their length varies).
 * The parts shown (`parts`: days, hours, minutes, seconds) split it; the largest takes the rest.
 */
export type UiDurationPart = "day" | "hour" | "minute" | "second";

export const SECONDS: Record<UiDurationPart, number> = { day: 86_400, hour: 3_600, minute: 60, second: 1 };
const ORDER: UiDurationPart[] = ["day", "hour", "minute", "second"];
const ISO = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/;

/** "PT2H30M" → 9000; not ISO 8601 (or with years, months, weeks) → null. */
export function parseIso(text: string): number | null {
  const m = ISO.exec(text);
  if (!m || text === "P" || text.endsWith("T")) return null;
  return Math.round(Number(m[1] ?? 0) * 86_400 + Number(m[2] ?? 0) * 3_600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0));
}

/** 9000 → "PT2H30M"; 0 → "PT0S". */
export function toIso(seconds: number): string {
  let rest = Math.max(0, Math.round(seconds));
  const d = Math.floor(rest / 86_400);
  rest -= d * 86_400;
  const h = Math.floor(rest / 3_600);
  rest -= h * 3_600;
  const m = Math.floor(rest / 60);
  const s = rest - m * 60;
  const time = `${h ? `${h}H` : ""}${m ? `${m}M` : ""}${s ? `${s}S` : ""}`;
  return d || time ? `P${d ? `${d}D` : ""}${time ? `T${time}` : ""}` : "PT0S";
}

/** The shown parts in order, largest first. */
export function orderParts(parts: readonly string[] | undefined): UiDurationPart[] {
  const want = new Set((parts ?? ["hour", "minute"]).filter((p): p is UiDurationPart => p in SECONDS));
  const out = ORDER.filter((p) => want.has(p));
  return out.length ? out : ["hour", "minute"];
}

/** Seconds → a count for each part; the smallest part rounds, the largest takes what is left. */
export function splitDuration(seconds: number, parts: readonly UiDurationPart[]): Record<UiDurationPart, number> {
  const out = { day: 0, hour: 0, minute: 0, second: 0 };
  const smallest = SECONDS[parts.at(-1)!];
  let rest = Math.round(Math.max(0, seconds) / smallest) * smallest;
  for (const p of parts) {
    out[p] = Math.floor(rest / SECONDS[p]);
    rest -= out[p] * SECONDS[p];
  }
  return out;
}

/** A stored value → seconds (null: empty or unreadable). */
export function durationOf(value: unknown, iso: boolean, unit: UiDurationPart = "minute"): number | null {
  if (iso) return typeof value === "string" ? parseIso(value) : null;
  return typeof value === "number" && Number.isFinite(value) ? value * SECONDS[unit] : null;
}

/** Seconds → the stored value. */
export function durationValue(seconds: number, iso: boolean, unit: UiDurationPart = "minute"): string | number {
  return iso ? toIso(seconds) : Math.round(seconds / SECONDS[unit]);
}
