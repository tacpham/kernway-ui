/**
 * Dates and times as stored and as shown (components.md 4.1), DOM-free:
 * - `date` "2026-12-02" and `time` "14:30" have no time zone: stored as typed.
 * - `date-time` is stored as ISO 8601 UTC ("2026-12-02T07:30:00Z") and shown in a time zone: the
 *   browser's, or a fixed one (`x-ui-timezone`, an IANA name).
 * The control works with the wall-clock text of <input type="datetime-local"> ("2026-12-02T14:30").
 */

const pad = (n: number, w = 2): string => String(n).padStart(w, "0");

/** The wall-clock parts of instant `ms` in `zone` (undefined: the browser's zone). */
function wallParts(ms: number, zone?: string): { y: number; mo: number; d: number; h: number; mi: number; s: number } {
  if (!zone) {
    const t = new Date(ms);
    return { y: t.getFullYear(), mo: t.getMonth() + 1, d: t.getDate(), h: t.getHours(), mi: t.getMinutes(), s: t.getSeconds() };
  }
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(ms);
  const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: get("year"), mo: get("month"), d: get("day"), h: get("hour") % 24, mi: get("minute"), s: get("second") };
}

/** How far `zone` is ahead of UTC at instant `ms`, in ms. */
export function zoneOffset(ms: number, zone?: string): number {
  const w = wallParts(ms, zone);
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000;
}

/** "2026-12-02T07:30:00Z" → "2026-12-02T14:30" in `zone` (+07:00). Not an instant → "". */
export function utcToLocal(iso: string, zone?: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const w = wallParts(ms, zone);
  return `${pad(w.y, 4)}-${pad(w.mo)}-${pad(w.d)}T${pad(w.h)}:${pad(w.mi)}`;
}

/**
 * "2026-12-02T14:30" in `zone` → "2026-12-02T07:30:00.000Z". A wall time skipped by a clock change
 * (spring forward) moves forward by the gap; a repeated one (fall back) takes the first.
 */
export function localToUtc(local: string, zone?: string): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(local);
  if (!m) return undefined;
  const asUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0));
  // Guess with the offset at that wall time read as UTC, then correct once with the offset there.
  const first = asUtc - zoneOffset(asUtc, zone);
  const second = asUtc - zoneOffset(first, zone);
  const earlier = Math.min(first, second);
  return new Date(utcToLocal(new Date(earlier).toISOString(), zone) === local.slice(0, 16) ? earlier : Math.max(first, second)).toISOString();
}

/** A `date` value in `locale`: "2026-12-02" → "12/2/2026" (en-US). Not a date → as given. */
export function formatDate(value: string, locale: string, style: "short" | "medium" = "medium"): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Intl.DateTimeFormat(locale, { dateStyle: style, timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

/** A `date-time` value in `locale` and `zone`. */
export function formatDateTime(iso: string, locale: string, zone?: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", ...(zone ? { timeZone: zone } : {}) }).format(ms);
}
