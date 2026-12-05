/**
 * The meta-validator: is a schema well formed? Run by `kernway-ui lint`, by the dev build and by
 * apps at start, so a typo (`x-ui-visibelWhen`, a `$field` to a field that does not exist, a rule
 * nobody registered) fails loudly before any user sees a form.
 */
import { deref } from "./at.ts";
import { parsePointer } from "./pointer.ts";
import { UI_CONDITION_OPS, UI_FORMATS, type UiRegistry, type UiSchema } from "./types.ts";

export interface UiSchemaProblem {
  /** Where in the schema (a JSON Pointer into the schema document). */
  path: string;
  code: string;
  message: string;
}

export interface UiCheckOptions {
  /** Named rules/conditions the app registers; when given, every name used must be among them. */
  registry?: UiRegistry;
  /** Extra `x-ui-*` keywords an app adds (plugins). */
  keywords?: string[];
}

const CORE = [
  "$schema", "$id", "$ref", "$defs", "$comment", "title", "description", "default", "examples", "readOnly", "writeOnly", "deprecated",
  "type", "enum", "const", "minLength", "maxLength", "pattern", "format", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
  "multipleOf", "properties", "required", "additionalProperties", "minProperties", "maxProperties", "items", "minItems", "maxItems",
  "uniqueItems", "widget",
];

/** The `x-ui-*` keywords of the data schema (components.md, backend-contract.md). */
export const UI_KEYWORDS = [
  "x-ui-visibleWhen", "x-ui-readonlyWhen", "x-ui-requiredWhen", "x-ui-validate", "x-ui-asyncValidate", "x-ui-unique", "x-ui-range",
  "x-ui-default", "x-ui-compute", "x-ui-options", "x-ui-roles", "x-ui-timezone", "x-ui-disabledDates", "x-ui-sortable",
  "x-ui-filterable", "x-ui-table", "x-ui-layout", "x-ui-tabs", "x-ui-steps", "x-ui-page", "x-ui-report", "x-ui-form", "x-ui-span", "x-ui-label", "resource",
];

const TYPES = ["string", "number", "integer", "boolean", "object", "array", "null"];
const COUNTS = ["minLength", "maxLength", "minItems", "maxItems", "minProperties", "maxProperties"] as const;
const NUMBERS = ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"] as const;
const PAIRS = [["minLength", "maxLength"], ["minItems", "maxItems"], ["minProperties", "maxProperties"], ["minimum", "maximum"]] as const;

/** Levenshtein distance, for "did you mean". */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0] as number;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j] as number;
      row[j] = Math.min(cur + 1, (row[j - 1] as number) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length] as number;
}

/** A declared field: properties / items only (an open map does not declare names). */
function fieldAt(root: UiSchema, pointer: string): boolean {
  let s: UiSchema | undefined = root;
  for (const t of parsePointer(pointer)) {
    s = deref(root, s);
    if (!s) return false;
    if (s.properties && Object.hasOwn(s.properties, t)) s = s.properties[t];
    // `*`: the same row as the field that refers to it (x-ui-compute, x-ui-default).
    else if (s.items && /^(0|[1-9]\d*|\*)$/.test(t)) s = s.items;
    else return false;
  }
  return true;
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

const GROUP = '{ "title"?, "cols"?, "fields"?, "groups"?, "width"? }';

class Checker {
  readonly problems: UiSchemaProblem[] = [];
  readonly root: UiSchema;
  readonly known: Set<string>;
  readonly registry: UiRegistry | undefined;

  constructor(root: UiSchema, opts: UiCheckOptions) {
    this.root = root;
    this.known = new Set([...CORE, ...UI_KEYWORDS, ...(opts.keywords ?? [])]);
    this.registry = opts.registry;
  }

  /** Names in `list` that are no property here. */
  fieldsKnown(at: string, list: readonly unknown[], names: readonly string[]): void {
    list.forEach((f, j) => names.includes(f as string) || this.add(`${at}/${j}`, "field-unknown", `${JSON.stringify(f)} is not a property here`));
  }

  /** `x-ui-tabs[].groups` (render.ts UiFieldGroup): objects naming properties of this level. */
  groups(at: string, v: unknown, names: readonly string[]): void {
    if (v === undefined) return;
    if (!Array.isArray(v)) return this.add(at, "tabs", GROUP);
    v.forEach((g, i) => {
      const f = isObject(g) ? g["fields"] : 0;
      if (!isObject(g) || (g["title"] !== undefined && typeof g["title"] !== "string") || ["cols", "width"].some((k) => g[k] !== undefined && !((g[k] as number) > 0)) || (f !== undefined && !Array.isArray(f))) return this.add(`${at}/${i}`, "tabs", GROUP);
      this.fieldsKnown(`${at}/${i}/fields`, (f ?? []) as unknown[], names);
      this.groups(`${at}/${i}/groups`, g["groups"], names);
    });
  }

  add(path: string, code: string, message: string): void {
    this.problems.push({ path, code, message });
  }

  /** Does `pointer` name a field of the data this schema describes? */
  fieldExists(pointer: unknown): boolean {
    if (typeof pointer !== "string") return false;
    try {
      return parsePointer(pointer).length === 0 || fieldAt(this.root, pointer);
    } catch {
      return false;
    }
  }

  deref(s: UiSchema | undefined): UiSchema | undefined {
    return deref(this.root, s);
  }

  named(path: string, kind: "rules" | "predicates" | "computes", name: unknown): void {
    if (typeof name !== "string" || name === "") {
      this.add(path, "fn-name", "a function name must be a non-empty string");
      return;
    }
    if (this.registry && !this.registry[kind]?.[name]) {
      this.add(path, "fn-unknown", `no ${kind === "rules" ? "rule" : kind === "predicates" ? "predicate" : "compute function"} named "${name}" is registered`);
    }
  }

  ref(path: string, pointer: unknown): void {
    if (!this.fieldExists(pointer)) this.add(path, "field-unknown", `$field ${JSON.stringify(pointer)} is not a field of this schema`);
  }

  /** Every `{ "$field": … }` inside a value (filters, defaults, ranges). */
  refsIn(path: string, v: unknown): void {
    if (Array.isArray(v)) v.forEach((x, i) => this.refsIn(`${path}/${i}`, x));
    else if (isObject(v)) {
      if (Object.hasOwn(v, "$field")) this.ref(`${path}/$field`, v["$field"]);
      for (const [k, x] of Object.entries(v)) if (k !== "$field") this.refsIn(`${path}/${k}`, x);
    }
  }

  condition(path: string, c: unknown): void {
    if (!isObject(c)) {
      this.add(path, "condition", "a condition is an object: { \"$field\": \"/x\", \"eq\": … } or { \"fn\": \"name\" }");
      return;
    }
    const keys = Object.keys(c);
    if (Object.hasOwn(c, "fn")) {
      if (keys.length !== 1) this.add(path, "condition", "{ \"fn\": … } takes nothing else");
      this.named(`${path}/fn`, "predicates", c["fn"]);
      return;
    }
    if (!Object.hasOwn(c, "$field")) {
      this.add(path, "condition", "a condition needs \"$field\" (or \"fn\")");
      return;
    }
    this.ref(`${path}/$field`, c["$field"]);
    const ops = keys.filter((k) => k !== "$field");
    const bad = ops.filter((k) => !(UI_CONDITION_OPS as readonly string[]).includes(k));
    for (const k of bad) this.add(`${path}/${k}`, "condition", `"${k}" is not a comparison (${UI_CONDITION_OPS.join(", ")})`);
    const good = ops.filter((k) => !bad.includes(k));
    if (good.length !== 1) {
      this.add(path, "condition", `exactly one comparison per condition, found ${good.length}: combine conditions with { "fn": "name" }`);
      return;
    }
    const op = good[0] as string;
    const arg = c[op];
    if ((op === "in" || op === "notIn") && !Array.isArray(arg)) this.add(`${path}/${op}`, "condition", `"${op}" takes an array`);
    if ((op === "empty" || op === "notEmpty") && typeof arg !== "boolean") this.add(`${path}/${op}`, "condition", `"${op}" takes true or false`);
    if (["gt", "gte", "lt", "lte"].includes(op) && typeof arg !== "number" && typeof arg !== "string") {
      this.add(`${path}/${op}`, "condition", `"${op}" takes a number or an ISO date`);
    }
  }

  node(s: unknown, path: string): void {
    if (!isObject(s)) {
      if (typeof s !== "boolean") this.add(path, "schema", "a schema is an object");
      return;
    }
    for (const key of Object.keys(s)) {
      if (this.known.has(key)) continue;
      const near = [...this.known].filter((k) => distance(k.toLowerCase(), key.toLowerCase()) <= 2);
      this.add(`${path}/${key}`, "unknown-keyword", `unknown keyword "${key}"${near.length ? `: did you mean "${near[0]}"?` : ""}`);
    }
    const t = s["type"];
    if (t !== undefined) {
      const list = Array.isArray(t) ? t : [t];
      if (list.length === 0 || list.some((x) => typeof x !== "string" || !TYPES.includes(x))) this.add(`${path}/type`, "type", `type is one of ${TYPES.join(", ")} (or a list of them)`);
    }
    if (s["enum"] !== undefined && (!Array.isArray(s["enum"]) || s["enum"].length === 0)) this.add(`${path}/enum`, "enum", "enum is a non-empty array");
    for (const k of COUNTS) {
      const v = s[k];
      if (v !== undefined && (!Number.isInteger(v) || (v as number) < 0)) this.add(`${path}/${k}`, "count", `${k} is a whole number ≥ 0`);
    }
    for (const k of NUMBERS) if (s[k] !== undefined && typeof s[k] !== "number") this.add(`${path}/${k}`, "number", `${k} is a number`);
    for (const [lo, hi] of PAIRS) {
      if (typeof s[lo] === "number" && typeof s[hi] === "number" && (s[lo] as number) > (s[hi] as number)) this.add(`${path}/${lo}`, "range", `${lo} is above ${hi}`);
    }
    if (s["multipleOf"] !== undefined && !(typeof s["multipleOf"] === "number" && s["multipleOf"] > 0)) this.add(`${path}/multipleOf`, "number", "multipleOf is a number > 0");
    if (s["pattern"] !== undefined) {
      try {
        new RegExp(String(s["pattern"]), "u");
        if (typeof s["pattern"] !== "string") throw new Error("not a string");
      } catch (e) {
        this.add(`${path}/pattern`, "pattern", `pattern is not a valid regular expression: ${(e as Error).message}`);
      }
    }
    if (s["format"] !== undefined && !(UI_FORMATS as readonly unknown[]).includes(s["format"])) this.add(`${path}/format`, "format", `format is one of ${UI_FORMATS.join(", ")}`);
    if (s["$ref"] !== undefined && !this.deref({ $ref: s["$ref"] as string })) this.add(`${path}/$ref`, "ref", `$ref ${JSON.stringify(s["$ref"])} does not point at a schema (only "#/$defs/…")`);

    const tabs = s["x-ui-tabs"];
    if (tabs !== undefined) {
      const names = isObject(s["properties"]) ? Object.keys(s["properties"]) : [];
      if (!Array.isArray(tabs)) this.add(`${path}/x-ui-tabs`, "tabs", "x-ui-tabs is a list of { \"title\": …, \"fields\": [names] }");
      else
        tabs.forEach((tab, i) => {
          const fields = isObject(tab) ? tab["fields"] : undefined;
          const groups = isObject(tab) ? tab["groups"] : undefined;
          if (!isObject(tab) || typeof tab["title"] !== "string" || (fields !== undefined && !Array.isArray(fields)) || (groups !== undefined && !Array.isArray(groups)) || (fields === undefined && groups === undefined)) {
            this.add(`${path}/x-ui-tabs/${i}`, "tabs", `a tab is { "title": "…", "fields": [names] } and/or "groups": [${GROUP}]`);
            return;
          }
          this.fieldsKnown(`${path}/x-ui-tabs/${i}/fields`, fields ?? [], names);
          this.groups(`${path}/x-ui-tabs/${i}/groups`, groups, names);
        });
    }

    if (s["x-ui-disabledDates"] !== undefined && typeof s["x-ui-disabledDates"] !== "string") {
      this.add(`${path}/x-ui-disabledDates`, "disabled-dates", "x-ui-disabledDates is the name of a registered dates function");
    }
    const steps = s["x-ui-steps"];
    if (steps !== undefined) {
      const names = isObject(s["properties"]) ? Object.keys(s["properties"]) : [];
      if (tabs !== undefined) this.add(`${path}/x-ui-steps`, "steps", "an object has x-ui-tabs or x-ui-steps, not both");
      if (!Array.isArray(steps) || steps.length === 0) this.add(`${path}/x-ui-steps`, "steps", "x-ui-steps is a list of { \"title\": …, \"fields\": [names], \"visibleWhen\"?: condition }");
      else
        steps.forEach((step, i) => {
          const fields = isObject(step) ? step["fields"] : undefined;
          if (!isObject(step) || typeof step["title"] !== "string" || !Array.isArray(fields)) {
            this.add(`${path}/x-ui-steps/${i}`, "steps", "a step is { \"title\": \"…\", \"fields\": [names] }");
            return;
          }
          this.fieldsKnown(`${path}/x-ui-steps/${i}/fields`, fields, names);
          if (step["visibleWhen"] !== undefined) {
            if (i === 0) this.add(`${path}/x-ui-steps/0/visibleWhen`, "steps", "the first step is always taken");
            else this.condition(`${path}/x-ui-steps/${i}/visibleWhen`, step["visibleWhen"]);
          }
        });
    }

    const props = s["properties"];
    if (props !== undefined) {
      if (!isObject(props)) this.add(`${path}/properties`, "schema", "properties is an object of schemas");
      else for (const [name, sub] of Object.entries(props)) this.node(sub, `${path}/properties/${name.replaceAll("~", "~0").replaceAll("/", "~1")}`);
    }
    const req = s["required"];
    if (req !== undefined) {
      if (!Array.isArray(req) || req.some((r) => typeof r !== "string")) this.add(`${path}/required`, "required", "required is a list of property names");
      else if (isObject(props)) req.forEach((r, i) => !Object.hasOwn(props, r) && this.add(`${path}/required/${i}`, "required", `"${r}" is required but not in properties`));
    }
    if (s["additionalProperties"] !== undefined && typeof s["additionalProperties"] !== "boolean") this.node(s["additionalProperties"], `${path}/additionalProperties`);
    if (s["items"] !== undefined) this.node(s["items"], `${path}/items`);
    if (s["$defs"] !== undefined) {
      if (!isObject(s["$defs"])) this.add(`${path}/$defs`, "schema", "$defs is an object of schemas");
      else for (const [name, sub] of Object.entries(s["$defs"])) this.node(sub, `${path}/$defs/${name}`);
    }

    for (const k of ["x-ui-visibleWhen", "x-ui-readonlyWhen", "x-ui-requiredWhen"]) if (s[k] !== undefined) this.condition(`${path}/${k}`, s[k]);
    const v = s["x-ui-validate"];
    if (v !== undefined) {
      if (typeof v === "string") this.named(`${path}/x-ui-validate`, "rules", v);
      else if (isObject(v)) {
        this.named(`${path}/x-ui-validate/fn`, "rules", v["fn"]);
        if (v["fields"] !== undefined) {
          if (!Array.isArray(v["fields"])) this.add(`${path}/x-ui-validate/fields`, "fields", "fields is a list of $field pointers");
          else v["fields"].forEach((f, i) => this.ref(`${path}/x-ui-validate/fields/${i}`, f));
        }
      } else this.add(`${path}/x-ui-validate`, "fn-name", "x-ui-validate is a rule name or { \"fn\": name, \"fields\": [...] }");
    }
    const a = s["x-ui-asyncValidate"];
    if (a !== undefined) {
      if (!isObject(a)) this.add(`${path}/x-ui-asyncValidate`, "fn-name", "x-ui-asyncValidate is { \"fn\"?: name, \"debounce\"?: ms } (no fn: the server checks)");
      else {
        if (a["fn"] !== undefined) this.named(`${path}/x-ui-asyncValidate/fn`, "rules", a["fn"]);
        if (a["debounce"] !== undefined && !(Number.isInteger(a["debounce"]) && (a["debounce"] as number) >= 0)) this.add(`${path}/x-ui-asyncValidate/debounce`, "count", "debounce is milliseconds ≥ 0");
      }
    }
    const r = s["x-ui-range"];
    if (r !== undefined) {
      if (!isObject(r)) this.add(`${path}/x-ui-range`, "range", "x-ui-range is an object");
      else {
        if (r["maxSpanDays"] !== undefined && !(typeof r["maxSpanDays"] === "number" && r["maxSpanDays"] > 0)) this.add(`${path}/x-ui-range/maxSpanDays`, "range", "maxSpanDays is a number > 0");
        for (const k of ["openEnded", "overnight"]) {
          if (r[k] !== undefined && typeof r[k] !== "boolean") this.add(`${path}/x-ui-range/${k}`, "range", `${k} is true or false`);
        }
        if (r["overnight"] === true && s.format !== "time") this.add(`${path}/x-ui-range/overnight`, "range", "overnight is for time ranges (format time)");
        for (const k of ["min", "max"]) {
          const b = r[k];
          if (b !== undefined && typeof b !== "string" && !isObject(b)) this.add(`${path}/x-ui-range/${k}`, "range", `${k} is a date or { "$field": … }`);
        }
        this.refsIn(`${path}/x-ui-range`, r);
      }
    }
    for (const k of ["x-ui-default", "x-ui-options"]) if (s[k] !== undefined) this.refsIn(`${path}/${k}`, s[k]);
    const roles = s["x-ui-roles"];
    if (roles !== undefined) {
      const lists = isObject(roles) && Object.entries(roles).every(([k, v]) => (k === "hidden" || k === "readonly") && Array.isArray(v) && v.every((x) => typeof x === "string"));
      if (!lists) this.add(`${path}/x-ui-roles`, "roles", 'x-ui-roles is { "hidden"?: [role, …], "readonly"?: [role, …] }');
    }
    const c = s["x-ui-compute"];
    if (c !== undefined) {
      if (!isObject(c)) this.add(`${path}/x-ui-compute`, "fn-name", "x-ui-compute is { \"fn\": name, \"deps\": [...] }");
      else {
        this.named(`${path}/x-ui-compute/fn`, "computes", c["fn"]);
        if (!Array.isArray(c["deps"])) this.add(`${path}/x-ui-compute/deps`, "fields", "deps is a list of $field pointers");
        else c["deps"].forEach((d, i) => this.ref(`${path}/x-ui-compute/deps/${i}`, d));
      }
    }
  }
}

/** Every problem of `schema`, in document order; [] when it is well formed. */
export function checkSchema(schema: unknown, opts: UiCheckOptions = {}): UiSchemaProblem[] {
  const c = new Checker((isObject(schema) ? schema : {}) as UiSchema, opts);
  c.node(schema, "");
  return c.problems;
}
