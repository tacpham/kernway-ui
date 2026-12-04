/**
 * The edits of ui-json (components.md 14.4), DOM-free: each returns a new document, never changing
 * the one given. Pointers are JSON pointers ("/items/0/price").
 */
import { getAt, parsePointer, setAt, toPointer } from "../../schema/pointer.ts";

export type UiJsonKind = "string" | "number" | "boolean" | "null" | "object" | "array";

export const kindOf = (v: unknown): UiJsonKind => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "object" ? "object" : typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : "string");

/** `v` turned into `kind`, keeping what can be kept ("12" → 12, 12 → "12", [] ↔ {}). */
export function convert(v: unknown, kind: UiJsonKind): unknown {
  if (kindOf(v) === kind) return v;
  switch (kind) {
    case "string":
      return v === null || typeof v === "object" ? "" : String(v);
    case "number": {
      const n = Number(v);
      return typeof v === "boolean" ? Number(v) : Number.isFinite(n) && v !== "" ? n : 0;
    }
    case "boolean":
      return v === "true" || (typeof v === "number" && v !== 0);
    case "null":
      return null;
    case "array":
      return v !== null && typeof v === "object" ? Object.values(v) : [];
    case "object":
      return Array.isArray(v) ? Object.fromEntries(v.map((x, i) => [String(i), x])) : {};
  }
}

/** The document with `value` at `pointer`. */
export const put = (doc: unknown, pointer: string, value: unknown): unknown => setAt(doc, pointer, value);

/** The document without the member or item at `pointer`. */
export const remove = (doc: unknown, pointer: string): unknown => setAt(doc, pointer, undefined);

/** A new member (an unused name: "key", "key 2", …) or item at the end of the container at `pointer`; with the pointer of what was added. */
export function add(doc: unknown, pointer: string, name = "key"): { doc: unknown; added: string } {
  const node = getAt(doc, pointer);
  const tokens = parsePointer(pointer);
  if (Array.isArray(node)) return { doc: setAt(doc, pointer, [...node, ""]), added: toPointer([...tokens, node.length]) };
  const obj = (node ?? {}) as Record<string, unknown>;
  let key = name;
  for (let n = 2; Object.hasOwn(obj, key); n++) key = `${name} ${n}`;
  return { doc: setAt(doc, pointer, { ...obj, [key]: "" }), added: toPointer([...tokens, key]) };
}

/** The member at `pointer` renamed, in its place; null when the new name is empty or taken. */
export function rename(doc: unknown, pointer: string, name: string): unknown | null {
  const tokens = parsePointer(pointer);
  const old = tokens.at(-1);
  const parentPointer = toPointer(tokens.slice(0, -1));
  const parent = getAt(doc, parentPointer) as Record<string, unknown>;
  if (old === undefined || !name || (name !== old && Object.hasOwn(parent, name))) return null;
  return setAt(doc, parentPointer, Object.fromEntries(Object.entries(parent).map(([k, v]) => [k === old ? name : k, v])));
}

/** The item at `pointer` moved by `by` places in its array; null at the ends. */
export function shift(doc: unknown, pointer: string, by: -1 | 1): unknown | null {
  const tokens = parsePointer(pointer);
  const parentPointer = toPointer(tokens.slice(0, -1));
  const list = getAt(doc, parentPointer);
  const i = Number(tokens.at(-1));
  if (!Array.isArray(list) || i + by < 0 || i + by >= list.length) return null;
  const copy = list.slice();
  [copy[i], copy[i + by]] = [copy[i + by], copy[i]];
  return setAt(doc, parentPointer, copy);
}

/** The index where `text` stops being JSON (a small scanner: engines do not all say where), or -1. */
export function jsonErrorIndex(text: string): number {
  let i = 0;
  const ws = (): void => {
    while (i < text.length && " \t\n\r".includes(text[i]!)) i++;
  };
  const fail = (): never => {
    throw i;
  };
  const value = (depth: number): void => {
    if (depth > 512) fail();
    ws();
    const c = text[i];
    if (c === "{") {
      i++;
      ws();
      if (text[i] === "}") return void i++;
      for (;;) {
        ws();
        if (text[i] !== '"') fail();
        string();
        ws();
        if (text[i] !== ":") fail();
        i++;
        value(depth + 1);
        ws();
        if (text[i] === ",") i++;
        else if (text[i] === "}") return void i++;
        else fail();
      }
    }
    if (c === "[") {
      i++;
      ws();
      if (text[i] === "]") return void i++;
      for (;;) {
        value(depth + 1);
        ws();
        if (text[i] === ",") i++;
        else if (text[i] === "]") return void i++;
        else fail();
      }
    }
    if (c === '"') return string();
    const m = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 400));
    if (!m) fail();
    i += m![0].length;
  };
  const string = (): void => {
    i++;
    while (i < text.length) {
      const c = text[i]!;
      if (c === '"') return void i++;
      if (c < " ") fail();
      if (c === "\\") {
        const e = text[i + 1];
        if (e === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) i += 6;
        else if (e !== undefined && '"\\/bfnrt'.includes(e)) i += 2;
        else fail();
      } else i++;
    }
    fail();
  };
  try {
    value(0);
    ws();
    if (i < text.length) fail();
    return -1;
  } catch (at) {
    return typeof at === "number" ? at : 0;
  }
}

/** Where `text` stops being JSON, as a line and column (from 1); null when it is JSON. */
export function jsonErrorAt(text: string): { line: number; column: number } | null {
  const at = jsonErrorIndex(text);
  if (at < 0) return null;
  const before = text.slice(0, at).split("\n");
  return { line: before.length, column: before.at(-1)!.length + 1 };
}
