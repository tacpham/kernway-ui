/**
 * JSON Pointer (RFC 6901): the paths of errors, `$field` references and data access.
 * "" is the whole document; "/lines/2/qty" is field qty of the third line.
 */

export type UiPointer = string;

/** "/a~1b/c" → ["a/b", "c"]. Throws on a pointer that does not start with "/". */
export function parsePointer(pointer: UiPointer): string[] {
  if (pointer === "") return [];
  if (!pointer.startsWith("/")) throw new Error(`UI1101: JSON Pointer must start with "/": ${JSON.stringify(pointer)}`);
  return pointer
    .slice(1)
    .split("/")
    .map((t) => t.replaceAll("~1", "/").replaceAll("~0", "~"));
}

/** One token, escaped for a pointer. */
export function escapeToken(token: string | number): string {
  return String(token).replaceAll("~", "~0").replaceAll("/", "~1");
}

/** ["a/b", 2] → "/a~1b/2". */
export function toPointer(tokens: readonly (string | number)[]): UiPointer {
  return tokens.map((t) => "/" + escapeToken(t)).join("");
}

/** The value at `pointer` in `doc`, or undefined when any step is missing. */
export function getAt(doc: unknown, pointer: UiPointer): unknown {
  let cur: unknown = doc;
  for (const token of parsePointer(pointer)) {
    if (Array.isArray(cur)) {
      if (!/^(0|[1-9]\d*)$/.test(token)) return undefined;
      cur = cur[Number(token)];
    } else if (cur !== null && typeof cur === "object") {
      if (!Object.hasOwn(cur, token)) return undefined;
      cur = (cur as Record<string, unknown>)[token];
    } else {
      return undefined;
    }
  }
  return cur;
}

/**
 * A copy of `doc` with `value` at `pointer` (objects created on the way; arrays kept arrays).
 * `undefined` removes the key. The input is never changed.
 */
export function setAt<T>(doc: T, pointer: UiPointer, value: unknown): T {
  const tokens = parsePointer(pointer);
  if (tokens.length === 0) return value as T;
  const write = (node: unknown, i: number): unknown => {
    const token = tokens[i] as string;
    const last = i === tokens.length - 1;
    if (Array.isArray(node)) {
      const copy = node.slice();
      const index = token === "-" ? copy.length : Number(token);
      if (!Number.isInteger(index) || index < 0) throw new Error(`UI1102: bad array index "${token}" in ${pointer}`);
      if (last && value === undefined) copy.splice(index, 1);
      else copy[index] = last ? value : write(copy[index], i + 1);
      return copy;
    }
    const obj: Record<string, unknown> = node !== null && typeof node === "object" ? { ...(node as Record<string, unknown>) } : {};
    if (last) {
      if (value === undefined) delete obj[token];
      else obj[token] = value;
    } else {
      obj[token] = write(obj[token], i + 1);
    }
    return obj;
  };
  return write(doc, 0) as T;
}
