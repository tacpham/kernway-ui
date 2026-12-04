/**
 * The menus of ui-table's toolbar, loaded on first use (they are not needed to show rows):
 * - Columns (components.md 2.4): a toggle per column, "Show all", "Reset to default".
 * - A column's own menu (right click or Shift+F10 on its title): pin, move, fit, reset width, hide.
 * - Export (components.md 2.7).
 * The export menu: which rows (selected / shown / all matching), then the format.
 * Files are saved through a download link; "copy" puts TSV on the clipboard (pastes into a sheet).
 * More rows than the client exports become a server job when the adapter has jobs
 * (backend-contract.md 9): its progress and a Cancel button, then a Download link.
 * The outcome goes to `note` (a status region).
 */
import type { UiDataClient } from "../../data/client.ts";
import { followJob } from "../../data/jobs.ts";
import type { UiId, UiListQuery, UiRecord } from "../../data/types.ts";
import { el } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { openMenu, type UiMenu, type UiMenuItem } from "../menu/ui-menu.ts";
import { registeredExporters } from "./table-exporters.ts";
import { gatherRows, toDelimited, toJson, UI_EXPORT_LIMIT, UiExportTooLarge, type UiExportFormat } from "./table-export.ts";
import type { UiResolvedColumn, UiRowAction, UiSelectionRequest } from "./table-model.ts";
import { moveColumn, pinColumn, readLayout, resizeColumn, shownColumns, toggleColumn, type UiColumnLayout } from "./table-columns.ts";
import { safeUrl } from "../../dom/safe-url.ts";

/**
 * The Columns menu: a toggle per column, "Show all", and "Reset to default" (the schema's layout:
 * shown columns, order, widths, pins). `apply` makes a layout the table's. One column stays shown.
 */
export function openColumnsMenu(anchor: HTMLElement, locale: string, columns: readonly UiResolvedColumn[], layout: UiColumnLayout, apply: (next: UiColumnLayout) => void): void {
  let current = layout;
  const items = (): UiMenuItem[] => [
    ...columns.map((c) => ({ name: c.field, label: c.title, checked: !current.hidden.includes(c.field) })),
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
      if (item.name === "ui:reset") return apply(readLayout(columns, undefined));
      if (item.name === "ui:show-all") return apply({ ...current, hidden: [] });
      current = toggleColumn(current, item.name ?? "");
      apply(current);
      menu?.update(items());
      return "keep";
    },
  });
}

/**
 * The menu of one column, at its title (`at`: the pointer, for a right click). `fit` measures the
 * column's content width.
 */
export function openColumnMenu(anchor: HTMLElement, at: { x: number; y: number } | undefined, locale: string, columns: readonly UiResolvedColumn[], layout: UiColumnLayout, field: string, fit: () => number, apply: (next: UiColumnLayout) => void): void {
  const shown = shownColumns(columns, layout).map((c) => c.field);
  const i = shown.indexOf(field);
  const pin = layout.pinned[field];
  const side = (f: string | undefined): string | undefined => (f === undefined ? "none" : layout.pinned[f]);
  const can = (by: -1 | 1): boolean => shown[i + by] !== undefined && side(shown[i + by]) === side(field);
  const title = columns.find((c) => c.field === field)?.title ?? field;
  const item = (name: string, key: string, extra: Partial<UiMenuItem> = {}): UiMenuItem => ({ name, label: t(locale, key), ...extra });
  openMenu({
    anchor,
    ...(at ? { at } : {}),
    label: t(locale, "ui.table.column", { column: title }),
    items: [
      item("start", "ui.table.pinStart", { checked: pin === "start", radio: true }),
      item("end", "ui.table.pinEnd", { checked: pin === "end", radio: true }),
      item("none", "ui.table.unpin", { checked: pin === undefined, radio: true }),
      { type: "separator" },
      item("earlier", "ui.table.moveEarlier", { disabled: !can(-1) }),
      item("later", "ui.table.moveLater", { disabled: !can(1) }),
      { type: "separator" },
      item("fit", "ui.table.fitWidth"),
      item("width", "ui.table.resetWidth", { disabled: layout.widths[field] === undefined }),
      item("hide", "ui.table.hideColumn", { disabled: shown.length < 2 }),
    ],
    onPick: (picked) => {
      const name = picked.name;
      if (name === "start" || name === "end" || name === "none") apply(pinColumn(layout, field, name === "none" ? null : name));
      else if (name === "earlier" || name === "later") apply(moveColumn(columns, layout, field, name === "earlier" ? -1 : 1));
      else if (name === "fit") apply(resizeColumn(layout, field, fit()));
      else if (name === "width") apply(resizeColumn(layout, field, null));
      else if (name === "hide") apply(toggleColumn(layout, field));
    },
  });
}

/** The menu of a row's actions, at its ⋯ button (`at`: the pointer, for a right click). */
export function openRowMenu(anchor: HTMLElement, at: { x: number; y: number } | undefined, locale: string, actions: UiRowAction[], rowName: string, run: (action: UiRowAction, label: string) => void): void {
  const label = (a: UiRowAction): string => (a.label ? t(locale, a.label) : a.name ?? "");
  openMenu({
    anchor,
    ...(at ? { at } : {}),
    label: t(locale, "ui.table.rowActions", { row: rowName }),
    items: actions.map((a) => (a.type === "separator" ? { type: "separator" as const } : { label: label(a), ...(a.name ? { name: a.name } : {}), ...(a.danger ? { danger: true } : {}) })),
    onPick: (_item, i) => {
      const action = actions[i];
      if (action) run(action, label(action));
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
  /** The table's title, on a printout (else the resource). */
  title?: string;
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
  const own = new Map(registeredExporters());
  const formats = ["csv", "tsv", "xlsx", "json", ...own.keys(), "print", "clipboard"].filter((f) => !host.formats || host.formats.includes(f));
  const items = (): UiMenuItem[] => [
    ...scopes.map(([name, label]) => ({ name: `scope:${name}`, label, checked: scope === name, radio: true })),
    ...(scopes.length ? [{ type: "separator" as const }] : []),
    ...formats.map((f) => ({ name: f, label: t(locale, own.get(f)?.label ?? `ui.export.${f}`) })),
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
    if (format === "print") {
      const { printRows } = await import("./table-print.ts");
      printRows(rows, host.columns, locale, host.title ?? host.resource, yesNo);
      note.textContent = "";
      return;
    }
    const own = new Map(registeredExporters()).get(format);
    let file: Blob;
    let extension = format;
    if (own) {
      const out = await own.write(rows, host.columns, { locale });
      file = out instanceof Blob ? out : new Blob([out as BlobPart], { type: own.type });
      extension = own.extension;
    } else if (format === "xlsx") {
      const { toXlsx, XLSX_TYPE } = await import("./table-xlsx.ts");
      file = new Blob([(await toXlsx(rows, host.columns, yesNo, host.resource)) as BlobPart], { type: XLSX_TYPE });
    } else {
      const text = format === "json" ? toJson(rows, host.columns) : toDelimited(rows, host.columns, format === "csv" ? "," : "\t", yesNo);
      const type = format === "json" ? "application/json" : format === "csv" ? "text/csv" : "text/tab-separated-values";
      file = new Blob([text], { type: `${type};charset=utf-8` });
    }
    const url = URL.createObjectURL(file);
    const a = el("a", { href: url });
    a.download = `${host.resource}-${new Date().toISOString().slice(0, 10)}.${extension}`;
    a.hidden = true;
    host.element.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    note.textContent = t(locale, "ui.export.done", { count: fmt(rows.length) });
  } catch (err) {
    if (err instanceof UiExportTooLarge && format !== "clipboard" && format !== "print" && host.client.adapter.startExport && host.client.adapter.job) {
      return serverExport(host, format, scope === "selected" ? "selected" : "all", err.count);
    }
    note.dataset["uiTone"] = "danger";
    note.textContent =
      err instanceof UiExportTooLarge
        ? t(locale, "ui.export.tooLarge", { count: fmt(err.count), limit: fmt(UI_EXPORT_LIMIT) })
        : t(locale, "ui.export.failed", { reason: err instanceof Error ? err.message : String(err) });
  }
}

/** An export too large for the client, as a server job: progress and Cancel, then Download. */
async function serverExport(host: UiExportHost, format: UiExportFormat, scope: "selected" | "all", count: number): Promise<void> {
  const { locale, note } = host;
  const adapter = host.client.adapter;
  const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
  const controller = new AbortController();
  const show = (text: string, ...more: HTMLElement[]): void => note.replaceChildren(text, ...more);
  const cancel = el("button", { type: "button", class: "ui-button ui-table__button" }, t(locale, "ui.export.cancel"));
  cancel.dataset["uiAction"] = "cancel-export";
  cancel.addEventListener("click", () => controller.abort(new Error("cancelled")));
  const progress = (p?: number): void =>
    show(p === undefined ? t(locale, "ui.export.server", { count: fmt(count) }) : t(locale, "ui.export.serverProgress", { count: fmt(count), percent: Math.round(p * 100) }), cancel);
  progress();
  try {
    const { q, filter, sort } = host.base;
    const selection = scope === "selected" ? host.selection : { all: true as const, ...(q ? { q } : {}), ...(filter ? { filter } : {}), except: [] };
    const request = { format, columns: host.columns.map((c) => c.field), ...(sort ? { sort } : {}), selection, locale };
    const { jobId } = await adapter.startExport!(host.resource, request, { signal: controller.signal });
    const job = await followJob(adapter, jobId, { signal: controller.signal, onProgress: (j) => progress(j.progress) });
    if (job.status === "cancelled") return show(t(locale, "ui.export.cancelled"));
    if (job.status !== "done" || !job.result) throw new Error(job.error?.detail ?? job.error?.title ?? job.status);
    const url = safeUrl(job.result.url);
    if (!url) throw new Error("the download address is not a web link");
    const link = el("a", { href: url, class: "ui-table__download" }, t(locale, "ui.export.download"));
    link.download = "";
    show(`${t(locale, "ui.export.ready", { count: fmt(count) })} `, link);
  } catch (err) {
    if (controller.signal.aborted) return show(t(locale, "ui.export.cancelled"));
    note.dataset["uiTone"] = "danger";
    show(t(locale, "ui.export.failed", { reason: err instanceof Error ? err.message : String(err) }));
  }
}
