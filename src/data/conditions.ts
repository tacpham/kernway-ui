/**
 * Conditions a user builds (a table's advanced filter, components.md 2.10): groups that match all or
 * any of their items, an item being a condition on one field or a group inside. This is query data
 * sent to the server (backend-contract.md 2: `$and` / `$or`), never logic in a schema. DOM-free.
 *
 *   { match: "any", items: [{ field: "total", op: "gte", value: 100 }, { field: "vip", op: "eq", value: true }] }
 *   → { $or: [{ total: { gte: 100 } }, { vip: true }] }
 */
import { UI_FILTER_CONDITIONS, UI_FILTER_DEPTH, type UiFilter } from "./types.ts";
import type { UiSchema } from "../schema/types.ts";

/** `empty` / `filled` are the contract's `null=true` / `null=false`; `in` takes a list. */
export type UiConditionOp = "eq" | "ne" | "lt" | "lte" | "gt" | "gte" | "in" | "contains" | "empty" | "filled";

export interface UiCondition {
  field: string;
  op: UiConditionOp;
  value?: unknown;
}

export interface UiConditionGroup {
  match: "all" | "any";
  items: (UiCondition | UiConditionGroup)[];
}

/** What a field's values are, for the operators and the input offered. */
export type UiConditionKind = "text" | "number" | "date" | "datetime" | "boolean" | "choice";

export const isGroup = (x: UiCondition | UiConditionGroup): x is UiConditionGroup => "items" in x;

/** The kind of a field from its schema. */
export function conditionKind(schema: UiSchema): UiConditionKind {
  if (Array.isArray(schema.enum)) return "choice";
  if (schema.type === "boolean") return "boolean";
  if (schema.type === "number" || schema.type === "integer") return "number";
  if (schema.format === "date") return "date";
  if (schema.format === "date-time") return "datetime";
  return "text";
}

/** The operators that make sense for a kind, the first being the default. */
export function conditionOps(kind: UiConditionKind): UiConditionOp[] {
  switch (kind) {
    case "number":
    case "date":
    case "datetime":
      return ["eq", "ne", "gt", "gte", "lt", "lte", "empty", "filled"];
    case "boolean":
      return ["eq", "empty", "filled"];
    case "choice":
      return ["eq", "ne", "in", "empty", "filled"];
    default:
      return ["contains", "eq", "ne", "in", "empty", "filled"];
  }
}

/** Whether an operator takes a value (`empty` and `filled` do not). */
export const takesValue = (op: UiConditionOp): boolean => op !== "empty" && op !== "filled";

/** A condition with no value yet (being filled in) adds nothing to the filter. */
const ready = (c: UiCondition): boolean => !takesValue(c.op) || (c.value !== undefined && c.value !== null && c.value !== "" && !(Array.isArray(c.value) && !c.value.length));

function one(c: UiCondition): UiFilter {
  if (c.op === "empty" || c.op === "filled") return { [c.field]: { null: c.op === "empty" } };
  if (c.op === "eq") return { [c.field]: c.value };
  return { [c.field]: { [c.op]: c.value } };
}

/**
 * The filter for a group, or null when nothing in it is complete. A group of one item is that item;
 * an empty group inside is dropped.
 */
export function conditionsToFilter(group: UiConditionGroup): UiFilter | null {
  const parts = group.items.map((x) => (isGroup(x) ? conditionsToFilter(x) : ready(x) ? one(x) : null)).filter((f): f is UiFilter => f !== null);
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0]!;
  return group.match === "any" ? { $or: parts } : { $and: parts };
}

/** How many conditions a group holds, and how deep its groups go (the group itself is 1). */
export function conditionSize(group: UiConditionGroup): { count: number; depth: number } {
  let count = 0;
  let depth = 1;
  for (const x of group.items) {
    if (isGroup(x)) {
      const inner = conditionSize(x);
      count += inner.count;
      depth = Math.max(depth, inner.depth + 1);
    } else count++;
  }
  return { count, depth };
}

/** Whether a group stays within the contract's limits (3 groups deep, 50 conditions). */
export function conditionsFit(group: UiConditionGroup): boolean {
  const { count, depth } = conditionSize(group);
  return count <= UI_FILTER_CONDITIONS && depth <= UI_FILTER_DEPTH;
}

/**
 * A group read from outside (an address, a saved view) kept only if it is well formed, on fields in
 * `allowed`, with known operators, and within the limits; anything else gives null.
 */
export function readConditions(raw: unknown, allowed: ReadonlySet<string>): UiConditionGroup | null {
  const ops = new Set<string>(["eq", "ne", "lt", "lte", "gt", "gte", "in", "contains", "empty", "filled"]);
  const read = (x: unknown): UiCondition | UiConditionGroup | null => {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    if (Array.isArray(o["items"])) {
      if (o["match"] !== "all" && o["match"] !== "any") return null;
      const items = o["items"].map(read);
      return items.every((i) => i !== null) ? { match: o["match"], items: items as (UiCondition | UiConditionGroup)[] } : null;
    }
    if (typeof o["field"] !== "string" || !allowed.has(o["field"]) || typeof o["op"] !== "string" || !ops.has(o["op"])) return null;
    const v = o["value"];
    if (v !== undefined && !["string", "number", "boolean"].includes(typeof v) && !(Array.isArray(v) && v.every((e) => ["string", "number"].includes(typeof e)))) return null;
    return { field: o["field"], op: o["op"] as UiConditionOp, ...(v !== undefined ? { value: v } : {}) };
  };
  const g = read(raw);
  return g && isGroup(g) && conditionsFit(g) ? g : null;
}

/** Text typed for an `in` list → its values ("a, b" → ["a", "b"]; numbers for a number field). */
export function parseList(text: string, kind: UiConditionKind): (string | number)[] {
  return text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => (kind === "number" && s !== "" && !Number.isNaN(Number(s)) ? Number(s) : s));
}
