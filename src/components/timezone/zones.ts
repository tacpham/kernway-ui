/**
 * Time zones (components.md 4.5), DOM-free: an IANA zone's offset from UTC at an instant, a label
 * with it, and a list in order of offset.
 */
import type { UiOption } from "../../data/client.ts";

/** How far `zone` is ahead of UTC at `now`, in minutes (null: not a zone the browser knows). */
export function zoneMinutes(zone: string, now = Date.now()): number | null {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? "";
    const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(part);
    return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
  } catch {
    return null;
  }
}

/** "(UTC+07:00) Asia/Ho Chi Minh". */
export function zoneLabel(zone: string, now = Date.now()): string {
  const min = zoneMinutes(zone, now);
  if (min === null) return zone;
  const a = Math.abs(min);
  const off = `${min < 0 ? "-" : "+"}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
  return `(UTC${off}) ${zone.replace(/_/g, " ")}`;
}

/** The zones to offer, in order of offset then name. */
export function zoneOptions(zones: readonly string[], now = Date.now()): UiOption[] {
  return zones
    .map((z) => ({ z, min: zoneMinutes(z, now) }))
    .filter((x): x is { z: string; min: number } => x.min !== null)
    .sort((a, b) => a.min - b.min || a.z.localeCompare(b.z))
    .map((x) => ({ id: x.z, label: zoneLabel(x.z, now) }));
}
