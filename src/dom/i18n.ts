/**
 * Framework texts (`ui.*` keys). The framework ships English only; an app adds its languages (or
 * overrides keys) with `addMessages`. The locale is the nearest `lang` attribute: it drives number
 * and date formatting even when no texts exist for it (they fall back to English).
 */
type Dict = Record<string, string>;

const messages: Record<string, Dict> = {
  en: {
    "ui.form.save": "Save",
    "ui.form.reset": "Reset",
    "ui.form.next": "Next",
    "ui.form.back": "Back",
    "ui.form.saving": "Saving…",
    "ui.form.saved": "Saved",
    "ui.form.errors": "{count} field(s) need attention",
    "ui.form.leaveTitle": "Discard your changes?",
    "ui.form.leaveMessage": "The changes in this form have not been saved.",
    "ui.form.discard": "Discard",
    "ui.form.keepEditing": "Keep editing",
    "ui.form.restore": "Restore",
    "ui.repeater.add": "Add",
    "ui.repeater.empty": "None yet.",
    "ui.repeater.move": "Move {name} (Alt+Arrow keys, or drag)",
    "ui.repeater.actions": "Actions for {name}",
    "ui.repeater.up": "Move up",
    "ui.repeater.down": "Move down",
    "ui.repeater.duplicate": "Duplicate",
    "ui.repeater.remove": "Remove",
    "ui.repeater.moved": "{name} moved to place {place}",
    "ui.repeater.removed": "{name} removed",
    "ui.form.draftFound": "Unsaved changes from {when}",
    "ui.form.draftRestore": "Restore them to carry on where you left off.",
    "ui.form.draftConflict": "The record has changed since. Restoring puts your changes over the new version.",
    "ui.field.required": "required",
    "ui.chips.add": "Add…",
    "ui.choices.all": "All",
    "ui.chips.remove": "Remove {value}",
    "ui.tabs.errors": "{count} field(s) need attention",
    "ui.page.new": "New",
    "ui.page.newRecord": "New record",
    "ui.page.back": "Back to list",
    "ui.page.loading": "Loading…",
    "ui.page.failed": "Could not open this record.",
    "ui.page.unsaved": "This record has unsaved changes: save or reset them first.",
    "ui.table.search": "Search",
    "ui.table.filter": "Filter {column}",
    "ui.table.clearFilters": "Clear filters ({count})",
    "ui.table.loading": "Loading…",
    "ui.table.empty": "Nothing here yet.",
    "ui.table.emptyFiltered": "No rows match the filters.",
    "ui.table.failed": "Could not load the rows.",
    "ui.table.retry": "Try again",
    "ui.table.range": "{from}–{to} of {total}",
    "ui.table.page": "Page {page} of {pages}",
    "ui.table.first": "First page",
    "ui.table.prev": "Previous page",
    "ui.table.next": "Next page",
    "ui.table.last": "Last page",
    "ui.table.pageSize": "Rows per page",
    "ui.table.export": "Export",
    "ui.table.rows": "{count} rows",
    "ui.export.scopeSelected": "Selected rows ({count})",
    "ui.export.scopePage": "Rows shown ({count})",
    "ui.export.scopeAll": "All matching rows ({count})",
    "ui.export.csv": "CSV",
    "ui.export.tsv": "TSV",
    "ui.export.xlsx": "Excel (XLSX)",
    "ui.export.json": "JSON",
    "ui.export.clipboard": "Copy (paste into a spreadsheet)",
    "ui.export.working": "Exporting…",
    "ui.export.done": "Exported {count} rows.",
    "ui.export.copied": "Copied {count} rows.",
    "ui.export.tooLarge": "{count} rows is more than {limit}: export them on the server.",
    "ui.export.failed": "Export failed: {reason}",
    "ui.table.columns": "Columns",
    "ui.table.showAll": "Show all",
    "ui.table.resetColumns": "Reset to default",
    "ui.table.column": "Column {column}",
    "ui.table.expand": "Details of {row}",
    "ui.table.totals": "Totals",
    "ui.table.sum": "Sum",
    "ui.table.avg": "Average",
    "ui.table.min": "Lowest",
    "ui.table.max": "Highest",
    "ui.table.count": "Count",
    "ui.table.pinStart": "Pin to start",
    "ui.table.pinEnd": "Pin to end",
    "ui.table.unpin": "Unpin",
    "ui.table.moveEarlier": "Move earlier",
    "ui.table.moveLater": "Move later",
    "ui.table.fitWidth": "Fit to content",
    "ui.table.resetWidth": "Reset width",
    "ui.table.hideColumn": "Hide column",
    "ui.table.actions": "Actions",
    "ui.table.rowActions": "Actions for {row}",
    "ui.table.confirm": "{action} {row}?",
    "ui.confirm.ok": "OK",
    "ui.dialog.close": "Close",
    "ui.breadcrumb.label": "Breadcrumb",
    "ui.breadcrumb.more": "Show {count} more levels",
    "ui.steps.done": "done",
    "ui.steps.current": "current step",
    "ui.steps.error": "has errors",
    "ui.anchor.label": "On this page",
    "ui.shell.menu": "Menu",
    "ui.shell.skip": "Skip to content",
    "ui.nav.label": "Main",
    "ui.alert.dismiss": "Dismiss",
    "ui.loading": "Loading…",
    "ui.autocomplete.count": "{count} suggestion(s), use the arrow keys to pick one",
    "ui.stat.up": "up",
    "ui.stat.down": "down",
    "ui.stat.flat": "unchanged",
    "ui.result.empty": "Nothing here yet",
    "ui.result.success": "Done",
    "ui.result.info": "Note",
    "ui.result.warning": "Check before going on",
    "ui.result.error": "Something went wrong",
    "ui.result.error.text": "Try again in a moment.",
    "ui.result.403": "You do not have access to this page",
    "ui.result.403.text": "Ask an administrator for access if you need it.",
    "ui.result.404": "Page not found",
    "ui.result.404.text": "The address may be wrong, or the page was moved or deleted.",
    "ui.result.500": "The server ran into a problem",
    "ui.result.500.text": "Try again in a moment.",
    "ui.password.show": "Show password",
    "ui.password.showShort": "Show",
    "ui.password.strength": "Strength: {level}",
    "ui.password.veryWeak": "very weak",
    "ui.password.weak": "weak",
    "ui.password.fair": "fair",
    "ui.password.good": "good",
    "ui.password.strong": "strong",
    "ui.range.from": "From",
    "ui.range.to": "To",
    "ui.range.presets": "Quick ranges",
    "ui.range.nextDay": "next day",
    "ui.range.today": "Today",
    "ui.range.yesterday": "Yesterday",
    "ui.range.last7": "Last 7 days",
    "ui.range.last30": "Last 30 days",
    "ui.range.thisWeek": "This week",
    "ui.range.thisMonth": "This month",
    "ui.range.lastMonth": "Last month",
    "ui.range.thisQuarter": "This quarter",
    "ui.range.thisYear": "This year",
    "ui.confirm.cancel": "Cancel",
    "ui.confirm.irreversible": "This cannot be undone.",
    "ui.action.open": "Open",
    "ui.action.edit": "Edit",
    "ui.action.duplicate": "Duplicate",
    "ui.action.delete": "Delete",
    "ui.page.deleted": "{row} was deleted.",
    "ui.page.deleteFailed": "{row} could not be deleted: {reason}",
    "ui.page.conflict": "someone else changed it; reload and try again.",
    "ui.table.shown": "{shown} of {total}",
    "ui.table.more": "Load more",
    "ui.table.end": "All rows are shown.",
    "ui.table.selectAll": "Select all rows on this page",
    "ui.table.selectRow": "Select row {row}",
    "ui.table.selected": "{count} selected",
    "ui.table.selectMatching": "Select all {total} matching rows",
    "ui.table.allSelected": "All {total} matching rows are selected",
    "ui.table.clearSelection": "Clear selection",
    "ui.table.filterChangedAsk": "The filter changed. Rows selected before stay selected, even those not shown.",
    "ui.table.keepSelection": "Keep selection",
    "ui.table.filterChangedDropped": "The filter changed, so the selection of all matching rows was cleared.",
    "ui.table.undoFilter": "Undo",
    "ui.table.sortAsc": "sorted ascending",
    "ui.table.sortDesc": "sorted descending",
    "ui.value.yes": "Yes",
    "ui.value.no": "No",
    "ui.value.none": "No value",
    "ui.select.placeholder": "Choose…",
    "ui.select.none": "(none)",
    "ui.select.search": "Search",
    "ui.select.empty": "No options",
    "ui.select.loading": "Loading…",
    "ui.select.failed": "Could not load the options.",
    "ui.select.parentFirst": "Choose {parent} first.",
    "ui.error.required": "This field is required.",
    "ui.error.type": "Enter a valid {type}.",
    "ui.error.enum": "Choose one of the options.",
    "ui.error.const": "This value is not allowed.",
    "ui.error.minLength": "Enter at least {minLength} characters.",
    "ui.error.maxLength": "Enter at most {maxLength} characters.",
    "ui.error.pattern": "The format is not valid.",
    "ui.error.format": "Enter a valid {format}.",
    "ui.error.format.email": "Enter an email address, like name@example.com.",
    "ui.error.format.uri": "Enter a full address, like https://example.com.",
    "ui.error.minimum": "Enter {minimum} or more.",
    "ui.error.maximum": "Enter {maximum} or less.",
    "ui.error.exclusiveMinimum": "Enter more than {exclusiveMinimum}.",
    "ui.error.exclusiveMaximum": "Enter less than {exclusiveMaximum}.",
    "ui.error.multipleOf": "Enter a multiple of {multipleOf}.",
    "ui.error.minItems": "Add at least {minItems}.",
    "ui.error.maxItems": "Add at most {maxItems}.",
    "ui.error.uniqueItems": "This entry is a duplicate.",
    "ui.error.x-ui-range": "The range is not valid.",
    "ui.error.x-ui-unique": "This value is already used.",
    "ui.error.x-ui-disabledDates": "{date} cannot be chosen.",
    "ui.error.x-ui-relation": "This value does not belong to the chosen parent.",
    "ui.error.unknown": "This value is not valid.",
  },
};

/** Adds or overrides texts of a locale (`"de"`, `"fr-CA"`, `"en"`…). */
export function addMessages(locale: string, dict: Dict): void {
  messages[locale] = { ...messages[locale], ...dict };
}

/**
 * The locale of `el`: its nearest `lang`, as a canonical tag (`fr-ca` → `fr-CA`); `en` when there is
 * none or it is not a valid tag. It is used as is for formatting; texts are looked up by `t`.
 */
export function localeOf(el: Element | null): string {
  const lang = el?.closest("[lang]")?.getAttribute("lang") || "en";
  try {
    return Intl.getCanonicalLocales(lang)[0] ?? "en";
  } catch {
    return "en";
  }
}

/** The texts for `locale`: its own, else its language's (`fr-CA` → `fr`), else none. */
const textsOf = (locale: string): Dict | undefined => messages[locale] ?? messages[locale.split("-")[0] ?? ""];

/** The text of `key` in `locale`, with `{name}` filled from `params`. Falls back to English, then the key. */
export function t(locale: string, key: string, params: Record<string, unknown> = {}): string {
  const text = textsOf(locale)?.[key] ?? messages["en"]?.[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = params[name];
    return v === undefined ? `{${name}}` : Array.isArray(v) ? v.join(", ") : String(v);
  });
}

/** The message of a validation error (`{ code, params }`). A rule's own code may have its own key. */
export function errorText(locale: string, error: { code: string; params?: Record<string, unknown> }): string {
  const known = (key: string): boolean => (textsOf(locale)?.[key] ?? messages["en"]?.[key]) !== undefined;
  const format = error.params?.["format"];
  // A format may have its own text (`ui.error.format.email`), else the generic one.
  const key = error.code === "format" && typeof format === "string" && known(`ui.error.format.${format}`) ? `ui.error.format.${format}` : `ui.error.${error.code}`;
  return t(locale, known(key) ? key : "ui.error.unknown", error.params ?? {});
}
