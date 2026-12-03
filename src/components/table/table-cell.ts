/**
 * What a table cell shows (components.md 2): the first column's text as the link to the row's
 * detail page, a `badge` column as a badge in its tone, a `truncate` column cut to one line with
 * "…" (ui-truncate shows the whole text on hover and focus), anything else as text. An empty
 * value shows "—" titled "No value", so the cell is not mistaken for a gap and has a name.
 */
import { badge, toneFor } from "../badge/ui-badge.ts";
import { t } from "../../dom/i18n.ts";
import "../truncate/ui-truncate.ts";
import type { UiResolvedColumn } from "./table-model.ts";

export function fillCell(td: HTMLElement, text: string, c: UiResolvedColumn, row: Record<string, unknown>, href: string | null, locale: string): void {
  if (href !== null) {
    const a = document.createElement("a");
    a.href = href;
    a.className = "ui-table__link";
    a.textContent = text;
    // The row is the tab stop (grid keyboard); the link is reached by Enter on it.
    a.tabIndex = -1;
    td.append(a);
  } else if (text === "") {
    const none = document.createElement("span");
    none.className = "ui-table__empty";
    none.title = t(locale, "ui.value.none");
    none.textContent = "—";
    td.append(none);
  }
  else if ((c.widget ?? c.schema.widget) === "badge") td.append(badge(text, toneFor(c.schema["x-ui-options"], row[c.field])));
  else if (c.truncate) {
    const cut = document.createElement("ui-truncate");
    cut.textContent = text;
    td.append(cut);
  } else td.textContent = text;
}
