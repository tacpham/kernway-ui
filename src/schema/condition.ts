import { getAt } from "./pointer.ts";
import { UI_CONDITION_OPS, type UiCondition, type UiConditionOp, type UiRegistry } from "./types.ts";

/** Deep equality of JSON values (key order ignored). */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((v, i) => jsonEqual(v, bb[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const keys = Object.keys(ao);
  return keys.length === Object.keys(bo).length && keys.every((k) => Object.hasOwn(bo, k) && jsonEqual(ao[k], bo[k]));
}

/** Empty: missing, null, "", [] or {}. */
export function isEmpty(v: unknown): boolean {
  if (v === undefined || v === null || v === "") return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return Object.keys(v).length === 0;
  return false;
}

/** The single comparison of a `*When` (the meta-validator guarantees there is exactly one). */
export function conditionOp(cond: UiCondition): UiConditionOp | undefined {
  return UI_CONDITION_OPS.find((op) => Object.hasOwn(cond, op));
}

function order(a: unknown, b: unknown): number | undefined {
  if (typeof a === "number" && typeof b === "number") return a - b;
  // ISO dates and times compare as text.
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  return undefined;
}

/**
 * Evaluates a `*When` against the whole data. Comparisons with values of another type, or with a
 * missing value (except `empty`/`ne`/`notIn`), are false.
 */
export function evaluate(cond: UiCondition, root: unknown, registry: UiRegistry = {}): boolean {
  if ("fn" in cond) {
    const fn = registry.predicates?.[cond.fn];
    if (!fn) throw new Error(`UI1103: no predicate named "${cond.fn}" is registered`);
    return fn(root) === true;
  }
  const value = getAt(root, cond.$field);
  const op = conditionOp(cond);
  const arg = op ? (cond as Record<string, unknown>)[op] : undefined;
  switch (op) {
    case "eq":
      return jsonEqual(value, arg);
    case "ne":
      return !jsonEqual(value, arg);
    case "in":
      return Array.isArray(arg) && arg.some((a) => jsonEqual(value, a));
    case "notIn":
      return Array.isArray(arg) && !arg.some((a) => jsonEqual(value, a));
    case "empty":
      return isEmpty(value) === (arg !== false);
    case "notEmpty":
      return !isEmpty(value) === (arg !== false);
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      const c = order(value, arg);
      if (c === undefined || Number.isNaN(c)) return false;
      return op === "gt" ? c > 0 : op === "gte" ? c >= 0 : op === "lt" ? c < 0 : c <= 0;
    }
    default:
      throw new Error(`UI1104: condition on ${cond.$field} has no comparison (${UI_CONDITION_OPS.join(", ")})`);
  }
}
