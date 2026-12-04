/**
 * A new record's starting value (components.md 3): every `default` in the schema, nested objects
 * included when they hold one. The root is always an object when the schema has properties. Only
 * new records start from it: a record being edited is never filled in behind the user's back.
 */
import type { UiSchema } from "../../schema/types.ts";

export function defaultsOf(schema: UiSchema | undefined, root = true): unknown {
  if (!schema) return undefined;
  if (schema.default !== undefined) return structuredClone(schema.default);
  if (!schema.properties) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, s] of Object.entries(schema.properties)) {
    const v = defaultsOf(s, false);
    if (v !== undefined) out[k] = v;
  }
  return root || Object.keys(out).length ? out : undefined;
}
