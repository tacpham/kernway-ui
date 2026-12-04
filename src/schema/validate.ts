/**
 * The data validator: one function, the same in the browser and on a JS server.
 * Other servers implement the same rules and prove it with conformance/ (backend-contract.md 4).
 *
 * Rules worth knowing (all covered by conformance vectors):
 * - `required` (and `x-ui-requiredWhen`) fails for a missing key, `null` and `""`.
 * - A field whose `x-ui-visibleWhen` is false, or that sits in an `x-ui-steps` step whose
 *   `visibleWhen` is false, is neither required nor validated.
 * - A value of the wrong `type` reports only `type`: no follow-up errors on it.
 * - `minLength`/`maxLength` count Unicode code points, not UTF-16 units.
 * - `date-time` is UTC with `Z` (`2026-12-02T07:30:00Z`); `time` is `HH:MM` or `HH:MM:SS`.
 * - Named rules that are not registered throw: a rule is never skipped silently.
 */
import { skippedFields } from "./steps.ts";
import { evaluate, isEmpty, jsonEqual } from "./condition.ts";
import { escapeToken, getAt } from "./pointer.ts";
import type { UiError, UiFieldRef, UiJsonType, UiRange, UiRegistry, UiRuleContext, UiRuleResult, UiSchema } from "./types.ts";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const FORMATS: Record<string, (s: string) => boolean> = {
  email: (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s),
  date: (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && validDate(s),
  time: (s) => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(s),
  "date-time": (s) => /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,9})?Z$/.test(s) && validDate(s.slice(0, 10)),
  // ISO 8601 durations of days, hours, minutes, seconds (no years, months, weeks: their length varies).
  duration: (s) => /^P(?:\d+(?:\.\d+)?D)?(?:T(?:\d+(?:\.\d+)?H)?(?:\d+(?:\.\d+)?M)?(?:\d+(?:\.\d+)?S)?)?$/.test(s) && s !== "P" && !s.endsWith("T"),
  uri: (s) => /^[A-Za-z][A-Za-z0-9+.-]*:\S+$/.test(s),
  uuid: (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s),
};

function validDate(s: string): boolean {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** The JSON type of a value ("integer" is reported as "integer" when it is one). */
export function jsonType(v: unknown): UiJsonType | "undefined" | "invalid" {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  switch (typeof v) {
    case "string":
      return "string";
    case "boolean":
      return "boolean";
    case "number":
      return !Number.isFinite(v) ? "invalid" : Number.isInteger(v) ? "integer" : "number";
    case "object":
      return "object";
    case "undefined":
      return "undefined";
    default:
      return "invalid";
  }
}

function typeMatches(want: UiJsonType, have: ReturnType<typeof jsonType>): boolean {
  return want === have || (want === "number" && have === "integer");
}

function missing(v: unknown): boolean {
  return v === undefined || v === null || v === "";
}

/** Milliseconds of a date ("2026-12-02", taken as UTC midnight) or date-time; NaN when neither. */
/** "14:30" or "14:30:15" → minutes after midnight; NaN when it is not a time. */
function minutes(s: unknown): number {
  if (typeof s !== "string" || !FORMATS["time"]!(s)) return Number.NaN;
  const [h, m, sec] = s.split(":").map(Number) as [number, number, number?];
  return h * 60 + m + (sec ?? 0) / 60;
}

function instant(s: unknown): number {
  if (typeof s !== "string") return Number.NaN;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : Date.parse(s);
}

class Run {
  readonly errors: UiError[] = [];
  readonly root: unknown;
  readonly rootSchema: UiSchema;
  readonly registry: UiRegistry;

  constructor(rootSchema: UiSchema, root: unknown, registry: UiRegistry) {
    this.rootSchema = rootSchema;
    this.root = root;
    this.registry = registry;
  }

  add(path: string, code: string, params?: Record<string, unknown>): void {
    this.errors.push(params ? { path, code, params } : { path, code });
  }

  resolve(ref: string): UiSchema {
    if (!ref.startsWith("#")) throw new Error(`UI1106: only local $ref ("#/$defs/…") is supported: ${ref}`);
    const target = getAt(this.rootSchema, ref.slice(1));
    if (target === null || typeof target !== "object") throw new Error(`UI1107: $ref ${ref} points at nothing`);
    return target as UiSchema;
  }

  refValue(v: string | UiFieldRef | undefined): unknown {
    return v !== null && typeof v === "object" && "$field" in v ? getAt(this.root, v.$field) : v;
  }

  node(schema: UiSchema, value: unknown, path: string, depth = 0): void {
    if (depth > 64) throw new Error(`UI1108: schema nests deeper than 64 levels at ${path || "/"} (a $ref loop?)`);
    if (value === undefined) return;
    if (schema.$ref !== undefined) this.node(this.resolve(schema.$ref), value, path, depth + 1);

    const have = jsonType(value);
    if (schema.type !== undefined) {
      const wants = Array.isArray(schema.type) ? schema.type : [schema.type];
      if (!wants.some((w) => typeMatches(w, have))) {
        this.add(path, "type", { type: schema.type });
        return;
      }
    }
    if (schema.enum !== undefined && !schema.enum.some((e) => jsonEqual(e, value))) this.add(path, "enum", { enum: schema.enum });
    if (Object.hasOwn(schema, "const") && !jsonEqual(schema.const, value)) this.add(path, "const", { const: schema.const });

    if (typeof value === "string") this.string(schema, value, path);
    if (typeof value === "number") this.number(schema, value, path);
    if (have === "object") this.object(schema, value as Record<string, unknown>, path, depth);
    if (have === "array") this.array(schema, value as unknown[], path, depth);
    if (schema["x-ui-range"] !== undefined) this.range(schema, value, path);
    if (schema["x-ui-disabledDates"] !== undefined) this.disabledDates(schema, value, path);
    if (schema["x-ui-validate"] !== undefined) this.rule(schema, value, path);
  }

  string(s: UiSchema, v: string, path: string): void {
    const length = [...v].length;
    if (s.minLength !== undefined && length < s.minLength) this.add(path, "minLength", { minLength: s.minLength });
    if (s.maxLength !== undefined && length > s.maxLength) this.add(path, "maxLength", { maxLength: s.maxLength });
    if (s.pattern !== undefined && !new RegExp(s.pattern, "u").test(v)) this.add(path, "pattern", { pattern: s.pattern });
    if (s.format !== undefined) {
      const check = FORMATS[s.format];
      if (!check) throw new Error(`UI1109: unknown format "${s.format}"`);
      if (!check(v)) this.add(path, "format", { format: s.format });
    }
  }

  number(s: UiSchema, v: number, path: string): void {
    if (s.minimum !== undefined && v < s.minimum) this.add(path, "minimum", { minimum: s.minimum });
    if (s.maximum !== undefined && v > s.maximum) this.add(path, "maximum", { maximum: s.maximum });
    if (s.exclusiveMinimum !== undefined && v <= s.exclusiveMinimum) this.add(path, "exclusiveMinimum", { exclusiveMinimum: s.exclusiveMinimum });
    if (s.exclusiveMaximum !== undefined && v >= s.exclusiveMaximum) this.add(path, "exclusiveMaximum", { exclusiveMaximum: s.exclusiveMaximum });
    if (s.multipleOf !== undefined) {
      const q = v / s.multipleOf;
      // 0.3 / 0.1 is 2.9999999999999996: allow the rounding of binary fractions.
      if (Math.abs(q - Math.round(q)) > 1e-9 * Math.max(1, Math.abs(q))) this.add(path, "multipleOf", { multipleOf: s.multipleOf });
    }
  }

  object(s: UiSchema, v: Record<string, unknown>, path: string, depth: number): void {
    const props = s.properties ?? {};
    const required = new Set(s.required ?? []);
    const skipped = skippedFields(s, this.root, this.registry);
    const hidden = new Set<string>();
    for (const [name, sub] of Object.entries(props)) {
      const at = `${path}/${escapeToken(name)}`;
      const visible = sub["x-ui-visibleWhen"];
      if (skipped.has(name) || (visible !== undefined && !evaluate(visible, this.root, this.registry))) {
        hidden.add(name);
        continue;
      }
      const when = sub["x-ui-requiredWhen"];
      const needed = required.has(name) || (when !== undefined && evaluate(when, this.root, this.registry));
      if (needed && missing(v[name])) {
        this.add(at, "required");
        continue;
      }
      this.node(sub, v[name], at, depth + 1);
    }
    for (const name of required) {
      if (!Object.hasOwn(props, name) && missing(v[name])) this.add(`${path}/${escapeToken(name)}`, "required");
    }
    const extra = s.additionalProperties;
    if (extra !== undefined && extra !== true) {
      for (const name of Object.keys(v)) {
        if (Object.hasOwn(props, name) || hidden.has(name)) continue;
        const at = `${path}/${escapeToken(name)}`;
        if (extra === false) this.add(at, "additionalProperties", { additionalProperties: false });
        else this.node(extra, v[name], at, depth + 1);
      }
    }
    const count = Object.keys(v).length;
    if (s.minProperties !== undefined && count < s.minProperties) this.add(path, "minProperties", { minProperties: s.minProperties });
    if (s.maxProperties !== undefined && count > s.maxProperties) this.add(path, "maxProperties", { maxProperties: s.maxProperties });
  }

  array(s: UiSchema, v: unknown[], path: string, depth: number): void {
    if (s.minItems !== undefined && v.length < s.minItems) this.add(path, "minItems", { minItems: s.minItems });
    if (s.maxItems !== undefined && v.length > s.maxItems) this.add(path, "maxItems", { maxItems: s.maxItems });
    if (s.uniqueItems === true) {
      for (let j = 1; j < v.length; j++) {
        if (v.slice(0, j).some((x) => jsonEqual(x, v[j]))) {
          this.add(`${path}/${j}`, "uniqueItems", { uniqueItems: true });
        }
      }
    }
    if (s.items !== undefined) v.forEach((item, i) => this.node(s.items as UiSchema, item, `${path}/${i}`, depth + 1));
  }

  range(s: UiSchema, v: unknown, path: string): void {
    if (v === null || typeof v !== "object" || Array.isArray(v)) {
      this.add(path, "type", { type: "object" });
      return;
    }
    const r = s["x-ui-range"] ?? {};
    const { from, to } = v as { from?: unknown; to?: unknown };
    if (!r.openEnded) {
      if (missing(from)) this.add(`${path}/from`, "required");
      if (missing(to)) this.add(`${path}/to`, "required");
    }
    if (s.format === "time") return this.timeRange(r, from, to, path);
    const f = instant(from);
    const t = instant(to);
    if (!missing(from) && Number.isNaN(f)) this.add(`${path}/from`, "format", { format: "date-time" });
    if (!missing(to) && Number.isNaN(t)) this.add(`${path}/to`, "format", { format: "date-time" });
    if (!Number.isNaN(f) && !Number.isNaN(t)) {
      if (f > t) this.add(path, "x-ui-range", { rule: "order" });
      else if (r.maxSpanDays !== undefined && (t - f) / DAY_MS > r.maxSpanDays) this.add(path, "x-ui-range", { rule: "maxSpanDays", maxSpanDays: r.maxSpanDays });
    }
    const min = instant(this.refValue(r.min));
    const max = instant(this.refValue(r.max));
    if (!Number.isNaN(min) && !Number.isNaN(f) && f < min) this.add(`${path}/from`, "x-ui-range", { rule: "min", min: this.refValue(r.min) });
    if (!Number.isNaN(max) && !Number.isNaN(t) && t > max) this.add(`${path}/to`, "x-ui-range", { rule: "max", max: this.refValue(r.max) });
  }

  /**
   * `x-ui-disabledDates`: a date (format "date") or the days a date range touches at its ends (its
   * `from`, and the day before its `to`, which is the day after the last one) must not be blocked.
   */
  disabledDates(s: UiSchema, v: unknown, path: string): void {
    const name = s["x-ui-disabledDates"] as string;
    const blocked = this.registry.dates?.[name];
    if (!blocked) throw new Error(`UI1110: no dates function named "${name}" is registered (x-ui-disabledDates at ${path || "/"})`);
    const check = (day: unknown, at: string): void => {
      if (typeof day === "string" && DAY.test(day) && blocked(day)) this.add(at, "x-ui-disabledDates", { date: day });
    };
    if (s["x-ui-range"] === undefined) return check(v, path);
    if (s.format === "time" || v === null || typeof v !== "object") return;
    const { from, to } = v as { from?: unknown; to?: unknown };
    check(from, `${path}/from`);
    if (typeof to === "string" && DAY.test(to)) {
      const last = new Date(`${to}T00:00:00Z`);
      last.setUTCDate(last.getUTCDate() - 1);
      check(last.toISOString().slice(0, 10), `${path}/to`);
    }
  }

  /** Times of one day ("09:00"); with `overnight`, `to` before `from` runs past midnight. */
  timeRange(r: UiRange, from: unknown, to: unknown, path: string): void {
    const f = minutes(from);
    const t = minutes(to);
    if (!missing(from) && Number.isNaN(f)) this.add(`${path}/from`, "format", { format: "time" });
    if (!missing(to) && Number.isNaN(t)) this.add(`${path}/to`, "format", { format: "time" });
    if (!r.overnight && f > t) this.add(path, "x-ui-range", { rule: "order" });
    const min = minutes(this.refValue(r.min));
    const max = minutes(this.refValue(r.max));
    if (f < min) this.add(`${path}/from`, "x-ui-range", { rule: "min", min: this.refValue(r.min) });
    if (t > max) this.add(`${path}/to`, "x-ui-range", { rule: "max", max: this.refValue(r.max) });
  }

  rule(s: UiSchema, v: unknown, path: string): void {
    const spec = s["x-ui-validate"];
    const name = typeof spec === "string" ? spec : (spec?.fn ?? "");
    const fn = this.registry.rules?.[name];
    if (!fn) throw new Error(`UI1105: no rule named "${name}" is registered (x-ui-validate at ${path || "/"})`);
    const at = typeof spec === "object" && spec.fields?.[0] !== undefined ? spec.fields[0] : path;
    const ctx: UiRuleContext = { path, root: this.root, get: (p) => getAt(this.root, p) };
    const out: UiRuleResult = fn(v, ctx);
    if (!out) return;
    for (const e of Array.isArray(out) ? out : [out]) {
      this.add(e.path ?? at, e.code ?? "x-ui-validate", { rule: name, ...e.params });
    }
  }
}

/**
 * Validates `data` against `schema`. Returns every error, in schema order; [] when valid.
 * `registry` holds the named rules (`x-ui-validate`) and conditions (`{ "fn": … }`) it calls.
 */
export function validate(schema: UiSchema, data: unknown, registry: UiRegistry = {}): UiError[] {
  const run = new Run(schema, data, registry);
  if (data === undefined) {
    run.add("", "required");
    return run.errors;
  }
  run.node(schema, data, "");
  return run.errors;
}

/** True when `data` is valid. */
export function isValid(schema: UiSchema, data: unknown, registry: UiRegistry = {}): boolean {
  return validate(schema, data, registry).length === 0;
}

export { isEmpty };
