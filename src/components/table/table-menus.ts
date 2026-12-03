/**
 * The menus of ui-table's toolbar, loaded on first use (they are not needed to show rows):
 * - Columns (components.md 2.4): a toggle per column, "Show all", "Reset to default".
 * - Export (components.md 2.7).
 * The export The menu: which rows (selected / shown / all matching), then the format.
 * Files are saved through a download link; "copy" puts TSV on the clipboard (pastes into a sheet).
 * The outcome goes to `note` (a status region).
 */
import type { UiDataClient } from "../../data/client.ts";
import type { UiId, UiListQuery, UiRecord } from "../../data/types.ts";
import { el } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { openMenu, type UiMenu, type UiMenuItem } from "../menu/ui-menu.ts";
import { gatherRows, toDelimited, toJson, UI_EXPORT_LIMIT, UiExportTooLarge, type UiExportFormat } from "./table-export.ts";
import { hiddenColumns, type UiResolvedColumn, type UiSelectionRequest } from "./table-model.ts";

/**
 * The Columns menu. `hidden` is the current choice; `apply(next, save)` makes it the table's, and
 * keeps it (`save` false: "Reset", the saved choice is dropped). One column always stays shown.
 */
export function openColumnsMenu(anchor: HTMLElement, locale: string, columns: readonly UiResolvedColumn[], hidden: Set<string>, apply: (next: Set<string>, save: boolean) => void): void {
  let current = hidden;
  const items = (): UiMenuItem[] => [
    ...columns.map((c) => ({ name: c.field, label: c.title, checked: !current.has(c.field) })),
    { type: "separator" as const },
    { name: "ui:show-all", label: t(locale, "ui.table.showAll") },
    { name: "ui:reset", label: t(locale, "ui.table.resetColumns") },
  ];
  let menu: UiMenu | null = null;
  menu = openMenu({
    anchor,
    label: t(locale, "ui.table.columns"),
    items: items(),
    onPick: (item) => {
      if (item.name === "ui:reset") return apply(hiddenColumns(columns, undefined), false);
      if (item.name === "ui:show-all") return apply(new Set(), true);
      const next = new Set(current);
      if (next.has(item.name ?? "")) next.delete(item.name ?? "");
      else if (next.size < columns.length - 1) next.add(item.name ?? "");
      current = next;
      apply(next, true);
      menu?.update(items());
      return "keep";
    },
  });
}

export interface UiExportHost {
  element: HTMLElement;
  locale: string;
  resource: string;
  client: UiDataClient;
  /** Shown columns, in order. */
  columns: UiResolvedColumn[];
  /** The rows on screen. */
  rows: UiRecord[];
  total?: number;
  /** How many rows are selected; -1: export the selection only (the selection bar's Export). */
  selected: number;
  selection: UiSelectionRequest;
  base: Pick<UiListQuery, "sort" | "q" | "filter">;
  key: (row: UiRecord) => UiId;
  formats?: string[];
  note: HTMLElement;
}

type Scope = "selected" | "page" | "all";

export function openExportMenu(host: UiExportHost, anchor: HTMLElement): void {
  const { locale } = host;
  const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
  const onlySelected = host.selected < 0;
  let scope: Scope = onlySelected || host.selected > 0 ? "selected" : "all";
  const scopes: [Scope, string][] = onlySelected
    ? []
    : [
        ...(host.selected > 0 ? ([["selected", t(locale, "ui.export.scopeSelected", { count: fmt(host.selected) })]] as [Scope, string][]) : []),
        ["page", t(locale, "ui.export.scopePage", { count: fmt(host.rows.length) })],
        ["all", t(locale, "ui.export.scopeAll", { count: fmt(host.total ?? host.rows.length) })],
      ];
  const formats = (["csv", "tsv", "json", "clipboard"] as UiExportFormat[]).filter((f) => !host.formats || host.formats.includes(f));
  const items = (): UiMenuItem[] => [
    ...scopes.map(([name, label]) => ({ name: `scope:${name}`, label, checked: scope === name, radio: true })),
    ...(scopes.length ? [{ type: "separator" as const }] : []),
    ...formats.map((f) => ({ name: f, label: t(locale, `ui.export.${f}`) })),
  ];
  let menu: UiMenu | null = null;
  menu = openMenu({
    anchor,
    label: t(locale, "ui.table.export"),
    items: items(),
    onPick: (item) => {
      if (item.name?.startsWith("scope:")) {
        scope = item.name.slice(6) as Scope;
        menu?.update(items());
        return "keep";
      }
      void runExport(host, item.name as UiExportFormat, scope);
      return;
    },
  });
}

export async function runExport(host: UiExportHost, format: UiExportFormat, scope: Scope): Promise<void> {
  const { locale, note } = host;
  const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
  note.textContent = t(locale, "ui.export.working");
  delete note.dataset["uiTone"];
  try {
    const rows =
      scope === "page"
        ? host.rows
        : await gatherRows((q) => host.client.list(host.resource, q), host.base, scope === "selected" ? host.selection : null, host.key, host.total !== undefined && scope === "all" ? { total: host.total } : {});
    const yesNo: [string, string] = [t(locale, "ui.value.yes"), t(locale, "ui.value.no")];
    if (format === "clipboard") {
      await navigator.clipboard.writeText(toDelimited(rows, host.columns, "\t", yesNo));
      note.textContent = t(locale, "ui.export.copied", { count: fmt(rows.length) });
      return;
    }
    const text = format === "json" ? toJson(rows, host.columns) : toDelimited(rows, host.columns, format === "csv" ? "," : "\t", yesNo);
    const type = format === "json" ? "application/json" : format === "csv" ? "text/csv" : "text/tab-separated-values";
    const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
    const a = el("a", { href: url });
    a.download = `${host.resource}-${new Date().toISOString().slice(0, 10)}.${format}`;
    a.hidden = true;
    host.element.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    note.textContent = t(locale, "ui.export.done", { count: fmt(rows.length) });
  } catch (err) {
    note.dataset["uiTone"] = "danger";
    note.textContent =
      err instanceof UiExportTooLarge
        ? t(locale, "ui.export.tooLarge", { count: fmt(err.count), limit: fmt(UI_EXPORT_LIMIT) })
        : t(locale, "ui.export.failed", { reason: err instanceof Error ? err.message : String(err) });
  }
}
