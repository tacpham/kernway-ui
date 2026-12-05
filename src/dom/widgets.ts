/**
 * Widget registry (roadmap F3): the schema's `"widget": "money"` names an element, `<ui-money>` by
 * default. An app adds its own with one call, without touching the core:
 *   registerWidget("tax-code", "my-tax-code");
 * Without `widget`, the type picks one: `x-ui-options.levels` → cascader, `tree` / `parentField` → tree-select, enum → radio-group (select past 5 options), boolean → checkbox, number → number,
 * format date / time / date-time / email / uri → date / time / datetime / email / url, x-ui-range → date-range (datetime-range with
 * format date-time, time-range with format time), array of a few enum values → checkbox-group (chips past 5), other arrays of strings → chips, arrays of objects → repeater, long text → textarea,
 * other strings → text.
 */
import type { UiSchema } from "../schema/types.ts";

const widgets = new Map<string, string>();

export function registerWidget(name: string, tag: string = `ui-${name}`): void {
  if (!tag.includes("-")) throw new Error(`UI1201: "${tag}" is not a custom element name (it needs a "-")`);
  widgets.set(name, tag);
}

/** The names of registered widgets (the meta-validator's list). */
export function widgetNames(): string[] {
  return [...widgets.keys()];
}

/** The element tag for a field's schema. */
export function widgetTag(s: UiSchema): string {
  if (s.widget !== undefined) {
    const tag = widgets.get(s.widget);
    if (!tag) throw new Error(`UI1202: no widget named "${s.widget}" is registered`);
    return tag;
  }
  if (s["x-ui-range"] !== undefined) return s.format === "date-time" ? "ui-datetime-range" : s.format === "time" ? "ui-time-range" : "ui-date-range";
  // A tree of options (written out, or a tree resource): a tree select.
  const options = s["x-ui-options"] as { resource?: unknown; tree?: unknown; parentField?: unknown; levels?: unknown } | undefined;
  // One resource per level: a cascader.
  if (options?.levels !== undefined) return "ui-cascader";
  if (options?.tree !== undefined || options?.parentField !== undefined) return "ui-tree-select";
  // Options read from a resource: a select, whatever the id's type.
  if (options?.resource !== undefined) return "ui-select";
  if (s.enum !== undefined) return s.enum.length > 5 ? "ui-select" : "ui-radio-group";
  const type = Array.isArray(s.type) ? s.type.find((x) => x !== "null") : s.type;
  if (type === "boolean") return "ui-checkbox";
  if (type === "string" && s.format === "date") return "ui-date";
  if (type === "string" && s.format === "duration") return "ui-duration";
  if (type === "string" && s.format === "time") return "ui-time";
  if (type === "string" && s.format === "date-time") return "ui-datetime";
  if (type === "string" && s.format === "email") return "ui-email";
  if (type === "string" && s.format === "uri") return "ui-url";
  const items = type === "array" && s.items && !Array.isArray(s.items) ? (s.items as UiSchema) : undefined;
  if (items?.enum !== undefined) return items.enum.length > 5 ? "ui-chips" : "ui-checkbox-group";
  if (items?.type === "string") return "ui-chips";
  if (items && (items.type === "object" || items.properties !== undefined || items.$ref !== undefined)) return "ui-repeater";
  if (type === "number" || type === "integer") return "ui-number";
  if (type === "string" && (s.maxLength ?? 0) > 200) return "ui-textarea";
  return "ui-text";
}

registerWidget("badge", "ui-badge-field");
for (const name of ["text", "number", "money", "percent", "date", "time", "datetime", "chips", "search", "date-range", "datetime-range", "time-range", "textarea", "checkbox", "checkbox-group", "segmented", "switch", "password", "email", "url", "autocomplete", "radio-group", "select", "listbox", "tree-select", "cascader", "transfer", "calendar", "month", "quarter", "year", "week", "duration", "timezone", "recurrence", "rich-text", "markdown", "code", "json", "file", "image", "mask", "phone", "otp", "slider", "rating", "color", "signature", "mention", "repeater", "photo", "week-hours", "reference-map"]) registerWidget(name);
