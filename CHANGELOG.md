# Changelog

kernway-ui follows [semantic versioning](https://semver.org). What counts as the public API, and so
what a major version may break:

- Element names (`ui-*`), their attributes, properties, methods and events (`ui-*`), as listed in
  `custom-elements.json`.
- The schema keywords (`x-ui-*`, `widget`) and what they mean; the backend contract
  (`docs/spec/backend-contract.md`) and its HTTP shapes.
- The exports of `kernway-ui`, `kernway-ui/loader`, `kernway-ui/dom` and `kernway-ui/testing` (their
  `.d.ts`), the theme tokens (`--ui-*`) and the i18n keys (`ui.*`).
- Error codes (`UI####`) keep their meaning; their wording may change.

Not public: CSS class names inside components (`.ui-*__*`), the DOM inside an element, file paths
under `dist/` other than the exports, and anything named with a leading `#` or `_`.

A minor version adds; a patch fixes. A deprecation is announced in a minor version, warned about in
development, and removed no sooner than the next major version.

## Unreleased

### Wave 4 (toward 1.0)
- `ui-page` template "report" (`x-ui-report`): a period (presets, `default`, a choice of time zone)
  over key figures (`ui-stat` totals), charts (`ui-chart-*`) and the table, on one shared query from
  the schema alone. A half-open range filter text `"[from,to)"` (`rangeText`, `rangeOf`) sent as
  `gte` / `lt`. Reference app R9 Sales report.
- Drawn date picker footer: `x-ui-options.footer: ["clear", "today"]` (or `footer="clear today"`),
  Clear not on a required field, Today disabled outside the limits; `ui.date.clear`, `ui.date.today`.
- `ui-table` columns: `width` is a column's starting width (fixed layout, border-box px; the person's
  resize wins); a numeric column with `align: "start"` keeps its sort mark after the title. With
  every column's width set the grid is their sum (`fill: true` stretches it to the frame).
- `ui-dialog` / `ui-drawer`: the close button's name ("Close", `ui.dialog.close`) follows a change of
  language; `close-label="text"` shows the word beside the ×. `data-ui-popup-width="anchor"` opens a
  menu hung from a button (a quick filter's) at least as wide as the button.
- `ui-table` toolbar as the schema sets it: `toolbar` (the parts' order), `icons` (a sign before any
  button's text; `refreshIcon` is `icons.refresh`), `iconOnly` (the sign alone, the text kept as the
  name). A quick filter with `label` shows its field's name in `.ui-table__quick-label` before the value.
- Popups are bottom sheets on a narrow window only: a touch screen (coarse pointer,
  `data-ui-input="touch"`) keeps them by their field and only makes targets bigger.
  `data-ui-popup` on an ancestor decides for a branch or an app: `"sheet"`, `"anchored"`, or the width
  in px under which popups are sheets (`wantsSheet`, used by every picker, select, menu and popover).
- Popup heights are the app's to set: `--ui-popup-block-size` (lists, 20rem), `--ui-popup-sheet-block-size`
  (70dvh), `--ui-calendar-popup-block-size` (none). A calendar is no longer cut to the list height
  when the select's stylesheet loads after the date's.
- A field with no `path` stands alone (a date on a toolbar): its own value (`value`), `ui-change`
  { value } on each change the person makes, no `ui-form` needed.
- Checks while typing (C7): an `x-ui-unique` field, or one with `x-ui-asyncValidate` (the registry's
  rule, which may return a promise, or without `fn` the server), is checked once per pause, the
  request before cancelled (`UiAdapter.validate`, `POST /{resource}/validate`; `UiDataClient.check`);
  the error shows under the field and holds Save back until the value changes (`UiForm.setChecked`).
  The example backend answers it.
- `<ui-context>.form`: a screen written by hand gives its own form state (`createForm`, a schema or
  none, its own `validate`) to the widgets it lays out; they bind, validate and show errors as in a
  generated form (roadmap F5). An error code that is a text key of the app's (`app.sale.short`)
  shows that text, without a `ui.error.*` key for it.
- A field laid out by hand writes its label, error and value again when the language changes or
  `addMessages` runs (a generated form is drawn again anyway).
- Reference app R6 Quick sale (`examples/apps/screens/quick-sale.js`): a product grid, a cart, cash or
  card, paid and change, saved as an order the server checks with the orders schema; no schema of
  its own. `apps.json` entries with `screen` load a module that draws the screen.
- `ui-table` virtual mode: the header checkbox selects (and clears) every matching row, named
  "Select all matching rows"; it was always off there. An export of all matching rows but some
  knows its count from the total and goes to the server job without reading pages first, and says
  how many rows it holds.
- Reference apps R1–R5, R7 and R8 (`examples/apps`, `npm run apps`): Contacts, Orders with lines, Employees
  with roles, Products with bulk actions, Settings, Transactions (a million rows, virtual, export jobs), Addresses (region → district → area), and a French dictionary of the app's own switched live; each screen from its schema alone, served with an
  example backend that checks writes with the same schemas and computes with the same functions.
- `ui-table` reference columns (`x-ui-options.resource`) show the record's name, read in one request
  per resource; a record is no longer named by its key when another field can name it; `hidden`
  hides `ui-page`, `ui-record`, `ui-resource-screen`, `ui-table` and forms whatever their display.
- Fields the form writes by itself: `x-ui-compute` (`registry.computes`, deps may name the field's
  own row with `*`: `/lines/*/qty`; computed fields are read-only, written again until stable) and
  `x-ui-default` (follows another field until edited by hand). `x-ui-roles` hides or locks a field
  when every one of the person's roles is listed (`UiFormOptions.roles`, `form.roles`); a hidden field
  is not validated and its value is sent back as read. Lint checks the shape of `x-ui-roles`.
- `<ui-context>`: `data`, `registry` and `roles` for every screen below it; `ui-form` takes registry
  and roles from it, `ui-page`, `ui-record` and `ui-resource-screen` their data client.
- Bulk actions reach the server: `UiAdapter.action` (`POST /{resource}/actions/{name}` with the
  selection), `UiDataClient.action`, `UiMemoryAdapter`'s `actions` (`delete` built in); `ui-page`
  runs a selection bar button the app does not take (`preventDefault` on `ui-bulk-action`) and says
  the outcome. `ui-bulk-action` and `ui-row-action` are cancelable.
- The schema linter and tree data are budgeted on their own, not as core every page loads.
- `ui-table` given its schema before it is on the page (a screen built, then attached): column titles
  are written again in the page's language when it connects, not left as the app's raw keys; quick
  filters' names (button label, menu) go through `t()` too.
- New releases noticed (backend-contract.md 16): `ui-adapter-rest` compares each response's `X-Release`
  with the page's `<meta name="ui-release">` and sends `ui-release` (`{ current, next }`) on
  `document` once per new release; it never reloads by itself. `release: { header }` names another
  header, `release: false` turns it off; `pageRelease`, `releaseWatcher` for other adapters. The mock
  server sends `X-Release` (`--release`).
- `ui-reference-map` (`widget: "reference-map"`): one value per record of another resource, an
  object keyed by the records' ids; a field per record, labelled with its name, drawn by
  `x-ui-options.value.widget`; a missing key shows the default as a placeholder, keys of records that
  are gone are kept. Field elements take a `placeholder` attribute.
- Groups in a tab (`x-ui-tabs[].groups`): blocks with their own `cols`, framed when titled, inner
  groups side by side by `width`; checked by `kernway-ui lint`, their titles listed by `i18n-check`.
  The schema texts lister moved to `src/cli/schema-texts.ts` (only the CLI uses it).
- Options in the server's order: `x-ui-options.sort` ("position", "-createdAt") for `ui-select`,
  `ui-listbox`, `ui-autocomplete` and `ui-reference-map` (`UiOptionsQuery.sort`; default the label).
- `"x-ui-label": false`, and the only field of a titled group: the label is read, not shown. Panels of
  a group count their columns on their own width, not the form's `x-ui-layout.cols` (at most that many,
  none under 12rem; a lone field fills the panel).
- `ui-gantt`: tasks with an outline (summary bars), milestones, finish-to-start links with conflicts
  marked, day/week/month scales, rescheduling by drag or keys, saved through the data client.
- `ui-tour`: a step-by-step guide that lights its target; remembered as seen.
- `ui-dashboard`: tiles each person arranges (drag, keys, resize, hide); layout saved.
- `ui-designer`: build a form from field kinds; plain JSON schema out, every other keyword kept.
- `ui-shell`: `nav="drawer" | "rail" | "full"` keeps one layout at every width.
- Coverage against five UI kits (`docs/spec/coverage.md`), and the parts it found missing:
  `ui-toolbar` (toggles, split buttons, menu bars), `ui-speed-dial`, `ui-back-to-top`,
  `ui-avatar-group`, `ui-inplace`, `ui-org-chart`, `ui-chat`, `ui-watermark`, and `ui-bottom-nav`
  (the shell's `bottom` slot on narrow screens).
- Labels follow the texts: `addMessages` after elements are on the page, or a changed `lang`,
  rewrites their fixed labels (`localize`, `onLocaleChange` in `kernway-ui/dom`).
- `ui-page`: `x-ui-page.create` / `delete` set to `false` for fixed lists; `toolbar: "inline"` and
  `title: false`; the `duplicate` row action.
- `ui-table`: row actions as buttons in the row (`inline`, `icon`), `refresh`, `search: "end"`,
  `table.lead`, the `check` widget for yes / no columns; `reload()` reads from the server.
- Date fields and `ui-color` draw their own picker on request (`x-ui-options.picker: "drawn"`,
  `data-ui-picker="drawn"`): the day typed in the person's order or chosen in a popover; a colour
  area and hue bar.
- `x-ui-table.titleField`; a row is named and linked by its first column that is not a picture (an
  avatar first made the address its name and dropped the link); avatar cells are decorative.
- Languages switched in place: every schema text through `t()` (option labels too, `labelText`); a
  form draws its fields again on its own state, tables, pages and records write their texts again;
  `loadLocale`, `frameworkMessages`, `textsStamp`, `dateLocaleOf` (`data-ui-date-locale`);
  `<ui-locale-switch>`; `kernway-ui i18n-check` for an app's dictionaries. The framework still ships
  English only: the keys are the framework's, the texts of other languages the app's.
- `ui-color`: a closed drawn picker no longer shows (its display opened it); `picker: false` keeps the
  palette only. `ui-week-hours` and `"x-ui-span": "full"` take a form's whole row. A widget module that
  fails to load is said in the console (UI1206). The gallery's screen opens a record by its address
  with lazily loaded widgets.
- Quick filters on a boolean field without an enum offer Yes and No. Quick filter `default` (picked when the address has no query), `x-ui-table.refreshIcon`,
  `x-ui-page.create[].variant`.
- `ui-photo` (one picture: preview, initials, upload or a data address), `ui-week-hours` (hours per
  day with "Same as Monday", a reference to compare and copy), `x-ui-layout.aside` (a side column of
  fields), `x-ui-page.recordActions` with `ui-record-action`, `uiReveal` (a value shown once); schema
  titles and descriptions may be the app's text keys; an avatar cell takes only a picture's address.
- `ui-table` `quickFilters` (a value per field from the toolbar, an exact filter), `align` and amounts
  at the end (a CSS order bug kept them at the start), cell widgets `avatar` and `swatch`,
  `pager: "compact"`; row buttons in the text colour.
- `ui-record`: leaving drops the changes, so a hidden record no longer holds the tab
  (`beforeunload`) and the way back asks once; `discard()`.
- Screens with their own addresses: `<ui-record>` (one record across the screen, the way back,
  Delete, leaving unsaved asked), `<ui-resource-screen>` (list or record by the address, the list
  kept as it was), `x-ui-page.routes` (or made from `detailRoute`), `matchRoute`, `uiNavigate`;
  ui-page "list" goes to those addresses. ui-page's pane and ui-record share `UiRecordView`.
- `x-ui-layout.cols` sets a form's columns by its width; `"x-ui-form": false` keeps a property out
  of the form. A table fitted to its height inside ui-page gets the height passed down.
- `ui-table` `columnsButton: false`, `filterButton: false`, `export: false` leave out those buttons;
  `ui-page` `x-ui-page.create` may list New buttons, each with its preset values.
- `ui-table` `pageSize: "fit"`: as many rows per page as the table's height holds, measured again
  when the table or its rows change size.
- `ui-select` `filterBy`: enum options narrowed by another field's value, with the parent rules of
  resource options (disabled while it is empty, cleared when it changes).
- Numbers and money can follow their own locale: `data-ui-number-locale` on an ancestor
  (`numberLocaleOf`), for money, percent, table cells, totals and subtotals; dates and texts keep the
  language. A money field's currency shows as its symbol in the amount ("$12.50").
- The drawn date picker's sheet: the months fill it (up to 32rem, centred) in seven equal columns;
  calendars use the narrow day names where the short ones are long (a one- or two-letter name rather
  than a whole word).
- `ui-table`: the actions column sticks to the end when the columns scroll sideways, and keeps the
  width of its buttons in a sized (fixed) layout; in cards the buttons wrap.
- `ui-form` loads the modules of the widgets its schema uses that it does not bring itself; a `ui-*`
  tag nobody defines is reported once (`UI1205`).

### Wave 3 (0.3)
- Charts: bar, line, area, pie, donut, combo, scatter, heat map, funnel, sparkline, gauge (own SVG,
  table alternative, PNG/SVG export); `ui-pivot`.
- Calendars: `ui-scheduler`, `ui-resource-timeline`, `ui-recurrence` (RRULE).
- `ui-kanban`; editors `ui-rich-text`, `ui-markdown`, `ui-code`, `ui-json`, `ui-diff`.
- Table: in-cell editing, grouping with subtotals, user-built AND/OR filters, saved views.
- `ui-mention`, `ui-signature`, `ui-camera`, `ui-qrcode`, `ui-barcode`, `ui-command-palette`.
- Real time (SSE changes, a new-record bar, conflicts compared in `ui-page`), offline and retry
  (`resilient`, `ui-offline`), `ui-devtools` with `recorded()`.

### Wave 2 (0.2)
- Table: virtual mode, resize/pin/reorder columns, row expansion, totals, export (CSV, XLSX, print,
  server jobs).
- `ui-import` (CSV, TSV, JSON, XLSX; mapping, checks, server jobs).
- Choices: `ui-tree`, `ui-tree-select`, `ui-cascader`, `ui-transfer`, `ui-tree-table`.
- Dates: `ui-calendar`, periods (month, quarter, year, week), `ui-duration`, `ui-timezone`.
- Files: `ui-file` (resumable chunks), `ui-image` (crop, turn, downsize), `ui-image-view`,
  `ui-gallery`.
- Shaped input: `ui-mask`, `ui-phone`, `ui-otp`; picked values: `ui-slider`, `ui-rating`,
  `ui-color`; `ui-split`, `ui-timeline`, `ui-playground`.

### Wave 1 (0.1)
- The schema engine (plain JSON schema, named rules, `*When` conditions, wizards), signals, the
  form, the field widgets, `ui-table`, `ui-page`, the data client and REST adapter, the backend
  contract and its conformance suite.
- Display, feedback, overlays, navigation and layout components; `ui-shell`.
- Style packs (crisp, soft), light/dark/high-contrast themes from one seed colour, density, touch
  mode; component styles in `@layer ui.*` from `--ui-*` tokens only.
- `kernway-ui/testing` (`formHarness`, `mountScreen`, `memoryAdapter`), the loader by tag and
  `custom-elements.json`.
