/**
 * <ui-timezone path="/zone">: choose a time zone (components.md 4.5), stored as its IANA name
 * ("Asia/Ho_Chi_Minh"), the name `x-ui-timezone` and `Intl` take. A ui-select whose options are the
 * zones the browser knows (`Intl.supportedValuesOf("timeZone")`), or the field's `enum`, or
 * `x-ui-options.zones`; each shown with its offset from UTC now ("(UTC+07:00) Asia/Ho Chi Minh"),
 * in order of offset, searched by name or offset. An empty field offers the browser's own zone first.
 */
import type { UiOption } from "../../data/client.ts";
import { UiSelect } from "../select/ui-select.ts";
import { zoneOptions } from "./zones.ts";

const known = (): string[] => {
  const all = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  return all.includes("UTC") ? all : ["UTC", ...all];
};

const canonical = (zone: string): string => {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return zone;
  }
};

export class UiTimezone extends UiSelect {
  #cache: { key: string; options: UiOption[] } | null = null;

  protected override staticOptions(): UiOption[] {
    const s = this.field?.schema;
    const listed = (s?.enum as string[] | undefined) ?? (s?.["x-ui-options"] as { zones?: string[] } | undefined)?.zones;
    const zones = listed ?? known();
    const value = this.field?.value.peek();
    const key = `${zones.length}:${zones[0]}:${new Date().getUTCHours()}:${String(value)}`;
    if (this.#cache?.key !== key) {
      let options = zoneOptions(zones);
      // The browser's own zone first, so an empty field is one choice away.
      const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const mine = options.find((o) => o.id === here);
      if (mine && !listed) options = [mine, ...options.filter((o) => o !== mine)];
      // A value the list names otherwise (browsers list "Asia/Saigon" for "Asia/Ho_Chi_Minh") keeps
      // its own spelling in place of the other.
      if (typeof value === "string" && !listed && !options.some((o) => o.id === value)) {
        const [own] = zoneOptions([value]);
        const same = own ? canonical(value) : null;
        if (own) {
          const at = options.findIndex((o) => canonical(String(o.id)) === same);
          if (at >= 0) options = options.map((o, i) => (i === at ? own : o));
          else options = [own, ...options];
        }
      }
      this.#cache = { key, options };
    }
    return this.#cache.options;
  }
}

if (!customElements.get("ui-timezone")) customElements.define("ui-timezone", UiTimezone);
