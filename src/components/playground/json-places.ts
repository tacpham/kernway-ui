/**
 * Where things are in a JSON text (components.md 10.3), DOM-free: the playground points at the place a
 * meta-validate problem names. `placesOf` maps every JSON Pointer in a valid JSON text to the offset
 * of its key (an object member) or its value (an array item, the root); `lineColumn` turns an offset
 * into a 1-based line and column; `syntaxPlace` reads the offset out of a JSON.parse error.
 */
export function placesOf(text: string): Map<string, number> {
  const places = new Map<string, number>();
  let i = 0;
  const space = (): void => {
    while (/\s/.test(text[i] ?? "")) i++;
  };
  const str = (): string => {
    const start = i;
    i++;
    while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    i++;
    return JSON.parse(text.slice(start, i)) as string;
  };
  const value = (path: string): void => {
    space();
    const c = text[i];
    if (c === "{") {
      i++;
      space();
      while (text[i] !== "}" && i < text.length) {
        space();
        const at = i;
        const key = str();
        const child = `${path}/${key.replace(/~/g, "~0").replace(/\//g, "~1")}`;
        places.set(child, at);
        space();
        i++; // :
        value(child);
        space();
        if (text[i] === ",") i++;
        space();
      }
      i++;
    } else if (c === "[") {
      i++;
      space();
      let n = 0;
      while (text[i] !== "]" && i < text.length) {
        space();
        const child = `${path}/${n++}`;
        places.set(child, i);
        value(child);
        space();
        if (text[i] === ",") i++;
        space();
      }
      i++;
    } else if (c === '"') str();
    else while (i < text.length && !/[\s,\]}]/.test(text[i]!)) i++;
  };
  places.set("", (text.match(/^\s*/)?.[0].length ?? 0));
  value("");
  return places;
}

/** The nearest place of `pointer`: itself, else its closest parent that has one. */
export function placeOf(places: Map<string, number>, pointer: string): number {
  for (let p = pointer; ; p = p.slice(0, p.lastIndexOf("/"))) {
    const at = places.get(p);
    if (at !== undefined) return at;
    if (!p) return 0;
  }
}

export function lineColumn(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, offset).split("\n");
  return { line: before.length, column: before.at(-1)!.length + 1 };
}

/** The offset a JSON.parse error points at, if its message tells. */
export function syntaxPlace(text: string, error: unknown): number | null {
  const message = error instanceof Error ? error.message : String(error);
  const pos = /position (\d+)/.exec(message);
  if (pos) return Number(pos[1]);
  const lc = /line (\d+) column (\d+)/.exec(message);
  if (lc) {
    const lines = text.split("\n").slice(0, Number(lc[1]) - 1);
    return lines.reduce((n, l) => n + l.length + 1, 0) + Number(lc[2]) - 1;
  }
  return /end of (JSON|data) input/i.test(message) ? text.length : null;
}
