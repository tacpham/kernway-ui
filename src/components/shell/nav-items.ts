/** The navigation tree with no DOM: what a person may see, and which item is the current page. */
export interface UiNavItem {
  label: string;
  href?: string;
  /** A short glyph or an element shown before the label, and alone in the icon rail. */
  icon?: string | HTMLElement;
  badge?: string;
  roles?: string[];
  children?: UiNavItem[];
}

/** Items the person may see, groups without any visible item removed. */
export function visibleItems(items: readonly UiNavItem[], roles: readonly string[] | null): UiNavItem[] {
  const out: UiNavItem[] = [];
  for (const item of items) {
    if (item.roles && roles !== null && !item.roles.some((r) => roles.includes(r))) continue;
    if (item.children) {
      const children = visibleItems(item.children, roles);
      if (children.length === 0 && !item.href) continue;
      out.push({ ...item, children });
    } else out.push(item);
  }
  return out;
}

/** The href of the current item: an exact match, or the longest href that starts `path`. */
export function currentHref(items: readonly UiNavItem[], path: string): string | null {
  let best: string | null = null;
  const walk = (list: readonly UiNavItem[]): void => {
    for (const item of list) {
      const h = item.href;
      if (h !== undefined) {
        const prefix = h === "/" ? path === "/" : path === h || path.startsWith(h.endsWith("/") ? h : `${h}/`) || path.startsWith(`${h}?`) || path.startsWith(`${h}#`);
        if (prefix && (best === null || h.length > best.length)) best = h;
      }
      if (item.children) walk(item.children);
    }
  };
  walk(items);
  return best;
}

/** Whether `href` is one of `items` or of their children. */
export function containsHref(items: readonly UiNavItem[], href: string): boolean {
  return items.some((i) => i.href === href || (i.children !== undefined && containsHref(i.children, href)));
}
