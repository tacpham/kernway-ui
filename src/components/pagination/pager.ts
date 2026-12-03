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
