// The sub-schema that describes the value at a data pointer, following properties, items and local $ref.
import { parsePointer } from "./pointer.ts";
import type { UiSchema } from "./types.ts";

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Follows `$ref` chains of `s` inside `root`; undefined when one does not resolve. */
export function deref(root: UiSchema, s: UiSchema | undefined, depth = 0): UiSchema | undefined {
  if (!s || s.$ref === undefined) return s;
  if (depth > 16 || !s.$ref.startsWith("#")) return undefined;
  let target: unknown = root;
  try {
    for (const t of parsePointer(s.$ref.slice(1))) target = isObject(target) ? target[t] : undefined;
  } catch {
    return undefined;
  }
  return isObject(target) ? deref(root, target as UiSchema, depth + 1) : undefined;
}

/** The schema of the data at `pointer` (`/lines/2/qty`), or undefined when the schema says nothing. */
export function schemaAt(root: UiSchema, pointer: string): UiSchema | undefined {
  let s: UiSchema | undefined = root;
  for (const t of parsePointer(pointer)) {
    s = deref(root, s);
    if (!s) return undefined;
    if (s.properties && Object.hasOwn(s.properties, t)) s = s.properties[t];
    else if (s.items && /^(0|[1-9]\d*)$/.test(t)) s = s.items;
    else if (isObject(s.additionalProperties)) s = s.additionalProperties as UiSchema;
    else return undefined;
  }
  return deref(root, s);
}
