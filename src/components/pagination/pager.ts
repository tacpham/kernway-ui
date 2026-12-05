/**
 * Pager parts shared by ui-pagination and ui-table's footer, built from plain values: the page size
 * buttons and the numbered pager. `go` receives the chosen page or size.
 */
import { el } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { pageWindow } from "../table/table-model.ts";

export const PAGE_SIZES = [10, 20, 50];

export function sizeButtons(locale: string, size: number, go: (size: number) => void, choices: number[] = PAGE_SIZES): HTMLElement {
  const sizes = el("span", { class: "ui-pagination__sizes" });
  sizes.setAttribute("role", "group");
  sizes.setAttribute("aria-label", t(locale, "ui.table.pageSize"));
  for (const n of choices) {
    const b = el("button", { type: "button", class: "ui-button ui-pagination__page" }, String(n));
    b.setAttribute("aria-pressed", String(n === size));
    b.addEventListener("click", () => go(n));
    sizes.append(b);
  }
  return sizes;
}

/** Range text, first/prev/numbers/next/last: the children of the pager in mode `pages`. */
export function pagerParts(locale: string, page: number, size: number, total: number, go: (page: number) => void): HTMLElement[] {
  const pages = Math.max(1, Math.ceil(total / size));
  const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
  const button = (p: number, label: string, text: string, current = false): HTMLButtonElement => {
    const b = el("button", { type: "button", class: "ui-button ui-pagination__page", disabled: !current && (p < 1 || p > pages || p === page) }, text);
    b.setAttribute("aria-label", label);
    if (current) b.setAttribute("aria-current", "page");
    b.addEventListener("click", () => go(p));
    return b;
  };
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  const range = el("span", { class: "ui-pagination__range" }, t(locale, "ui.table.range", { from: fmt(from), to: fmt(Math.min(total, page * size)), total: fmt(total) }));
  const nums = el("span", { class: "ui-pagination__pages" });
  for (const p of pageWindow(page, pages)) {
    nums.append(p === null ? el("span", { class: "ui-pagination__gap" }, "…") : button(p, t(locale, "ui.table.page", { page: p, pages }), fmt(p), p === page));
  }
  return [
    range,
    el("span", { class: "ui-pagination__nav" }, button(1, t(locale, "ui.table.first"), "«"), button(page - 1, t(locale, "ui.table.prev"), "‹"), nums, button(page + 1, t(locale, "ui.table.next"), "›"), button(pages, t(locale, "ui.table.last"), "»")),
  ];
}

/**
 * The compact pager, at the end of the bar: "Rows per page [50 ▾] · 1–50 of 152 · ‹ ›". `goSize`
 * null leaves out the size (a table fitted to its height).
 */
export function compactParts(locale: string, page: number, size: number, total: number, go: (page: number) => void, goSize: ((size: number) => void) | null, choices: number[] = PAGE_SIZES): HTMLElement[] {
  const pages = Math.max(1, Math.ceil(total / size));
  const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
  const out: HTMLElement[] = [];
  if (goSize) {
    const select = el("select", { class: "ui-control ui-pagination__size" });
    for (const n of [...new Set([...choices, size])].sort((a, b) => a - b)) select.append(el("option", { value: String(n), selected: n === size }, fmt(n)));
    select.addEventListener("change", () => goSize(Number(select.value)));
    out.push(el("label", { class: "ui-pagination__size-label" }, t(locale, "ui.table.pageSize"), select));
  }
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  out.push(el("span", { class: "ui-pagination__range" }, t(locale, "ui.table.range", { from: fmt(from), to: fmt(Math.min(total, page * size)), total: fmt(total) })));
  const step = (p: number, key: string, text: string): HTMLButtonElement => {
    const b = el("button", { type: "button", class: "ui-button ui-pagination__page", disabled: p < 1 || p > pages }, text);
    b.setAttribute("aria-label", t(locale, key));
    b.addEventListener("click", () => go(p));
    return b;
  };
  out.push(el("span", { class: "ui-pagination__nav" }, step(page - 1, "ui.table.prev", "‹"), step(page + 1, "ui.table.next", "›")));
  return out;
}

/** The bar under a list that scrolls through every row: "1,000,000 rows". */
/**
 * A page bar's content in `bar`: numbered pages with page sizes, or (`compact`) the size select, the
 * range and ‹ › together (`goSize` null: no size select).
 */
export function drawPager(bar: HTMLElement, locale: string, compact: boolean, page: number, size: number, total: number, go: (page: number) => void, goSize: ((size: number) => void) | null): void {
  if (compact) bar.dataset["uiPager"] = "compact";
  else delete bar.dataset["uiPager"];
  bar.replaceChildren(...(compact ? compactParts(locale, page, size, total, go, goSize) : [...pagerParts(locale, page, size, total, go), sizeButtons(locale, size, goSize ?? (() => {}))]));
}

export function countPart(locale: string, total: number): HTMLElement {
  return el("span", { class: "ui-pagination__range" }, t(locale, "ui.table.rows", { count: new Intl.NumberFormat(locale).format(total) }));
}

/**
 * The bar under a list read in chunks: "20 of 237" and a Load more button (Loading…, Retry after a
 * failure), or the end of the list. Sets the bar's name to the same count.
 */
export function moreParts(bar: HTMLElement, locale: string, shown: number, total: number, state: "idle" | "loading" | "failed", more: () => void): HTMLElement[] {
  const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
  const count = t(locale, "ui.table.shown", { shown: fmt(shown), total: fmt(total) });
  bar.setAttribute("aria-label", count);
  const range = el("span", { class: "ui-pagination__range" }, count);
  if (shown >= total) return [range, el("span", { class: "ui-table__end" }, shown ? t(locale, "ui.table.end") : "")];
  const b = el("button", { type: "button", class: "ui-button ui-table__button", disabled: state === "loading" }, t(locale, state === "loading" ? "ui.table.loading" : state === "failed" ? "ui.table.retry" : "ui.table.more"));
  b.addEventListener("click", more);
  return [range, b];
}
