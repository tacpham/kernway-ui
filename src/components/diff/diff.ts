/**
 * Comparing two versions (components.md 14.5), DOM-free: a record field by field (nested objects by
 * their leaves, lists item by item), and a text word by word.
 */
import { escapeToken } from "../../schema/pointer.ts";

export type UiChangeKind = "same" | "added" | "removed" | "changed";
export interface UiFieldChange {
  path: string;
  kind: UiChangeKind;
  before?: unknown;
  after?: unknown;
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Leaf values by JSON pointer (empty objects and lists are leaves too). */
export function flatten(value: unknown, path = "", out = new Map<string, unknown>()): Map<string, unknown> {
  if (isObject(value) && Object.keys(value).length) for (const [k, v] of Object.entries(value)) flatten(v, `${path}/${escapeToken(k)}`, out);
  else if (Array.isArray(value) && value.length && value.some((v) => v !== null && typeof v === "object")) value.forEach((v, i) => flatten(v, `${path}/${i}`, out));
  else out.set(path, value);
  return out;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Field changes from `before` to `after`, in the order fields first appear (before's, then new ones). */
export function diffRecords(before: unknown, after: unknown): UiFieldChange[] {
  const a = flatten(before);
  const b = flatten(after);
  const out: UiFieldChange[] = [];
  for (const [path, v] of a) {
    if (!b.has(path)) out.push({ path, kind: "removed", before: v });
    else out.push({ path, kind: same(v, b.get(path)) ? "same" : "changed", before: v, after: b.get(path) });
  }
  for (const [path, v] of b) if (!a.has(path)) out.push({ path, kind: "added", after: v });
  return out;
}

export interface UiTextPart {
  op: "=" | "-" | "+";
  text: string;
}

/** Words, spaces and signs, so a change shows the words that changed. */
const pieces = (s: string): string[] => s.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];

/** `before` to `after` word by word (a longest common subsequence; very long texts fall back to lines). */
export function diffText(before: string, after: string, limit = 4_000_000): UiTextPart[] {
  let a = pieces(before);
  let b = pieces(after);
  if (a.length * b.length > limit) {
    a = before.split(/(?<=\n)/);
    b = after.split(/(?<=\n)/);
    if (a.length * b.length > limit) return [...(before ? [{ op: "-" as const, text: before }] : []), ...(after ? [{ op: "+" as const, text: after }] : [])];
  }
  // Same start and end need no table.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const A = a.slice(start, a.length - end);
  const B = b.slice(start, b.length - end);
  const n = A.length;
  const m = B.length;
  const table = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) table[i * (m + 1) + j] = A[i] === B[j] ? table[(i + 1) * (m + 1) + j + 1]! + 1 : Math.max(table[(i + 1) * (m + 1) + j]!, table[i * (m + 1) + j + 1]!);
  const out: UiTextPart[] = [];
  const push = (op: UiTextPart["op"], text: string): void => {
    const last = out.at(-1);
    if (last && last.op === op) last.text += text;
    else out.push({ op, text });
  };
  if (start) push("=", a.slice(0, start).join(""));
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      push("=", A[i]!);
      i++;
      j++;
    } else if (table[(i + 1) * (m + 1) + j]! >= table[i * (m + 1) + j + 1]!) push("-", A[i++]!);
    else push("+", B[j++]!);
  }
  while (i < n) push("-", A[i++]!);
  while (j < m) push("+", B[j++]!);
  if (end) push("=", a.slice(a.length - end).join(""));
  return out;
}
