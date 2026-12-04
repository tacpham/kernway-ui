/** ui-command-palette's matching, DOM-free: what fits the words typed, best first. */
import { foldText } from "../autocomplete/suggest.ts";
import type { UiNavItem } from "../shell/nav-items.ts";

export interface UiPaletteItem {
  label: string;
  /** The heading it is listed under ("Commands", "Screens", a record source's title). */
  group?: string;
  /** Other words that find it ("invoice" for "New order"). */
  keywords?: readonly string[];
  /** A key hint shown beside it ("Ctrl+S"); the palette does not bind it. */
  shortcut?: string;
  /** Where picking it goes (when there is no `run`). */
  href?: string;
  /** What picking it does. */
  run?: () => unknown;
  /** A short text under the label (the path of a screen). */
  hint?: string;
}

/**
 * The items every word of `q` is found in (label, hint or keywords), best first: the label starts
 * with the text, then a word of it does, then it contains it, then only the other words match;
 * within a rank, the given order. Empty `q` keeps them all, in order.
 */
export function paletteMatches<T extends UiPaletteItem>(items: readonly T[], q: string, limit = Infinity): T[] {
  const needle = foldText(q.trim()).replace(/\s+/g, " ");
  if (!needle) return items.slice(0, limit);
  const words = needle.split(" ");
  const ranked: [number, number, T][] = [];
  items.forEach((item, order) => {
    const label = foldText(item.label);
    const all = [label, foldText(item.hint ?? ""), ...(item.keywords ?? []).map(foldText)].join(" ");
    if (!words.every((w) => all.includes(w))) return;
    const i = label.indexOf(needle);
    const rank = i === 0 ? 0 : i > 0 && /[^\p{L}\p{N}]/u.test(label[i - 1]!) ? 1 : i > 0 ? 2 : 3;
    ranked.push([rank, order, item]);
  });
  return ranked
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .slice(0, limit)
    .map((r) => r[2]);
}

/** The screens of a navigation tree as palette items: each link, its groups as the hint. */
export function navCommands(items: readonly UiNavItem[], group: string, path: readonly string[] = []): UiPaletteItem[] {
  const out: UiPaletteItem[] = [];
  for (const item of items) {
    if (item.href) out.push({ label: item.label, href: item.href, group, ...(path.length ? { hint: path.join(" › ") } : {}) });
    if (item.children) out.push(...navCommands(item.children, group, [...path, item.label]));
  }
  return out;
}
