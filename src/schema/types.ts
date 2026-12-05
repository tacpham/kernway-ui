import type { UiPointer } from "./pointer.ts";

/** A reference to another field's value: `{ "$field": "/province" }`. */
export interface UiFieldRef {
  $field: UiPointer;
}

/** The comparisons a `*When` may use: exactly one, on exactly one `$field`. */
export const UI_CONDITION_OPS = ["eq", "ne", "in", "notIn", "empty", "notEmpty", "gt", "gte", "lt", "lte"] as const;
export type UiConditionOp = (typeof UI_CONDITION_OPS)[number];

/** `{ "$field": "/type", "eq": "company" }`, or a named function `{ "fn": "isVip" }`. */
export type UiCondition = ({ $field: UiPointer } & Partial<Record<UiConditionOp, unknown>>) | { fn: string };

export type UiJsonType = "string" | "number" | "integer" | "boolean" | "object" | "array" | "null";

/**
 * The data schema: the subset of JSON Schema 2020-12 kernway-ui validates, plus `x-ui-*` keywords.
 * The same schema runs in the browser and on the server (backend-contract.md section 4).
 */
export interface UiSchema {
  $schema?: string;
  $id?: string;
  $ref?: string;
  $defs?: Record<string, UiSchema>;
  $comment?: string;
  title?: string;
  description?: string;
  default?: unknown;
  examples?: unknown[];
  readOnly?: boolean;
  writeOnly?: boolean;
  deprecated?: boolean;

  type?: UiJsonType | UiJsonType[];
  enum?: unknown[];
  const?: unknown;

  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: UiFormat;

  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  multipleOf?: number;

  properties?: Record<string, UiSchema>;
  required?: string[];
  additionalProperties?: boolean | UiSchema;
  minProperties?: number;
  maxProperties?: number;

  items?: UiSchema;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;

  /** The widget that edits it: "money" → <ui-money>. */
  widget?: string;
  "x-ui-visibleWhen"?: UiCondition;
  "x-ui-readonlyWhen"?: UiCondition;
  "x-ui-requiredWhen"?: UiCondition;
  /** A named rule, or a rule over several fields whose errors go to `fields`. */
  "x-ui-validate"?: string | { fn: string; fields?: UiPointer[] };
  /** A check while typing: the registry's rule `fn` (it may return a promise), or without it the server. */
  "x-ui-asyncValidate"?: { fn?: string; debounce?: number };
  "x-ui-unique"?: boolean;
  "x-ui-range"?: UiRange;
  /** Days that cannot be chosen: the name of a `registry.dates` function. */
  "x-ui-disabledDates"?: string;
  /** A wizard over the object's properties (schema/steps.ts). */
  "x-ui-steps"?: { title: string; fields: string[]; visibleWhen?: UiCondition }[];
  [key: `x-ui-${string}`]: unknown;
}

/** Rules of a `{ from, to }` value (components.md 4.2). */
export interface UiRange {
  min?: string | UiFieldRef;
  max?: string | UiFieldRef;
  maxSpanDays?: number;
  openEnded?: boolean;
  /** Time ranges only: `to` before `from` crosses midnight (22:00 to 06:00). */
  overnight?: boolean;
  presets?: string[];
}

export const UI_FORMATS = ["email", "date", "time", "date-time", "duration", "uri", "uuid"] as const;
export type UiFormat = (typeof UI_FORMATS)[number];

/**
 * One validation error, as the server returns it too (backend-contract.md section 3).
 * `code` is the keyword's name (`required`, `minimum`…) or `x-ui-*`; `params` holds what the
 * message needs, keyed like the keyword: `{ "minimum": 1 }`.
 */
export interface UiError {
  path: UiPointer;
  code: string;
  params?: Record<string, unknown>;
}

/** What a named rule gets: the value at its place and a way to read any other field. */
export interface UiRuleContext {
  /** Where the rule runs (the field's pointer). */
  path: UiPointer;
  /** The whole data. */
  root: unknown;
  /** The value of another field (an absolute pointer). */
  get(pointer: UiPointer): unknown;
}

/** A rule's verdict: nothing when valid, else one or more errors (code/path default to the rule). */
export type UiRuleResult = void | null | undefined | false | Partial<UiError> | Partial<UiError>[];

export type UiRule = (value: unknown, ctx: UiRuleContext) => UiRuleResult;

/** A named condition (`{ "fn": "isVip" }`): true or false from the whole data. */
export type UiPredicate = (root: unknown) => boolean;

/** The named functions a schema may call. Missing names are schema errors, never skipped. */
export interface UiRegistry {
  rules?: Record<string, UiRule>;
  predicates?: Record<string, UiPredicate>;
  /** `x-ui-compute`: the value from the values of `deps`, in order. */
  computes?: Record<string, (...deps: unknown[]) => unknown>;
  /** `x-ui-disabledDates`: true for a day ("YYYY-MM-DD") that cannot be chosen (a holiday). */
  dates?: Record<string, (day: string) => boolean>;
}
