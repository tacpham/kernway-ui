/**
 * The parts of ui-designer that need no DOM: the kinds of field offered, a form as a list of fields,
 * and the round trip between that list and plain JSON schema. Keywords the designer does not edit
 * are kept as they were (`extra`), so a schema opened and saved again loses nothing.
 */
import type { UiCondition, UiSchema } from "../../schema/types.ts";

export interface UiFieldKind {
  kind: string;
  /** The schema a new field of this kind starts from. */
  base: UiSchema;
  /** "text": minLength/maxLength; "number": minimum/maximum; "items": minItems/maxItems. */
  limits?: "text" | "number" | "items";
  /** Options to pick from (enum). */
  options?: "one" | "many";
}

export const KINDS: UiFieldKind[] = [
  { kind: "text", base: { type: "string" }, limits: "text" },
  { kind: "textarea", base: { type: "string", widget: "textarea" }, limits: "text" },
  { kind: "email", base: { type: "string", format: "email" } },
  { kind: "phone", base: { type: "string", widget: "phone" } },
  { kind: "url", base: { type: "string", format: "uri" } },
  { kind: "number", base: { type: "number" }, limits: "number" },
  { kind: "integer", base: { type: "integer" }, limits: "number" },
  { kind: "money", base: { type: "number", widget: "money" }, limits: "number" },
  { kind: "date", base: { type: "string", format: "date" } },
  { kind: "datetime", base: { type: "string", format: "date-time" } },
  { kind: "time", base: { type: "string", format: "time" } },
  { kind: "choice", base: { type: "string", enum: [] }, options: "one" },
  { kind: "choices", base: { type: "array", items: { type: "string", enum: [] }, uniqueItems: true }, options: "many", limits: "items" },
  { kind: "checkbox", base: { type: "boolean" } },
  { kind: "switch", base: { type: "boolean", widget: "switch" } },
  { kind: "rating", base: { type: "integer", widget: "rating", minimum: 1, maximum: 5 } },
  { kind: "color", base: { type: "string", widget: "color" } },
  { kind: "rich-text", base: { type: "string", widget: "rich-text" } },
];

export interface UiOptionItem {
  value: string;
  label: string;
}

export interface UiDesignField {
  key: string;
  /** A kind of KINDS, or "custom" for a schema the designer does not know (kept whole). */
  kind: string;
  /** Empty: the form shows the key. */
  title: string;
  description?: string;
  required?: boolean;
  options?: UiOptionItem[];
  min?: number;
  max?: number;
  /** Shown only when another field equals a value. */
  visibleWhen?: { field: string; eq: string | number | boolean };
  /** Every other keyword, kept as it came. */
  extra?: Record<string, unknown>;
}

export interface UiDesign {
  title?: string;
  description?: string;
  fields: UiDesignField[];
  extra?: Record<string, unknown>;
}

export const kindOf = (name: string): UiFieldKind | undefined => KINDS.find((k) => k.kind === name);

const LIMIT_KEYS = { text: ["minLength", "maxLength"], number: ["minimum", "maximum"], items: ["minItems", "maxItems"] } as const;
const OWN = new Set(["title", "description", "x-ui-visibleWhen", "x-ui-options"]);

/** A field key from a title: "Phone number" → "phoneNumber", not one of `taken`. */
export function keyFrom(title: string, taken: Iterable<string> = []): string {
  const words = title.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  let key = words.map((w, i) => (i ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join("") || "field";
  if (/^\d/.test(key)) key = `f${key}`;
  const used = new Set(taken);
  if (!used.has(key)) return key;
  let n = 2;
  while (used.has(`${key}${n}`)) n++;
  return `${key}${n}`;
}

/** A new field of `kind`, with a title and key not yet used. */
export function newField(kind: string, title: string, taken: Iterable<string>): UiDesignField {
  const k = kindOf(kind);
  return { key: keyFrom(title, taken), kind, title, ...(k?.options ? { options: [{ value: "option1", label: "Option 1" }, { value: "option2", label: "Option 2" }] } : {}) };
}

/** Which kind a property schema is (the first whose base it matches), or "custom". */
export function detectKind(s: UiSchema): string {
  const type = Array.isArray(s.type) ? s.type.find((x) => x !== "null") : s.type;
  const items = s.items as UiSchema | undefined;
  if (type === "array" && items?.enum) return "choices";
  if (s.enum && (type === "string" || type === undefined)) return "choice";
  if (s.widget) return kindOf(s.widget)?.base.widget === s.widget ? s.widget : "custom";
  if (type === "string") return s.format === "email" ? "email" : s.format === "uri" ? "url" : s.format === "date" ? "date" : s.format === "date-time" ? "datetime" : s.format === "time" ? "time" : s.format ? "custom" : "text";
  if (type === "number") return "number";
  if (type === "integer") return "integer";
  if (type === "boolean") return "checkbox";
  return "custom";
}

/** A property's schema from a field. */
export function fieldSchema(f: UiDesignField): UiSchema {
  const k = kindOf(f.kind);
  const out: Record<string, unknown> = { ...(k ? structuredClone(k.base) : {}), ...(f.extra ?? {}) };
  if (f.title) out["title"] = f.title;
  if (f.description) out["description"] = f.description;
  if (k?.limits) {
    const [lo, hi] = LIMIT_KEYS[k.limits];
    delete out[lo];
    delete out[hi];
    if (f.min !== undefined) out[lo] = f.min;
    if (f.max !== undefined) out[hi] = f.max;
    if (k.kind === "rating" && f.min === undefined && f.max === undefined) Object.assign(out, { minimum: 1, maximum: 5 });
  }
  if (k?.options) {
    const values = (f.options ?? []).map((o) => o.value);
    const labels = Object.fromEntries((f.options ?? []).filter((o) => o.label && o.label !== o.value).map((o) => [o.value, o.label]));
    if (k.options === "one") out["enum"] = values;
    else out["items"] = { ...((out["items"] as object) ?? {}), type: "string", enum: values };
    const opts = { ...((f.extra?.["x-ui-options"] as Record<string, unknown>) ?? {}) };
    delete opts["labels"];
    if (Object.keys(labels).length) opts["labels"] = labels;
    if (Object.keys(opts).length) out["x-ui-options"] = opts;
    else delete out["x-ui-options"];
  }
  if (f.visibleWhen?.field) out["x-ui-visibleWhen"] = { $field: `/${f.visibleWhen.field}`, eq: f.visibleWhen.eq } satisfies UiCondition;
  return out as UiSchema;
}

/** The form's schema: an object with a property per field, in order. */
export function toSchema(d: UiDesign): UiSchema {
  const required = d.fields.filter((f) => f.required).map((f) => f.key);
  return {
    ...(d.extra ?? {}),
    type: "object",
    ...(d.title ? { title: d.title } : {}),
    ...(d.description ? { description: d.description } : {}),
    ...(required.length ? { required } : {}),
    properties: Object.fromEntries(d.fields.map((f) => [f.key, fieldSchema(f)])),
  } as UiSchema;
}

/** A form from a schema: an object's properties become fields; other keywords are kept. */
export function fromSchema(schema: UiSchema): UiDesign {
  const { title, description, properties = {}, required = [], type: _type, ...rest } = schema;
  const fields = Object.entries(properties).map(([key, s]): UiDesignField => {
    const kind = detectKind(s);
    const k = kindOf(kind);
    const extra: Record<string, unknown> = {};
    const base = (k?.base ?? {}) as Record<string, unknown>;
    const limits = k?.limits ? (LIMIT_KEYS[k.limits] as readonly string[]) : [];
    for (const [name, v] of Object.entries(s)) {
      if (OWN.has(name) || limits.includes(name)) continue;
      if (k?.options && (name === "enum" || name === "items")) continue;
      if (name in base && JSON.stringify(base[name]) === JSON.stringify(v)) continue;
      extra[name] = v;
    }
    const opts = s["x-ui-options"] as Record<string, unknown> | undefined;
    if (opts && (!k?.options || Object.keys(opts).some((x) => x !== "labels"))) extra["x-ui-options"] = opts;
    if (kind === "custom") Object.assign(extra, Object.fromEntries(Object.entries(s).filter(([n]) => n !== "title" && n !== "description")));
    const labels = (opts?.["labels"] ?? {}) as Record<string, string>;
    const values = (k?.options === "many" ? (s.items as UiSchema | undefined)?.enum : s.enum) ?? [];
    const [lo, hi] = limits;
    const sv = s as Record<string, unknown>;
    const when = s["x-ui-visibleWhen"] as { $field?: string; eq?: unknown } | undefined;
    const simpleWhen = when && typeof when.$field === "string" && Object.keys(when).length === 2 && ["string", "number", "boolean"].includes(typeof when.eq);
    if (when && !simpleWhen) extra["x-ui-visibleWhen"] = when;
    return {
      key,
      kind,
      title: s.title ?? "",
      ...(s.description ? { description: s.description } : {}),
      ...(required.includes(key) ? { required: true } : {}),
      ...(k?.options ? { options: values.map((v) => ({ value: String(v), label: labels[String(v)] ?? String(v) })) } : {}),
      ...(lo && typeof sv[lo] === "number" && !(kind === "rating" && sv[lo] === 1 && sv[hi!] === 5) ? { min: sv[lo] as number } : {}),
      ...(hi && typeof sv[hi] === "number" && !(kind === "rating" && sv[lo!] === 1 && sv[hi] === 5) ? { max: sv[hi] as number } : {}),
      ...(simpleWhen ? { visibleWhen: { field: when.$field!.replace(/^\//, ""), eq: when.eq as string | number | boolean } } : {}),
      ...(Object.keys(extra).length ? { extra } : {}),
    };
  });
  return { ...(title ? { title } : {}), ...(description ? { description } : {}), fields, ...(Object.keys(rest).length ? { extra: rest } : {}) };
}

export interface UiDesignProblem {
  key: string;
  code: "key" | "duplicate" | "options" | "range" | "when";
}

/** What would make a bad schema: keys, duplicates, a choice with no options, min over max, a condition on an unknown field. */
export function problems(d: UiDesign): UiDesignProblem[] {
  const out: UiDesignProblem[] = [];
  const seen = new Set<string>();
  for (const f of d.fields) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(f.key)) out.push({ key: f.key, code: "key" });
    else if (seen.has(f.key)) out.push({ key: f.key, code: "duplicate" });
    seen.add(f.key);
    if (kindOf(f.kind)?.options && !(f.options ?? []).some((o) => o.value !== "")) out.push({ key: f.key, code: "options" });
    if (f.min !== undefined && f.max !== undefined && f.min > f.max) out.push({ key: f.key, code: "range" });
    if (f.visibleWhen && !d.fields.some((o) => o.key === f.visibleWhen!.field && o !== f)) out.push({ key: f.key, code: "when" });
  }
  return out;
}
