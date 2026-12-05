# Component catalog, `ui-table` spec, form behavior, date and time

> Draft 2026-12-02. Every component is a custom element with the `ui-` prefix (convention in `CLAUDE.md`).
> What the server must provide is in `docs/spec/backend-contract.md`.

## 1. Component catalog

### 1.0 What "complete" means
"Every UI case" is defined measurably as follows:
- **Components:** the union of all components of 5 enterprise UI kits: Ant Design, MUI, PrimeReact, SAP UI5,
  Vaadin. Every component present in **any** of those 5 kits must exist in kernway-ui.
- **Patterns:** plus the business patterns in sections 3, 4, 5.

Before closing 1.0, build the mapping table `docs/spec/coverage.md` (components of the 5 kits ↔ kernway-ui
components). Empty cells must be 0, or have a stated reason.

The **Wave** column gives the build wave the component belongs to in `docs/plan/roadmap.md` (W1–W4). All waves
are part of 1.0.

### 1.1 Input
| Component | Purpose | Wave |
|---|---|---|
| `ui-text` | Text field, with prefix/suffix, clear button, character counter | W1 |
| `ui-password` | Show/hide password, strength meter | W1 |
| `ui-email`, `ui-url` | Text field with format check | W1 |
| `ui-phone` | Country code picker, per-country formatting, stored as E.164 | W2 |
| `ui-number` | Number, min/max/step, increment/decrement buttons | W1 |
| `ui-money`, `ui-percent` | Money/percent per locale, stored as an integer in the smallest unit | W1 |
| `ui-mask` | Masked input (`99/99/9999`, tax ID…) | W2 |
| `ui-otp` | Multi-box OTP/PIN field, accepts pasting the whole string | W2 |
| `ui-textarea` | Multi-line, auto-grow | W1 |
| `ui-checkbox`, `ui-checkbox-group` | One or many choices, tri-state | W1 |
| `ui-radio-group`, `ui-segmented` | Pick one | W1 |
| `ui-switch` | On/off | W1 |
| `ui-slider` | Single value or range, with ticks | W2 |
| `ui-rating` | Star rating, half stars | W2 |
| `ui-color` | Color picker, code input, suggested palette | W2 |
| `ui-chips` | Enter multiple values as tags | W1 |
| `ui-search` | Search field, debounce, cancels the previous request | W1 |
| `ui-autocomplete` | Type to get suggestions, free values allowed | W1 |
| `ui-mention` | Type `@` to get person/object suggestions (section 9.7) | W3 |

### 1.2 Selection
| Component | Purpose | Wave |
|---|---|---|
| `ui-select` | Single/multi, search, groups, options loaded incrementally from the server (virtualized), create new option, **depends on other fields** (section 3.1) | W1 |
| `ui-cascader` | Hierarchical pick in one field (Province › District › Ward), each level loaded lazily | W2 |
| `ui-tree-select` | Pick in a tree, single/multi, select a whole branch | W2 |
| `ui-transfer` | Two lists moving items back and forth, search, virtualized | W2 |
| `ui-listbox` | Always-visible selection list | W1 |

### 1.3 Date and time (spec in section 4)
| Component | Purpose | Wave |
|---|---|---|
| `ui-date`, `ui-time`, `ui-datetime` | Date, time, date-time | W1 |
| `ui-date-range`, `ui-datetime-range`, `ui-time-range` | From/to range, with presets | W1 |
| `ui-month`, `ui-quarter`, `ui-year`, `ui-week` | Pick by period, also as a range | W2 |
| `ui-calendar` | Calendar shown inline on the page (no popup) | W2 |
| `ui-timezone` | Time zone picker | W2 |
| `ui-duration` | Enter a duration (2 hours 30 minutes) | W2 |
| `ui-week-hours` | Working hours over a week (`widget: "week-hours"`): a row per day, Monday to Sunday, with a switch and start/end times; the value `[{ day: 1–7, enabled, start: "HH:MM", end: "HH:MM" }]`. "Same as Monday" copies Monday to every day; `x-ui-options.reference` (an array like the value, or `{ "$field": "/path" }`) adds "Same as business hours" (`referenceLabel`, a text key) and outlines in the danger colour each day that differs; a day that ends before it starts is invalid; `start` / `end` fill days not in the value (09:00, 17:00) | W3 |
| `ui-reference-map` | One value per record of another resource (`widget: "reference-map"`): the value is an object keyed by the records' ids, `{ "<id>": 12.5 }`, its values described by `additionalProperties`. `x-ui-options`: `resource`, `filter` (with `{ "$field": … }` values), `labelField`, `sort` (the records' order, as a list's `sort`: `"position"`, `"-createdAt"`; default the name), `value` (`{ "widget": "percent" }`, else the widget of `additionalProperties`' type), `cols` (at most that many per row, default 3, fewer when a cell would be under 12rem). A field per record, labelled with its name, at `<path>/<id>`: validated, dirty and readonly like any field. No row is added, removed or moved by hand. A record with no key shows the `default` of `additionalProperties` as a placeholder (the key is written when typed; a server reads a missing key as the default); keys of records that are gone stay in the value and are not drawn | W4 |
| `ui-recurrence` | Recurrence: daily/weekly/monthly, per the RRULE standard | W3 |

### 1.4 Files, media, editing
| Component | Purpose | Wave |
|---|---|---|
| `ui-file` | Drag and drop, multiple files, type/size limits, progress, **chunked upload + resume after network loss** | W2 |
| `ui-image` | Image upload, preview, crop, rotate, downscale before sending | W2 |
| `ui-avatar` | Profile picture, initials when there is no image | W1 |
| `ui-avatar-group` | Avatars overlapped, "+n" for the rest, one label naming everyone | W4 |
| `ui-signature` | Handwritten signature, export PNG/SVG (section 8.5) | W3 |
| `ui-camera` | Take a photo/scan a code from the camera (section 8.6) | W3 |
| `ui-rich-text` | Rich text editing: bold/italic, lists, tables, links, images, clean paste from Word | W3 |
| `ui-markdown` | Markdown editing + preview | W3 |
| `ui-code` | Code field with syntax highlighting, line numbers | W3 |
| `ui-json` | Edit JSON as a tree or as text, schema check | W3 |

### 1.5 Data display
| Component | Purpose | Wave |
|---|---|---|
| `ui-table` | Full data grid (section 2) | W1–W2 |
| `ui-pivot` | One value by two fields (rows × columns) with server totals, axes picked by the user (section 2.10) | W3 |
| `ui-tree`, `ui-tree-table` | Tree; tree inside a table, branches loaded lazily | W2 |
| `ui-list`, `ui-virtual-list` | List; virtual list of millions of rows | W1 |
| `ui-descriptions` | Label/value pairs for detail pages | W1 |
| `ui-card`, `ui-stat` | Card; KPI figure with up/down comparison | W1 |
| `ui-timeline` | Event timeline, change history | W2 |
| `ui-diff` | Compare two versions of a record (history/audit) | W3 |
| `ui-badge`, `ui-tag`, `ui-truncate`, `ui-tooltip` | Labels; "…" truncation showing the full text on hover/focus | W1 |
| `ui-inplace` | A value shown as text that turns into its field, saved or cancelled in place | W4 |
| `ui-org-chart` | A hierarchy drawn top-down as boxes and lines (a WAI-ARIA tree; an indented list when narrow) | W4 |
| `ui-chat` | A conversation: messages by day in a live log, a box to write the next one | W4 |
| `ui-watermark` | A faint repeated text over a region, on screen and on paper | W4 |
| `ui-image-view`, `ui-gallery` | Zoomed image view, image carousel | W2 |
| `ui-progress` | Progress bar/ring | W1 |
| `ui-qrcode`, `ui-barcode` | Generate QR codes, barcodes (Code128, EAN-13) (section 8.4) | W3 |
| `ui-empty`, `ui-result` | Empty state; result page (success, error, 403, 404) | W1 |

### 1.6 Charts (hand-written SVG)
| Component | Wave |
|---|---|
| `ui-chart-line`, `ui-chart-area`, `ui-chart-bar` (vertical, horizontal, stacked, grouped) | W3 |
| `ui-chart-pie` (including donut), `ui-chart-scatter`, `ui-chart-combo` (bar + line) | W3 |
| `ui-sparkline`, `ui-gauge`, `ui-heatmap`, `ui-funnel` | W3 |

Every chart has tooltips, a legend that toggles series, an alternative data table for screen readers,
and can export PNG/SVG.

### 1.7 Calendars, scheduling, boards
| Component | Purpose | Wave |
|---|---|---|
| `ui-scheduler` | Event calendar in month/week/day/list views, drag to create/move/resize events, recurring events | W3 |
| `ui-resource-timeline` | Calendar by resource (people, rooms, machines) on a time axis | W3 |
| `ui-gantt` | Gantt: tasks, dependencies, drag to reschedule (section 15) | W4 |
| `ui-kanban` | Column board with drag-and-drop cards, WIP limits, incremental loading per column | W3 |

### 1.8 Navigation and layout
| Component | Purpose | Wave |
|---|---|---|
| `ui-shell` | App frame: header, collapsible sidebar, content area, responsive; `nav="drawer"` (or rail, full) keeps one layout at every width | W1 |
| `ui-nav-menu` | Multi-level menu, hidden by role, marks the active item | W1 |
| `ui-tabs`, `ui-breadcrumb`, `ui-pagination`, `ui-steps` | | W1 |
| `ui-accordion`, `ui-divider`, `ui-anchor` | | W1 |
| `ui-split` | Split panes, drag to resize | W2 |
| `ui-grid`, `ui-stack` | Responsive grid/stack layout | W1 |
| `ui-toolbar` | A row of controls with one tab stop: toggles, split buttons, menu buttons (a menu bar) | W4 |
| `ui-bottom-nav` | The main places as a bar along the bottom, shown by `ui-shell` on narrow screens | W4 |
| `ui-speed-dial`, `ui-back-to-top` | Floating action button (alone or opening its actions); back to the top after scrolling | W4 |
| `ui-command-palette` | Ctrl/Cmd + K: find screens, find records, run commands (section 10.4) | W3 |
| `ui-dashboard` | Widget grid with drag/resize, layout saved per user (section 17) | W4 |

### 1.9 Feedback and overlays
| Component | Wave |
|---|---|
| `ui-dialog`, `ui-drawer`, `ui-popover`, `ui-confirm` | W1 |
| `uiReveal(host, { title, message, value })`: a value shown once (a new password, a key), selected in a read-only box, with Copy and Close; nothing of it stays in the page once closed | W3 |
| `ui-menu` (`⋯` button, dropdown menu, context menu, submenus) | W1 |
| `ui-toast` (with an Undo button), `ui-alert`, `ui-banner` | W1 |
| `ui-spinner`, `ui-skeleton`, `ui-loading-overlay` | W1 |
| `ui-offline` (the connection lost / back, changes waiting; section 7.2) | W3 |
| `ui-tour` (step-by-step on-screen guide; section 16) | W4 |

### 1.10 Tools
| Tool | Purpose | Wave |
|---|---|---|
| `ui-playground` | Type a schema, see the screen immediately, see meta-validate errors | W2 |
| `ui-devtools` | View the final schema, form state, adapter requests (section 10.5) | W3 |
| `ui-designer` | Build forms/screens by drag and drop, export to JSON schema (section 18) | W4 |
| Gallery page | Every component has an example page, every variant, every state | W1–W4 |


## 2. `ui-table`: specification

### 2.1 Schema declaration (example)

```json
{
  "resource": "orders",
  "x-ui-table": {
    "mode": "virtual",
    "rowKey": "id",
    "selection": "multi",
    "rowClick": "open",
    "detailRoute": "/orders/{id}",
    "expand": { "type": "table", "resource": "orders/{id}/lines" },
    "columns": [
      { "field": "code",     "width": 120, "pin": "left", "x-ui-sortable": true },
      { "field": "customer", "truncate": true, "x-ui-filterable": "text" },
      { "field": "total",    "widget": "money", "x-ui-sortable": true, "x-ui-filterable": "range", "aggregate": "sum" },
      { "field": "status",   "widget": "badge", "x-ui-filterable": "enum" },
      { "field": "note",     "hidden": true, "truncate": true }
    ],
    "rowActions": [
      { "name": "edit",      "label": "ui.action.edit" },
      { "name": "duplicate", "label": "ui.action.duplicate" },
      { "type": "separator" },
      { "name": "delete",    "label": "ui.action.delete", "danger": true, "confirm": true, "roles": ["manager"] }
    ],
    "bulkActions": ["delete", "export"],
    "export": ["csv", "tsv", "xlsx", "json", "pdf", "print", "clipboard"]
  }
}
```

### 2.2 Data loading modes

| `mode` | When to use | How it loads | Server needs |
|---|---|---|---|
| `pages` | Ordinary table with page numbers | One request per page | `page/size`, `total` |
| `virtual` | Thousands to **millions** of rows, seamless scrolling, drag the scrollbar anywhere | Data is split into blocks (default 100 rows); only the visible block + 1 buffer block on each side is loaded; old blocks are evicted from the cache when the limit is exceeded (default 30 blocks) | `offset/limit`, `total` (exact or estimated) |
| `infinite` | Long scroll-down-only lists (orders, logs, timelines), no page jumping needed | When scrolled near the bottom (25% of the viewport left), load the next block with `offset = rows currently loaded`, `limit = size`, appended below; a "Load more" button for keyboard/screen readers; after saving a record, re-read exactly the number of rows currently shown in one request | `offset/limit`; `total` if available (otherwise stop when a block returns fewer than `limit`). `cursor` (keyset) for very large tables: later |

**Rows that fit (`"pageSize": "fit"`, `pages` mode):** for screens that must not scroll (a till, a
kiosk), as many rows per page as the table's height holds. The table fills the height its place gives
it (`block-size: 100%`, so its parent needs a height, e.g. a flex or grid cell); the rows get what the
toolbar, header, totals and pager leave. It is measured again after each page drawn and whenever the
table or its rows change size (a detail pane opening beside it, names wrapping onto two lines): fewer
rows when they overflow, more when rows as tall as the tallest fit; the first row shown stays on the
page shown. The fitted size is not written into the address.

Common rules for all three modes:
- The DOM holds only the visible rows + buffer (≤ 100 rows) regardless of the total row count.
- Changing sort/filter/search: debounce 300 ms, **cancel the in-flight request** (AbortController), clear the block cache,
  scroll back to the top.
- Fast scrollbar dragging: only load the block where scrolling stops; blocks not yet reached render `ui-skeleton`.
- Table state (page, size, sort, search, filters) is written to the URL with `"x-ui-table": { "url": true }`
  (`?page=2&sort=-total&q=lee&f.status=paid`), so F5 and shared links restore it; a string prefixes the keys
  (`"url": "orders"` → `orders.page`) when two tables share a page. Defaults are left out; a hand-edited link
  can only ask for columns the schema marks sortable or filterable. Column choice stays in `stateStore`.

### 2.3 Sorting and filtering (both server-side)
- Click a header: ascending → descending → none. Shift + click: multi-column sort, with order numbers on the headers.
- Filter types per column: `text` (contains), `enum` (multi-select), `range` (number or money from/to), `date-range`,
  `boolean`. Either a filter row below the headers or a filter field in the column menu, chosen by configuration.
- A global search field `q` for the whole table.
- Show the number of active filters, with a "Clear filters" button.
- Only columns with `x-ui-sortable` / `x-ui-filterable` allow sorting/filtering (matching DB-side indexes).
- **Quick filters** on the toolbar, one value each: `"quickFilters": [{ "field": "kind", "all": "app.items.all" },
  { "field": "categoryId", "resource": "categories", "labelField": "name", "filter": { … } }]`. A button
  reads "All" (or the `all` text) until a value is picked from its menu (the field's `enum` with its
  labels, Yes and No for a boolean, or the resource's records), then that value; its name says the field ("Kind: Product"). `"label": true`
  (or a text key) shows the field's name on the button too, in `.ui-table__quick-label` before the value
  in `.ui-table__quick-value`, for the app's style to lay out (beside it, or notched into an outline). A
  pick is an exact filter (`filter[field]=value`), kept with the column filters (address, saved views,
  "Clear filters"); "All" removes it. The field needs no column and counts as filterable. `"default": true`
  picks that value when the table opens with nothing in its address (a shared query or a saved view
  wins over it).

### 2.4 Columns
- Column menu ("Visible columns"): toggle each column, search columns by name, "Show all", "Reset to default".
- Drag a title to reorder columns (within its pinned side; a short move still counts as a click), drag to resize, pin to the start or the end, double-click a column edge to fit content.
- Each column title has its own menu (right click, long press, Shift+F10 or the menu key): pin to the
  start / end, unpin, move earlier / later, fit to content, reset width, hide. On a focused title,
  Alt + Left / Right makes the column narrower / wider. Pinned columns stick to their side while the
  rest scroll under them; the selection box and the `⋯` column stick with them.
- Column configuration is saved per user via `UiStateStore` (default `localStorage`; the app can replace it with
  server-side storage).
- Long text: `truncate: true` truncates with "…" via `ui-truncate` and shows the full text on hover or focus;
  `wrap: true` wraps.
- Footer total row (column `aggregate`: sum, avg, min, max, count) computed **over all data matching
  the filter**, returned by the server, not computed over the visible page. The totals ride on the
  list read (`aggregate=total:sum`, contract section 2): one request for rows and totals; in virtual
  mode only the first block asks for them. The row sticks to the bottom of the scroll box; in the
  card layout each total is labelled "column · operation".

### 2.5 Row selection
| Setting | Behavior |
|---|---|
| `selection: "none"` | No selection |
| `selection: "single"` | Click a row (or the radio at the start of the row) to select one row |
| `selection: "multi"` | Checkbox at the **start of the row**; the header checkbox has 3 states (none, some, all); Shift + click selects a range; Ctrl/Cmd + click adds/removes single rows |

- The header checkbox selects the loaded rows; right after, a bar shows "100 rows selected. **Select all
  1,234,567 rows matching the filter?**"
- Select-all-by-filter **does not load millions of ids** to the client. The selection is kept as
  `{ "all": true, "filter": {...}, "q": "...", "except": [deselected ids] }` and sent as-is to the server when
  running a bulk action or an export.
- The bulk action bar appears when rows are selected: row count, the `bulkActions`, "Deselect".
- The selection is kept while scrolling and changing pages. A new search or filter under a selection:
  rows picked by id stay selected and the selection bar asks to keep them ("Keep selection", or its
  "Clear selection"); "all matching" would now mean other rows, so it is cleared, and the bar offers
  "Undo", which brings back both the selection and the search and filter it was made under.

### 2.6 Row click, row expansion, row menu
- `rowClick`:
  - `open`: open the detail page via `detailRoute`. The row is a real link, so Ctrl/Cmd + click or middle click
    opens a new tab.
  - `drawer`: open the detail in a `ui-drawer` beside the table.
  - `select`: click to select the row.
  - `expand`: click to expand the row.
  - `none`: click does nothing.
- Clicking the checkbox, the expand button or the `⋯` menu button does **not** trigger `rowClick`.
- Row expansion (`expand`):
  - A ▸ button at the start of the row's first cell; → on it opens the row, ← closes it.
  - `expand.type`: `"table"`, a child `ui-table` of `expand.resource` (`{field}` filled from the row,
    e.g. `orders/{id}/lines`) with the columns of `expand.schema`; `"record"`, the row's values
    read-only (`ui-descriptions`, `expand.fields` picking them); any other name, a renderer the app
    registers with `registerRowRenderer(name, (host, row, { data, locale }) => …)` (`kernway-ui/dom`).
  - The content is made on the first expansion (lazy) and kept by row key: opening the row again,
    another page drawn or the row scrolled back into view reads nothing.
  - Expand several rows at once or only one row (`expand.single`).
  - Keys, clicks and focus inside the content belong to it, not to the outer grid.
  - In virtual mode the space below the drawn rows takes up the expanded rows' real height (also
    when it changes later), so the scroll range and position do not move.
- Row menu: the `⋯` button at the end of the row opens a `ui-menu` with the `rowActions` (text + optional icon). Right-clicking a row
  opens the same menu. Items are hidden or disabled by role/condition; `danger` items ask for confirmation.
- Row buttons: an action with `inline: true` is a button in the row itself (its `icon`, named and
  titled by its label and the row; no icon: the label as text), before `⋯`, which then holds only the
  rest (no `⋯` when every action is inline). ← / → move between the buttons of the cell; a right
  click or the menu key still lists every action. `ui-page` answers `duplicate` with a new record
  filled from the row (not its key, version or read-only fields).
- Toolbar look, all the app's: `"toolbar": ["refresh", "columns", "lead", "quick", "search"]` puts those parts
  first in that order (parts: refresh, quick, lead, search, clear, note, filter, group, views, columns,
  export; the rest follow); `"icons": { "columns": "⊞", "export": "⤓" }` a sign before a button's text;
  `"iconOnly": true` (or a list of parts) the sign alone, the text kept as the button's name.
- Toolbar: `"refresh": true` adds Refresh (`"refreshIcon": "⟳"`: a sign before its text), which reads the current page again from the server (the
  client's cached reads of the resource are dropped, as `table.reload()` does); `"search": "end"`
  puts the search box at the end of the row. `table.lead` is the start of the toolbar, for a page's
  or an app's own buttons (`ui-page` with `x-ui-page.toolbar: "inline"` puts New there).
  `"columnsButton": false`, `"filterButton": false` and `"export": false` leave out the Columns,
  Filter and Export buttons (the column menu on a title stays).
- A yes / no column with `"widget": "check"` shows ✓ (success colour) or ✗ (danger colour), read
  out as the words.

### 2.7 Data export (`ui-export`)
| Format | Where | Notes |
|---|---|---|
| CSV, TSV | Client (≤ threshold) or server | UTF-8 with BOM so Excel opens non-ASCII text correctly; selectable delimiter |
| JSON | Client or server | Keeps the original data types |
| XLSX | Client (hand-written, compressed with the browser's built-in `CompressionStream`) or server | Money/date cells keep their number/date type, not strings |
| PDF | Server | The client does not generate PDF itself; use "Print" if there is no server |
| Print | Client | Dedicated print stylesheet, table header repeated on every page |
| Clipboard | Client | Pastes straight into Excel/Sheets (as TSV) |

- **Scope:** selected rows, the visible page/block, or **all rows matching the filter**.
- **Columns:** the currently shown columns in on-screen order, or a custom column selection.
- **Threshold:** ≤ 10,000 rows are exported on the client; larger exports move to a **server-side job** (contract section 9)
  with a progress bar, cancellable, with a download link when done. The job runs through the
  adapter's optional `startExport` / `job` / `cancelJob` (`followJob` in `kernway-ui/data` follows
  one to its end); an adapter without them keeps the client limit and says so.
- **Security:** formula injection is blocked: cells starting with `=`, `+`, `-`, `@`, tab or CR get a `'` prefix
  in CSV/TSV/XLSX.
- Additional formats (e.g. XML) are registered by name via `registerExporter` (`kernway-ui/dom`):
  `{ label, extension, type, write(rows, columns, { locale }) }` returning text, bytes or a Blob;
  the menu lists them after the built-in ones.
- Print builds a document of its own in a hidden frame (the chosen rows, not only those drawn;
  cells as the table shows them; the header row on every page; black on white whatever the theme).

### 2.8 Keyboard and accessibility
- Follows the WAI-ARIA `grid` pattern:
  - Move between cells: arrow keys, Home/End, PageUp/PageDown.
  - Space: select the row. Enter: trigger `rowClick`. →/← on an expandable row: expand/collapse the row.
  - Shift + F10 or the Menu key: open the row menu.
- `aria-rowcount` equals the real total row count (including rows not yet loaded); `aria-rowindex` is correct on every virtual row.
- In virtual mode the grid keys reach rows not drawn yet: Arrow and Page keys past the drawn rows,
  and Ctrl+End, scroll to the row and focus it once its data is in; Ctrl+Home goes back to the header.
  The grid keeps one tab stop (in the header while no cell has had focus) across redraws.
- Column headers have `aria-sort`; checkboxes have readable labels ("Select row ORD-001").

### 2.9 States and display
- All states are covered: initial loading (skeleton), loading more, empty, empty due to filters (with a clear-filters
  button), error (with a retry button).
- Sticky headers when scrolling; pinned columns stick when scrolling horizontally; the actions column
  sticks to the end.
- A row's name (its link with `rowClick: "open"`, its buttons' "Edit, Ann Lee", a record's title)
  comes from `x-ui-table.titleField`, else the first column that is not a picture (avatar, swatch,
  image…). A picture cell is decorative: the row is named by that column.
- Amounts (number, integer, money, percent) sit at the end of their column, header included; a
  column's `"align": "start" | "center" | "end"` says otherwise (title included). A column's `"width"`
  (px, border-box) is its starting width: the grid takes fixed layout, the person's resize wins. With
  every shown column's width set (by the schema or the person), the grid is just their sum and the
  rest of the row stays empty; `"fill": true` stretches it to its frame instead.
- Cell widgets besides `badge` and `check`: `"avatar"` (the field is a picture's address,
  `x-ui-options.nameField` names the person: initials without a picture, a person's outline without
  either) and `"swatch"` (the field is a colour: a chip with a sample text, `x-ui-options.text`, in the
  colour of the field named by `x-ui-options.fore`, else the ink that reads on it). Column-level
  `x-ui-options` add to the property's.
- `"pager": "compact"`: rows per page (a select; left out with `pageSize: "fit"`), "1–50 of 152" and
  ‹ › together at the end, in place of the numbered pager.
- A row's own action buttons (`inline`) are drawn in the text colour, strong, at least a control wide.
- Three row densities: compact, normal, comfortable.

### 2.10 Table extras (wave W3)
- Inline cell editing: uses the field's own widget and validation rules; save per row or
  save in batch. Done, with `x-ui-table.edit`:
  - `"row"`: a row's changes go in one `patch` when focus leaves the row, or on Enter.
    `"batch"`: changes stay as drafts until "Save changes" in a bar under the toolbar ("Changed
    rows: n", Save changes, Discard changes); drafts outlive paging, sorting and redraws.
  - Double click or F2 on a cell opens the widget a form would use (a list of choices is a
    select), bound to a form of the row, so the schema's rules check it. Its label stays for
    screen readers only; the column title names it.
  - Enter or leaving the cell keeps the value; an invalid one keeps the editor open with its
    message. Tab keeps it and edits the next editable cell (Shift+Tab: the previous one). Escape
    puts the old value back.
  - Read-only columns (`readOnly`) and the row key are not editable.
  - Changed cells are marked (`data-ui-changed`); a cell the server refused has `aria-invalid`
    and the message as its title, and its editor opens again with the server's message.
  - Saving uses the data client's optimistic `patch` (rows show the change at once and go back
    if refused); rows need their `version` (backend-contract.md 2). Outcomes are said in the
    table's status note.
- Row grouping (group by) with subtotals, groups loaded lazily server-side. Done:
  - Columns marked `x-ui-groupable` (`true`, or a date column's bucket: `"month"`, `"day"`,
    `"week"`, `"quarter"`, `"year"`) are offered by **Group** in the toolbar ("No grouping" and
    each such column; the button then reads "Group: Status"). Not offered in virtual mode.
  - Grouped, the table asks only for the groups (`group=` with `limit=0`, backend-contract.md 2):
    each is a row with a toggle (its value and row count, `aria-expanded`, named "Paid, 12 rows")
    and the subtotals of the columns that have an `aggregate`; the footer keeps the totals of
    all rows. No value is a group of its own, first; a month reads "March 2026".
  - Opening a group reads its rows then, a page at a time ("Show more (10 of 59)"). They are the
    table's usual rows: selection, menus, editing and details work on them. Open groups stay
    open across redraws and are read again when the data changes; another query closes them.
  - The pager is hidden while grouped. The grouping is part of the query: kept in the address
    (`group=status`) and in saved views, only on a groupable column.
- Pivot. Done, as `<ui-pivot>`: one value by two fields, rows and columns.
  ```html
  <ui-pivot query="orders" rows="customer" columns="orderedOn:quarter" value="total:sum" label="Orders" heat></ui-pivot>
  ```
  - `value`: `field:op` (sum, avg, min, max, count), or `count` for the number of rows (a count
    on the row key). `rows` / `columns`: a group field, a date one with its bucket.
  - Data from a shared query (the screen's filters apply) or a `resource`, through the data
    client. Three grouped requests (`limit=0`, backend-contract.md 2): the cells, the row totals,
    the column totals with the grand total; every total is the server's (no average of averages).
  - With a `schema`, three selects (Rows, Columns, Value) offer the fields marked
    `x-ui-groupable` and the number fields (sum, average) or the row count; the schema also gives
    titles, option labels and money formats.
  - A native table: caption ("Orders · Sum of Total"), column and row headers, a total column and
    row. It scrolls inside its box with the column titles, row titles and totals held in place.
    An empty cell shows "—" named "No value". `heat` shades cells by their size.
- Tree data in a table (`ui-tree-table`).
- Advanced AND/OR condition filters built by the **user** (this is query data sent to the server,
  not logic in the schema). Done: **Filter** in the toolbar (shown when some column is filterable)
  opens the condition builder under it:
  - "Rows match [all / any] of these", then conditions: field (any `x-ui-filterable` column, of any
    kind; `text` or `true` also keeps its box in the header row), condition, value. The conditions
    follow the field's kind: text (contains, is, is not, is one of, is empty, is not empty), number,
    date and date-time (is, is not, greater than, at least, less than, at most, empty), a list of
    choices (is, is not, is one of, empty; shown by their `x-ui-options.labels`), Yes/No. The value
    input is a native one of that kind (a date-time is typed as local time and sent as an instant);
    "is one of" takes values separated by commas.
  - "Add group" adds a group one level inside, matching the other way by default ("all of these"
    with "(any of these)" inside). The contract allows 3 levels and 50 conditions; the builder
    stops adding at 50 and says so.
  - It edits a draft: **Apply** (or Enter in a value) applies it, back to page 1; "Clear conditions"
    drops them. Unfinished conditions (no value yet) are left out. The button counts the applied
    conditions ("Filter (3)"), and "Clear filters" clears them with the rest.
  - Sent as `$and` / `$or` beside the header texts (`queryFilter`, data/query-store.ts, which
    every reader of a shared query uses, charts included); kept in the address as JSON
    (`where=…`), read back only on filterable fields, known operators, within the limits.
  - Each row's controls are named by their place ("Field 2", "Condition 2", "Remove condition 2");
    an inner group is a fieldset named "Group 2". Narrow, a row's controls wrap.
- Save "views" (filters + columns + sort) as named, shareable views. Done, with
  `x-ui-table.views`: `true` keeps them on this device (the table's state store, localStorage by
  default), a resource name keeps them on the backend, shareable (backend-contract.md 2.3).
  - **Views** in the toolbar opens a menu: the saved views (the one whose query matches now is
    ticked), "Save view as…", and "Delete view "…"" for the one in use, which asks first.
  - A view holds the search, column texts, built conditions, sort, page size and the columns
    (shown, order, widths, pins). Saving asks for a name in a small form under the toolbar (Enter
    saves, Escape leaves); the same name replaces that view.
  - Picking one gives the table all of it back, page 1; a view read back is checked like an
    address (only sortable / filterable fields, known operators, within the limits), so an old view
    after a schema change loses what no longer applies instead of failing.
  - What happened is said in the table's status note ("View "Paid" saved.").

## 3. Form behavior

**New records start from `default`.** A `ui-form` given no value, and the record `ui-page` opens with
New, start from every `default` in the schema (nested objects too, when they hold one). That is the
form's starting point, so it is not dirty and Save stays off until something changes. A record being
edited is never filled in with defaults behind the user's back; a default taken from another field is
`x-ui-default` (3.2).

**Fixed lists, one-row toolbars.** Records that may be edited but not added or removed (kinds seeded by the system):
`"x-ui-page": { "create": false, "delete": false }` leaves out New and the record's Delete, and
`ui-page` ignores a "delete" row action. Either may be set alone. The server still refuses the
calls (405); this only keeps the screen from offering them.
`"create"` may instead list New buttons, each starting from its own values over the schema's
defaults: `[{ "label": "app.newService", "icon": "+", "preset": { "kind": "service" } }, …]` (the
first is the primary one unless an entry's `"variant": "primary" | "secondary"` says otherwise; with
`"list"`, `ui-page-new` carries `{ preset }`).
`"toolbar": "inline"` puts New at the start of the table's toolbar and the search at its end, so
the list is one row of controls; `"title": false` keeps the title for screen readers only, when the
app's own header already shows it.

### 3.1 Dependent (cascading) dropdowns
Examples: Province → District → Ward; Category → Product → Variant; Warehouse → Location.

```json
{
  "province": { "widget": "select", "x-ui-options": { "resource": "provinces" } },
  "district": {
    "widget": "select",
    "x-ui-options": { "resource": "districts", "filter": { "provinceId": { "$field": "/province" } } }
  },
  "ward": {
    "widget": "select",
    "x-ui-options": { "resource": "wards", "filter": { "districtId": { "$field": "/district" } } }
  }
}
```

- `{ "$field": "/province" }` is a **reference** to another field's value, not an expression. The framework
  infers the dependency from this reference; no extra declaration is needed.
- **Parent field has no value:** the child field is disabled, with the hint "Select a province first".
- **Parent field changes value:**
  - By default the child field's value is cleared, then the clearing cascades down to grandchild fields.
  - `"onParentChange": "keep-if-valid"`: keep the child value if it is still in the new list.
  - The in-flight options request is cancelled at the same time.
- **Loading options:**
  - Loaded only when the dropdown opens (lazy).
  - Cached per parent value.
  - Search and incremental loading on scroll for large lists.
- **Opening the edit form of an existing record:** the label of the selected value shows immediately without loading the whole list. The record
  returns `{ "id": 5, "label": "Downtown" }`, or the framework requests the label by `id` (contract section 2).
- **Multiple parents:** `filter` references several fields, e.g. free time slots depend on both the employee and the date.
- **Parent field is not a dropdown:** the parent can be a date field, a switch, a number. For example, changing the date reloads the
  list of free time slots.
- **Static options filtered by another field:** the field's `enum`, narrowed to the values listed under
  the parent's value: `"x-ui-options": { "filterBy": { "$field": "/kind", "options": { "drink": ["latte",
  "tea"], "food": ["cake"] } } }`. It behaves like a resource's parent: disabled while the parent is
  empty, the value cleared when the parent changes (or kept if still listed, `keep-if-valid`).
- **The server still checks:** the ward must belong to the district, the district must belong to the province. Violations return 422 with `code: "x-ui-relation"`.
- The same mechanism works for `ui-cascader`, `ui-tree-select`, `ui-autocomplete`, and `enum` filter columns
  in `ui-table` (filtering one column narrows the options of another).

**Two lists (`ui-transfer`, wave W2).** An array field with `widget: "transfer"`: the options left, the
chosen ones right, in the order they were chosen. Options are `items.enum` (labels from
`x-ui-options.labels`) or a resource (`x-ui-options: { resource, filter, labelField }`), read 100 at a
time as the left list scrolls and searched on the server (`q`); a `{ "$field": … }` in `filter` reloads it
as above. Chosen ids not read yet get their labels by id. Each side has a search box (the chosen side is
searched in the page) and a virtual multi-select listbox with one tab stop: Space ticks, Shift+arrows
or Shift+click tick a run, Ctrl/Cmd+A ticks all shown, Enter or a double click moves one row; the buttons
between move the ticked rows. Side by side from 36rem of container width, one above the other below it.

### 3.2 Other dependencies between fields
| Need | Declaration | Notes |
|---|---|---|
| Show/hide | `"x-ui-visibleWhen": { "$field": "/type", "eq": "company" }` | Hidden fields are not sent to the server and not validated |
| Read-only | `"x-ui-readonlyWhen": {...}` | |
| Conditionally required | `"x-ui-requiredWhen": {...}` | The server re-checks the same rule |
| Default value from another field | `"x-ui-default": { "$field": "/billingAddress" }` | Follows the other field while it is empty or holds that field's last value, and until it is edited by hand |
| Computed value | `"x-ui-compute": { "fn": "lineTotal", "deps": ["/lines/*/qty", "/lines/*/price"] }` | `registry.computes.lineTotal(qty, price)`, written again on every change; the field is read-only. `*` is the field's own row (in `/lines/3/total`, `/lines/*/qty` is `/lines/3/qty`); `deps: ["/lines"]` gives a whole array (an order's total) |
| Multi-field validation | `"x-ui-validate": { "fn": "dateOrder", "fields": ["/from", "/to"] }` | Errors are attached to the specified field |
| Server-side validation | `"x-ui-asyncValidate": { "fn": "uniqueCode", "debounce": 400 }` | While typing: the registry's rule (it may return a promise), or without `fn` the server (contract section 11); an `x-ui-unique` field is asked the server the same way. One request per pause (default 400 ms), the one before cancelled; none for an empty value or the record's own; the error shows at once, holds Save back and goes when the value changes |
| Show/hide a whole group or tab | `x-ui-visibleWhen` placed on the group/tab in the UI schema | |
| By role | `"x-ui-roles": { "hidden": ["staff"], "readonly": ["manager"] }` | Applies when every one of the person's roles is listed; roles come from `<ui-context>` (or `ui-form.roles`). Hidden: no field and not validated, its value sent back unchanged (backend-contract.md 8) |

Comparisons allowed in `*When`: `eq`, `ne`, `in`, `notIn`, `empty`, `notEmpty`, `gt`, `gte`, `lt`,
`lte`. Each `*When` has only **one** comparison, on **one** reference. To combine several conditions,
use `{ "fn": "fnName" }`.

This is the DSL ceiling settled in prior-art section 3.3 item 6: a reference and one comparison can be
declared; everything else calls a function by name.

### 3.3 Form structure
| Pattern | Purpose |
|---|---|
| Groups and tabs | Groups have a title and are collapsible; tabs show the error count in the tab title |
| Field array (repeater) | Add/remove/drag to reorder rows, `minItems/maxItems`, duplicate a row; each row can be a nested object |
| Child table in a form | Order line items: inline-editable `ui-table`, totals computed automatically |
| Nested objects | Address, contact info: reuse a child schema |
| Wizard (multi-step) | `ui-steps`; per-step validation; going back loses no data; conditional steps. Schema: `"x-ui-steps": [{ "title": "Company", "fields": ["company", "taxId"], "visibleWhen": { "$field": "/kind", "eq": "company" } }]`; properties no step names go into the first step, and the first step is always taken. A skipped step's fields are hidden: not required, not validated, not sent (client and server alike) |
| Whole row | `"x-ui-span": "full"` on a property: its field takes the whole row of the form's columns (long text, lists, `ui-week-hours`, `ui-reference-map` do by default) |
| Groups in a tab | `"x-ui-tabs": [{ "title": "Pay", "groups": [{ "cols": 4, "fields": ["payType", "basePay"] }, { "title": "Commission", "groups": [{ "title": "Services", "fields": ["services"], "width": 2 }, { "title": "Products", "fields": ["products"], "width": 1 }] }] }]`: a tab's blocks one under another (its own `fields` first). A group's fields take at most `cols` columns, fewer when a field would be under 12rem; a group with a `title` is framed with it as legend (written through `t()`), one without has no frame; the only field of a titled group shows no label of its own (the legend names it; the label is still read by screen readers), as does any field with `"x-ui-label": false`; its inner `groups` sit side by side, each as wide as its `width` (2 and 1: two thirds and one third), one above the other below 48rem of room, each counting its columns on its own width (a narrow panel: 1) |
| Side column | `"x-ui-layout": { "aside": ["photo", "foreColor", "color"] }`: these fields in a column of their own (14–18rem) beside the others when the form is 48rem wide or more, above them when narrower; the form's columns are counted on the rest |
| Text keys | A field's `title` and `description`, a group's, a tab's or a step's title, a column's title and the schema's title go through `t()`: an app's key (`addMessages`) is written in the page's language, any other text is shown as it is |
| Layout | Column count by the form's width: `"x-ui-layout": { "cols": { "xs": 1, "md": 2, "xl": 4 } }` (from each width up, in rem: xs 0, sm 30, md 40, lg 56, xl 72, xxl 90) or `"cols": 4` (the default steps 1 / 2 from 40rem / 3 from 72rem / 4 from 90rem, up to the number); long fields still span the row. A property with `"x-ui-form": false` gets no field (kept for the table: a column's labels, a server field) |

### 3.4 Form lifecycle
- Tracks dirty, touched, errors; the Save button is enabled only when dirty and valid.
- **Leaving with unsaved changes:** ask for confirmation, both for in-app route changes and for closing the browser tab.
- **Automatic draft saving:**
  - Into `UiStateStore` after every change (debounced).
  - When the form is reopened, ask whether to restore the draft.
  - Enabling `autosave` additionally saves straight to the server.
- **After saving:** proceed per configuration: stay, return to the list, or create a new record. A toast with an "Undo" button when the server supports it.
- **Server errors:**
  - 422: attached to individual fields.
  - 409: show a "your version / latest version" comparison with `ui-diff`.
- Shortcuts: Ctrl/Cmd + S to save, Esc to close a form dialog.

### 3.4b Reports (`ui-page` template "report")
A period, key figures and charts above the table, all following one shared query, from the schema
alone (`components/page/page-report.ts`, loaded only for this template):

```json
"x-ui-page": { "template": "report", "create": false },
"x-ui-report": {
  "range": { "field": "at", "presets": ["last7", "thisMonth"], "default": "last7", "timezones": ["UTC", "Asia/Ho_Chi_Minh"] },
  "stats": [{ "y": "amount:sum", "label": "app.sales.total", "format": "money", "currency": "USD" }],
  "charts": [{ "type": "bar", "x": "at:day", "y": "amount:sum", "series": "channel", "stacked": true, "label": "app.sales.byDay" }]
}
```
- **Period:** a `ui-date-range` with the `presets` (4.2), named `range.label` (default "Period").
  It is a filter of the shared query on `range.field`, half-open: the filter text `"[from,to)"`, sent
  as `gte` / `lt` (`rangeText`, `rangeOf`, data/query-store.ts). On a date field the ends are dates;
  on a date-time field the UTC instants of 00:00 in the chosen zone. It goes into the address, saved
  views and "Clear filters" like the other filters, and the picker follows them. `default` (a preset)
  starts it when the query has no period yet.
- **Time zone:** `timezones` adds a choice of zone beside the period ("Time zone"): the browser's
  when listed, else the first. A change moves the period's ends and the charts' date buckets (`tz`);
  the days picked stay the same. Without it the browser's zone.
- **Figures:** each `stats` entry is a `ui-stat` with the total over every matching row
  (`aggregate`, one request for all of them), read again when the query changes; `format`,
  `currency` as on `ui-stat`.
- **Charts:** each entry is a `ui-chart-<type>` (bar, line, area, pie, combo) on the shared query,
  its other keys its attributes (11.1); `label` is a text key.
- The table below follows the same query: its search, filters and quick filters reach the figures
  and the charts. Rows open as with "list".
- Laid out by their container: the figures in a row (11rem each at least), the charts side by side
  from 48rem, one under another below.

### 3.5 Screens with their own addresses (`ui-record`, `ui-resource-screen`)
A list screen and a record screen, each at its own address (a record can be linked, reloaded, opened
in a new tab). The addresses are declared once:

```json
"x-ui-page": { "template": "list", "routes": { "list": "#/staff", "detail": "#/staff/{id}", "new": "#/staff/new" } }
```
Left out, they are made from `x-ui-table.detailRoute` (`#/staff/{id}` → list `#/staff`, new
`#/staff/new`). A route starting with `#` is matched against the hash, any other against the path. The
new address may carry `?copy=<id>` (Duplicate) or `?preset=<name>` (`x-ui-page.create[].name`) or the
preset values as JSON. `matchRoute(schema, url)` → `{ view: "list" | "detail" | "new", id, copy, preset }`,
`detailUrl`, `newUrl` (`components/page/routes.js`) serve an app with its own router.

- `ui-page` with template "list" and routes: a row's link, Open/Edit, New (each New of a list) and
  Duplicate go to those addresses (`ui-page-new` is sent first and may be answered by the app,
  `preventDefault`).
- `<ui-record>` (`recordId`, `copy`, `preset`, `data`, `schema`): the way back to the list, the record's
  name ("New record"), Delete (asked; left out with `delete: false`), the form across the screen
  (columns from `x-ui-layout`); saves through the client, refusals on their fields, someone else's
  change as in a pane. A new record, once saved, takes its own address in place of the new one
  (history replaced); `"afterSave": "list"` goes back to the list instead. After Delete: the list.
- `x-ui-page.recordActions`: a saved record's own buttons in its head (ui-record and the ui-page
  pane), written like row actions (`name`, `label` as a text key, `icon`, `confirm`, `danger`). One
  pressed (after asking, with `confirm`) sends `ui-record-action` `{ name, id, record }`; the app does
  it and may show its result once with `uiReveal` ("Get new password").
  `leave()` asks (ui-confirm) when there are unsaved changes; the tab's closing is asked by the
  browser (`beforeunload`).
- `<ui-resource-screen>` (`data`, `schema`) is the router for one resource: the list address shows the
  `ui-page`, the others a `ui-record`. The list is kept while a record is shown, so coming back finds
  its page, sort, search and scroll, with the record just shown marked and focused. An address
  change while a record has unsaved changes (a link, Back, `uiNavigate`) is asked first; staying puts
  the record's address back. Hash routes follow `hashchange`, path routes `popstate`.
- `uiNavigate(from, url, { replace })` (`kernway-ui/dom`) is how components move: a cancelable
  `ui-navigate` { url, replace } bubbles first, so an app's own router may take it; otherwise the
  hash or the history changes and `hashchange` / `popstate` follows.

## 4. Date and time

### 4.1 Storage and time zones
| Type | Stored/sent to the API | Display |
|---|---|---|
| `date` | `"2026-12-02"` (no time, no time zone) | Per locale: `12/2/2026` (en-US), `02.12.2026` (de-DE) |
| `time` | `"14:30"` | `14:30` or `2:30 PM` per locale |
| `datetime` | ISO 8601 **UTC**: `"2026-12-02T07:30:00Z"` | In the display time zone (browser default, overridable via `ui-context.timezone`, or per field) |

- A field can declare `"x-ui-timezone": "Europe/Berlin"` to always display in a fixed time zone
  (e.g. a branch's opening hours), independent of the viewer's machine.
- **The control.** By default the browser's own (its calendar, the system's look). Where that does
  not fit (a touch screen with a brand colour, a rule against system pickers), `ui-date`,
  `ui-datetime`, `ui-date-range` and `ui-datetime-range` draw their own: per field with
  `"x-ui-options": { "picker": "drawn" }`, for a whole app or screen with
  `data-ui-picker="drawn"` on an ancestor (`<html>`; `"calendar"` is read the same); `"picker":
  "native"` keeps the browser's on one field. The day is typed in the person's order (`dd/mm/yyyy` for `vi` or `en-GB`, any marks
  between the numbers, two-digit years are 20xx) or chosen in the months of `ui-calendar` in a
  popover: a bottom sheet with full-size days on narrow screens, two months for a range
  when there is room. ↓ in the box opens it, Enter chooses, Escape closes, focus comes back to the
  box. A date-time adds a typed time (`14:30`, `930`). Text that is not a day stays as typed and the
  field says so. `"x-ui-options": { "footer": ["clear", "today"] }` (or `footer="clear today"` on the
  element) adds a row of buttons under the months (`.ui-calendar__footer`, each `data-act`): Clear
  empties the field (not shown on a required one), Today picks today (disabled outside `min`/`max`);
  each is a change like a pick (`ui-change`). None by default.

### 4.2 From/to ranges
```json
"period": {
  "widget": "datetime-range",
  "x-ui-range": { "min": "2020-01-01", "maxSpanDays": 92, "presets": ["today", "yesterday", "last7", "last30", "thisMonth", "lastMonth", "thisQuarter", "thisYear"] }
}
```
- **Value:** `{ "from": "...", "to": "..." }`. The constraint `from ≤ to` is built in; no declaration needed.
- **Range semantics:**
  - Sent to the API as **half-open** `[from, to)`. If the user picks "to Dec 5", send `to = Dec 6 00:00` in the display time zone, converted to UTC.
  - This way records at 23:59:59.5 are not lost.
  - The display still reads "to Dec 5".
  - `ui-date-range` (the default for an object with `x-ui-range`) stores dates: "Dec 1 to Dec 5" is
    `{ "from": "2026-12-01", "to": "2026-12-06" }`. `ui-datetime-range` (with `"format": "date-time"`)
    stores the UTC instants of 00:00 in the display zone (`x-ui-timezone`, else the browser's).
  - `ui-time-range` (with `"format": "time"`) stores times of one day with no zone:
    `{ "from": "09:00", "to": "17:30" }`. `"overnight": true` lets it run past midnight
    (`22:00` to `06:00`, shown with "next day"); `min` / `max` are times.
- **Calendar:** `ui-date-range` uses the platform's two date inputs, whose `min`/`max` follow the
  other end and `maxSpanDays`, so a wrong range cannot be picked, and the dates can be typed. A range
  chosen on two months side by side, highlighted as the pointer moves, is `ui-calendar` (4.3).
- **Presets:** computed in the display time zone; the app can add its own presets.
- **Constraints:**
  - `min`, `max`, `maxSpanDays`.
  - Dates blocked by the `x-ui-disabledDates` function (e.g. holidays): `"x-ui-disabledDates": "holidays"`
    names `registry.dates.holidays(day) → boolean`, which the server registers too. A blocked date, or a
    range whose first or last day is blocked, fails with code `x-ui-disabledDates` (`conformance/dates.json`).
    W1 checks it on input (the platform picker cannot grey single days out); the calendar of W2 also
    greys them out.
  - Constraints from another field: `"min": { "$field": "/startDate" }`.
- **Open-ended:** one end may be left empty ("from 01/12 onward") when `"openEnded": true`.
- **Time:** minute step (`minuteStep`), 12h/24h per locale, with or without seconds.
- **Weeks:** start on Monday or Sunday per locale; ISO week numbering.
- **Shared use:** the same component serves as the `date-range` column filter in `ui-table`.

### 4.3 A calendar on the page (`ui-calendar`, wave W2)
`widget: "calendar"` shows the months on the page, no popup. On a `date` field it chooses one day; on
an object field with `x-ui-range` it chooses a range, stored half-open as in 4.2: the first day
chosen starts it, the range follows the pointer or the keyboard day, the second day ends it (in
either order); Escape drops a half-chosen range. `x-ui-options`: `months` (1 or 2, side by side
when there is room), `weekNumbers` (ISO, taken from each row's Thursday), `min`, `max` (a range
reads `min`, `max`, `maxSpanDays` from `x-ui-range`: past the span from the first day, days are
disabled). `x-ui-disabledDates` greys its days out. Weeks start on the locale's first day; today is
`aria-current="date"`.

Each month is a WAI-ARIA grid named by its month, each day a gridcell named by its full date, with
one tab stop: arrows move a day (Left/Right swap in RTL) or a week, Home/End the week's ends,
PageUp/PageDown a month (Shift: a year), Enter or Space chooses; the months shown follow the keyboard
day, and the Previous/Next buttons move them (the month names are announced).

### 4.4 Periods (`ui-month`, `ui-quarter`, `ui-year`, `ui-week`, wave W2)
`widget: "month" | "quarter" | "year" | "week"` on a string field chooses one period, stored as its
ISO code: `"2026-12"`, `"2026-Q4"`, `"2026"`, `"2026-W49"` (an ISO week runs Monday to Sunday and
belongs to the year of its Thursday). A schema can say so with a `pattern` the server checks too:
`^\d{4}-(0[1-9]|1[0-2])$`, `^\d{4}-Q[1-4]$`, `^\d{4}$`, `^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$`.

On an object field with `x-ui-range` it chooses a range of periods, stored like a date range (4.2):
half-open dates, so the server filters a range of months the way it filters a range of days.
January to March 2026 is `{ "from": "2026-01-01", "to": "2026-04-01" }`.

The field is a combobox opening a popover (a bottom sheet on narrow screens) with one page
of periods: the months (4×3) or quarters of a year, 12 years, or the weeks of a month (each week on
the page of its Thursday's month, shown with its days). The page is a WAI-ARIA grid with one tab
stop: arrows move and turn the page at its edges, PageUp/PageDown turn it, Home/End go to the row's
ends, Enter or Space chooses (a range: two choices in either order, the periods between shown as the
pointer or the keyboard moves). `min` / `max` (`x-ui-options`, or a range's `x-ui-range`) are period
codes or dates; periods outside are disabled. The current period is `aria-current="date"`.

### 4.5 Durations and time zones (`ui-duration`, `ui-timezone`, wave W2)
**`ui-duration`** (`format: "duration"` on a string field, or `widget: "duration"`) enters a length of
time as one number per part: `x-ui-options.parts` (default `["hour", "minute"]`; also `"day"`,
`"second"`). How it is stored follows the schema:
- a `string` field holds ISO 8601 (`"PT2H30M"`, `"P1DT4H"`): days of 24 hours, hours, minutes,
  seconds, with no years, months or weeks (their length varies). `format: "duration"` checks it, on
  the server too (conformance/format.json);
- an `integer` field counts `x-ui-options.unit` (`"minute"` by default; `"second"`, `"hour"`, `"day"`),
  so `minimum` / `maximum` are in that unit.

Each part is a numeric text box (`role="spinbutton"`, named by its unit in the locale; ArrowUp/Down
step it). The value follows typing; the parts are carried over when focus leaves the group
(90 minutes shows as 1 h 30 min), the largest part taking the rest (28 h with hours and minutes
only). All parts empty is no value. `x-ui-options.min` / `max` (seconds) clamp any field.

**`ui-timezone`** (`widget: "timezone"` on a string field) chooses an IANA zone, stored by name
(`"Asia/Ho_Chi_Minh"`), the name `x-ui-timezone` (4.2) takes. It is a `ui-select` (3.1) over the
zones the browser knows, or the field's `enum`, or `x-ui-options.zones`. Each is shown with its offset
from UTC now (`(UTC+07:00) Asia/Ho Chi Minh`), in order of offset; the search matches the name or
the offset. With the full list the browser's own zone comes first. A stored name the browser lists
under another spelling (an alias) keeps its own spelling.

## 5. Importing data from files (`ui-import`, wave W2)
Symmetric with `ui-export`:
1. The user picks a CSV/TSV/XLSX/JSON file.
2. Map file columns to fields: guessed by name, editable by hand, mapping saved as a template.
3. Preview. Each row is validated with **the schema itself**; errors are shown down to individual cells and can be fixed directly in the preview table.
4. Choose how to handle duplicate rows: skip, overwrite, or report an error.
5. Sent to the server as a job (contract section 9). With progress; when done, a downloadable report of failed rows.

How `<ui-import>` does it (`schema` with its `resource`, `data` a `UiDataClient`; event `ui-import-done`):
- Files are read on the client, with no library: CSV / TSV (quotes, line breaks in quotes, a BOM,
  the delimiter found from the first line), JSON (an array of objects or of arrays), XLSX (the first
  sheet; dates in a date format become ISO dates). Text an export guarded against formulas (`'=…`)
  gets its text back, so an export imports back as it was.
- The fields a file can fill are the schema's top-level fields of a plain type, not read-only.
  Columns are matched by the field's name or title (exactly, then partly); the person's last mapping
  for the resource is a template kept in `stateStore`. Required fields must be matched to go on.
- Cells become the field's type: numbers with either decimal mark (decided per column, so `25.000`
  beside `1.500,00` is 25000), yes/no words and the locale's, enum labels back to their values.
  Each row is then checked with `validate(schema, row)`; an invalid cell shows its message under it
  and can be fixed in place ("Only rows with errors" by default when there are some). Rows still
  invalid are left out, and the Import button says how many.
- Duplicates (skip, overwrite, error) and the key that finds them (the schema's `x-ui-unique` field
  by default) are asked when the adapter has `startImport`; the rows go as records (contract 9),
  the job is followed with progress and Cancel, and the report speaks of the file's row numbers.
  Without `startImport` the rows are created one by one, their errors in the same report.
- Afterwards the resource's tables and selects read it again (`UiDataClient.invalidate`).

## 6. Trees (`ui-tree`, `ui-tree-select`, `ui-cascader`, `ui-tree-table`, wave W2)

Nodes come from a tree written in the schema (`x-ui-options.tree: [{ id, label, children, disabled }]`)
or from a **tree resource** read level by level (backend-contract.md 2): each record names its parent
(`parentField`, default `parentId`) and may say it has children (`childrenField`, default `hasChildren`).

- **Lazy:** the top level when the tree shows, a branch when it is opened, each level once. The path of
  a chosen node is read upwards (one request per level for every chosen node at once), and the
  levels on the way are opened side by side, so an edit form shows "Food › Dairy › Cheese" at once.
- **Large:** rows are a virtual list (only those in view are in the page, the keyboard row always),
  whether the list scrolls by itself or grows with the page. A level is read up to `limit` (500); a
  cut level says so and points to the search.
- **Search** (`searchable`): matches and their ancestors only, opened, the matched text marked. A
  remote tree asks the server (`q` over every level), then the ancestors it does not know.
- **One node** (`selection="single"`, `aria-selected`) or **ticks** (`selection="multi"`,
  `aria-checked` with `mixed`). Ticks in `branch` mode (the default) keep the highest ticked nodes:
  a ticked branch stands for all of it, loaded or not, so it goes to the server as one id; ticking
  every child of a branch ticks the branch; unticking one node under a ticked branch keeps its
  siblings ticked. `check: "independent"` ticks each node on its own.
- **Keyboard** (WAI-ARIA tree): one tab stop with `aria-activedescendant`; Up/Down, Right opens or
  goes in, Left closes or goes up, Home/End, `*` opens the siblings, letters jump, Enter/Space
  choose (Space ticks). Disabled nodes cannot be chosen.
- **`ui-tree-select`** is the field: a combobox like `ui-select` (`aria-haspopup="tree"`), the
  tree with its search in a popover placed again as levels arrive (a bottom sheet on narrow
  screens). It is the default widget for `x-ui-options` with `tree` or `parentField`; an array
  schema ticks. A `{ "$field": … }` in its `filter` makes it depend on another field as in 3.1.
- **`ui-cascader`** chooses down a hierarchy in one field: a popover of columns, one per level (a
  bottom sheet with one level at a time and Back on narrow screens). Its levels are a tree
  as above, or one resource per level: `x-ui-options.levels: [{ resource, title },
  { resource, parentField, title }, …]` (provinces › districts › wards, the default widget when
  `levels` is given); each level is read when the one above is chosen, and the value's path is read
  upwards, a request per level. The value is the id chosen at the last level; `anyLevel: true` lets
  any level be chosen (Enter or a click on a branch chooses it and opens its level). Each column is
  a listbox named by its level: Up/Down/Home/End and letters move, Right or Enter opens, Left goes
  back, Escape closes.
- **`ui-tree-table`** is a tree whose nodes have columns, a WAI-ARIA treegrid (rows with
  `aria-level`, `aria-expanded`, `aria-rowindex`). Its `schema` gives `resource`, the properties and
  optionally `x-ui-table.columns`; `x-ui-tree` takes the tree options above (`parentField`,
  `childrenField`, `filter`, `limit`, or `tree` written out with each node's `row`). Each level is read
  when first opened, with the columns' fields (`fields=`); only the rows in view are drawn. The first
  column holds the tree (indent, open/close, tick box). `selection="single"` chooses a row,
  `selection="multi"` ticks whole branches as above; Enter or a double click sends `ui-activate` with
  the row. One tab stop: Up/Down/PageUp/PageDown/Home/End, Right/Left open, close and move between
  levels, `*`, Space, letters. It is not shown as cards on a narrow container: it scrolls sideways
  with the tree column kept in view. (`ui-table` itself stays flat: its size budget is spent.)

## 7. Cross-cutting behavior
| Group | Requirement |
|---|---|
| Responsive and touch | From 320 px to 4K, mouse and touch; components size to their container; how each component changes form: `architecture.md` section 8 |
| Theme | Light, dark, high contrast; switch theme at runtime; entirely via `--ui-*` variables |
| Density | Compact/normal/comfortable for the whole app |
| Language | English built in, other languages added by the app (`addMessages`, or `await loadLocale("de", "/i18n/de.json")` for a dictionary file): the framework defines the keys (`ui.*`, listed by `frameworkMessages()`) and where each text goes, the app gives every language's texts for them and for its own keys. Every schema text (titles, descriptions, option labels, tabs, steps, columns, quick filters' `all`, actions' and New buttons' labels, `referenceLabel`) goes through `t()`, so a schema holds the app's keys. A change of language (`lang` anywhere, `addMessages`) writes every text again in place: a form draws its fields again on the same form state (typed values, changes, errors, the open tab, the wizard's step and focus kept), a table its titles and cells, a page its title and buttons. `<ui-locale-switch locales="en,de">` (a shell's actions: codes, each named in its own language, touch-sized) sets `lang` on `<html>` and keeps the choice (`storage-key`). `kernway-ui i18n-check --dict de.json [--all] schemas/` lists the framework keys and the schemas' keys a dictionary lacks (exit 1; `--dict de=app.json --dict de=ui.json` reads one language's files as one dictionary; one named `en` needs only the schemas' keys; a folder gives its `*.schema.json` files and the `*.json` ones that read as schemas, `--pattern '*.json'` chooses; no schema found is a failure; a framework key used in a schema counts as a framework key); `--all` counts every schema text, not only key-like ones; plurals; number/money/date formatting per locale; numbers and money may follow their own locale (`data-ui-number-locale="en-US"` on an ancestor, e.g. `<html lang="vi">` in a shop abroad: "$12.50" typed and shown in en-US, dates and texts still Vietnamese), dates too (`data-ui-date-locale`: date fields and table cells); a money field with `x-ui-options.currency` (ISO 4217) shows its symbol where the locale puts it ("$12.50", "12,50 €"), in the field and in table cells; right-to-left (RTL) support |
| Drag and drop | One shared mechanism for: reordering rows/columns, kanban, calendar, upload, dashboard; with a keyboard alternative |
| Clipboard | Copy/paste cells and cell ranges in tables; paste images into `ui-image`/`ui-rich-text` |
| Real time (optional) | Tables/forms subscribe to changes (contract section 12): show "3 new records", notify when the record being edited was changed by someone else (section 7.1) |
| Offline | Report connection loss; forms keep their data; save operations retry automatically when back online (section 7.2) |
| Shortcuts | App-wide shortcut sheet, opened with `?` |
| Accessibility | WCAG 2.2 AA for **every** component |

### 7.1 Real time (done, wave W3)
```js
const live = uiEvents(client, { url: "/api/ui-events", resources: ["orders", "customers"] });
```
- `uiEvents` reads the contract's Server-Sent Events (backend-contract.md 12) into
  `client.receive(change)`; `client.onChange(listener)` lets components hear them. Events carry no
  data: what they touch is read again through the usual calls.
- An update or a delete drops the resource's cached reads, so tables, selects and labels re-read in
  place. A creation only tells the listeners: a table shows "3 new records" with Show (no rows move
  under the person); any re-read clears it.
- The echo of the client's own writes is ignored (same id, version not newer; its own deletes).
- After a dropped connection (the browser reconnects by itself) every resource listened to is read
  again, since changes may have been missed. `live.status` is connecting / open / lost.
- `ui-page`: when someone else changes the open record, an untouched form takes the new version
  ("Showing the latest version"); unsaved changes are kept and compared with theirs (`ui-diff`),
  with Keep mine (the next save replaces theirs) and Use theirs. A save refused with 409 does the
  same. A record deleted elsewhere is said so.

### 7.2 Offline and retry (done, wave W3)
```js
const client = new UiDataClient(resilient(new UiRestAdapter({ base: "/api" })));
```
- `resilient(adapter)` tries reads again on network failures (no answer, 408, 502, 503, 504), twice,
  500 ms then 1 s; offline, they wait for the connection. A cancelled read stops at once.
- Writes made offline are held and sent when the connection is back; a form shows "Saving…" and
  keeps its draft meanwhile. A write that was sent is never sent again by itself (a second create
  would make a second record); upload chunks are, since sending one again replaces it.
- `uiConnection()` is the page's state (`online`, `waiting`); `<ui-offline>` says it in a bar: lost,
  with the changes waiting; back, while they are sent; then it hides.

## 8. Files and pictures

### 8.1 Files (`ui-file`, wave W2)
`widget: "file"` on an object field holds one file; on an array field (items objects) several. A file
is held as the server returns it (backend-contract.md 13): `{ "id", "name", "url", "size", "type" }`;
the server keeps `id` and fills in the rest when it reads the record.

- **Choosing:** the button (a native file dialog), a drop on the field, or a paste. `x-ui-options`:
  `accept` (as the HTML attribute: `"image/*,.pdf"`), `maxSize` (bytes), `maxFiles` (or the array's
  `maxItems`). A file outside them is listed with the reason and never sent; the server checks the
  same limits from the same schema and the type by content (`422 x-ui-fileType`). One-file fields
  replace their file.
- **Sending** (`uploadFile` in `components/file/upload.ts`, DOM-free): the server picks the chunk size; three chunks go at once;
  progress is the bytes the server holds. A failed chunk waits (0.5 s, doubling to 15 s), waits for
  the page to be `online`, asks `GET /ui-uploads/{id}` what arrived and sends only the rest; a 4xx
  answer fails at once. A failed file has Retry; Cancel stops one on its way. The `uploadId` is kept
  in `localStorage` (keyed by name, size and date), so after a reload choosing the same file resumes.
- **The form waits:** while a file is on its way the field holds the form (`form.hold(path)`, error
  `x-ui-pending`): Save stays disabled and the field says why.
- **Access:** the button is the field's control (named by the label, described by the limits); rows
  are a list, each action named with its file ("Remove price-list.csv"); a done file links to its
  `url`; progress is a `<progress>` named "Uploading …"; done and failed are announced politely.
- **Without a server:** `withUploads(adapter, memoryUploads({ chunkSize, latency }))`
  (`components/file/memory-uploads.ts`) adds uploads kept in memory to any adapter, for tests,
  demos and prototypes.

### 8.2a One picture (`ui-photo`, wave W3)
`widget: "photo"`: a person's or a thing's single picture, for a record's side column. A round
preview shows the picture, else the initials of `x-ui-options.nameField`, else a person's outline;
"Choose picture" (or a paste or a drop) takes a file, its centre square drawn at `size` × `size`
(default 256), and "Remove" clears it. `store: "upload"` (the default when the adapter has uploads)
sends it as in 8.1 and keeps its address, the form waiting meanwhile; `store: "data-url"` keeps the
picture itself as a `data:image/…` address (small pictures only). `quality` for JPEG (0.9).

### 8.2 Images (`ui-image`, wave W2)
`widget: "image"` is `ui-file` (8.1) for pictures: `accept` defaults to `image/*`, each row shows a
thumbnail, and a picture is changed in the browser before it is sent, so the server stores what is
shown and the upload is small. `x-ui-options`:

| Option | Default | What it does |
|---|---|---|
| `maxWidth`, `maxHeight` | 2048 | the picture is drawn at most this size (never enlarged) |
| `quality` | 0.85 | for JPEG and WebP |
| `format` | — | `image/jpeg`, `image/png` or `image/webp`; else PNG and WebP stay (transparency), the rest become JPEG |
| `aspect` | free | `"1:1"`, `"16:9"`…: the crop keeps this shape |
| `edit` | `true` | `false` sends at once, with no editor |

The orientation a camera wrote (EXIF) is applied first. The **editor** is a modal dialog (the top
layer; Escape closes it and drops the file): the picture with a crop frame, outside it dimmed. The
frame is dragged by pointer, or resized by its corner (a touch-sized handle); it is one tab stop
where the arrow keys move it and Shift with the arrows resizes it (2 % a press), its size in pixels
given as its value text. "Turn left" / "Turn right" turn by quarters (the crop starts again, centred).
"Use the image" sends it; the file name takes the new type's extension. Pasting a screenshot into the
field adds it like a chosen file.

### 8.3 Looking at pictures (`ui-image-view`, `ui-gallery`, wave W2)
**`<ui-image-view src alt>`** shows one picture fitted in its box (`--ui-image-view-ratio`, 4/3 by
default) for a close look. Zoom: the − / 100 % / + buttons (× √2 a press; the middle one resets), a
double click (×2 at that point, again to go back), a pinch, Ctrl/⌘ + the wheel (the wheel alone
still scrolls the page), or + − 0 once the box is focused. A zoomed picture is dragged, or moved by
the arrow keys; it never shows past its edges. Up to ×8. The box is `role="img"` named by `alt`,
its zoom as a description; "Full screen" opens the viewer. `zoom.ts` holds the arithmetic without
the DOM.

**The viewer** (`openViewer(host, items, index)`) is a modal dialog over the page: the picture in a
ui-image-view, its caption, "2 of 5", Previous / Next; the arrow keys (unzoomed) and
PageUp / PageDown go through the pictures, Escape or × closes it and focus goes back.

**`<ui-gallery label>`** shows pictures one at a time: `images` (`{ src, thumb?, alt?, caption? }`)
or the `<img>` it starts with (`data-src` for the large picture). It follows the WAI-ARIA carousel
pattern: a region ("carousel") of slides ("slide", "2 of 5"), only the one shown reachable; Previous
/ Next over its sides; thumbnails below (`aria-current` on the one shown), the arrow keys, Home and
End anywhere in it. The slides scroll and snap, so a swipe works on touch, with no motion when the
person asks for less. A slide opens the viewer there; closing it comes back to the picture last
seen. `ratio` sets the slides' shape; `ui-change` gives `{ index }`; `thumb` is shown in the slides
and the thumbnails, `src` in the viewer.

### 8.4 Codes to scan (`ui-qrcode`, `ui-barcode`, wave W3)
```html
<ui-qrcode value="https://example.com/orders/42" level="M" label="Order 42"></ui-qrcode>
<ui-barcode value="ORD-0042"></ui-barcode>
<ui-barcode value="400638133393" format="ean13"></ui-barcode>
```
- Drawn as SVG by the framework's own encoders (no library): QR codes in byte mode (UTF-8), the
  smallest version (1–40) that holds the text, error correction `level` L, M (default), Q or H, the
  mask that scores best; Code 128 (printable ASCII, runs of digits packed in code set C) and EAN-13
  (12 digits get their check digit, 13 are checked).
- Dark on light paper in every theme (`--ui-code-ink`, `--ui-code-paper`), quiet zones included:
  scanners read them that way. Size: `--ui-qrcode-size`, `--ui-barcode-width`, `--ui-barcode-height`.
- Each is an image named by `label` (default "QR code: …", "Barcode: …"); the barcode shows its
  text under the bars unless `hide-text`. A value that does not fit says why instead of drawing.
- `svg` gives the drawing as text, to download or print.
- The browser tests read every drawing back with the browser's own detector when it has one.

### 8.5 Signatures (`ui-signature`, wave W3)
```json
{ "signature": { "type": "string", "title": "Signature", "widget": "signature" } }
```
- A form field whose value is the signature as an SVG image: `data:image/svg+xml,…` (a string the
  server stores as it is and an `<img>` shows). No value until something is drawn or typed, so
  `required` works as for any field.
- Drawn with a finger, pen or mouse on a light pad (dark ink on paper in every theme), strokes
  smoothed; "Clear" starts again. "Type instead" gives a text box: the typed name becomes the
  signature in a handwriting font, so the field works from the keyboard alone (WCAG 2.5.7, 2.1.1).
- A saved signature shows as it was; drawing again replaces it. Read-only and disabled stop
  drawing and typing.
- The field is a group named by its label; the pad says "Signed" or how to sign. `svg` gives the
  drawing as text, `png(scale)` a PNG blob.

### 8.6 Camera (`ui-camera`, wave W3)
```html
<ui-camera mode="photo" facing="user" quality="0.9"></ui-camera>             <!-- ui-capture { blob, type } -->
<ui-camera mode="scan" formats="qr_code,ean_13,code_128"></ui-camera>        <!-- ui-scan { value, format } -->
```
- Nothing is asked of the browser until "Start camera" is pressed, so the permission prompt follows
  a person's own action. The camera stops with "Stop camera", when the element leaves the page and
  when the tab is hidden. "Switch camera" flips between front and back (`facing`).
- Photo: "Take photo" keeps the frame as a JPEG, shows it (with a text alternative) and "Retake".
  The app sends the blob where it wants, for example through the upload adapter of section 8.1.
- Scan: the browser's own BarcodeDetector reads the picture a few times a second; a code is said in
  the status line and sent once (the same code again after 2 s). Where there is no detector or no
  camera, "Type the code" sends a typed code the same way (`format: "manual"`).
- Refused access, no camera, an insecure page and other failures are said in words.
- `stream`: a MediaStream to show instead of asking for the camera (an app's own, a test's); the
  element never stops a stream it was given.

## 9. Shaped and picked inputs (wave W2)

### 9.1 Masks (`ui-mask`)
`widget: "mask"` with `x-ui-options.mask`: `9` a digit, `a` a letter, `A` a letter made upper case,
`*` a letter or digit, `\` before a character makes it a literal, anything else is a literal
(`"99/99/9999"`, `"AA-9999-*"`, `"(999) 999-9999"`). The placeholder shows the shape (`__/__/____`);
digit-only masks bring up the numeric keyboard. The literals appear as one types; pasted text keeps
the characters that fit, in order ("31.12.2026" → `31/12/2026`); Backspace right after a literal
deletes the character before it. Stored as the raw characters (`"31122026"`), or with the literals
when `store: "masked"`. The mask does not make a value complete: give a `pattern` or `minLength`,
which the server checks with the same schema.

### 9.2 Phone numbers (`ui-phone`)
`widget: "phone"` on a string field: a country (a native select: the platform's own picker on
phones; flag, name in the page's language, calling code) and the number typed the national way.
Stored as E.164 (`"+84901234567"`: the code and the national number without its trunk 0, kept in
Italy, the Vatican and San Marino); an empty number is no value. Check it with
`"pattern": "^\\+[1-9]\\d{6,14}$"`. The country starts as `x-ui-options.country`, else the region of
the page's locale; typing or pasting an international number (`+44…`, `0044…`) picks its country
(countries sharing a code prefer the one chosen, else the main one: +1 the United States, +7 Russia,
+44 the United Kingdom). The number is grouped to read when focus leaves it (`(555) 123-4567` in +1,
else groups of three). `countries` limits the list. The input is `type="tel"` with
`autocomplete="tel-national"`.

### 9.3 One-time codes (`ui-otp`)
`widget: "otp"`: a row of boxes over **one** real input, so the platform's code suggestion
(`autocomplete="one-time-code"`), pasting the whole code ("123 456" keeps the digits) and screen
readers work as with any field. Length: `x-ui-options.length`, else `maxLength` (default 6). Digits
only unless `chars: "alphanumeric"` (made upper case); `secret: true` shows dots (a password input).
When the code is full the element fires `ui-complete` `{ code }`, so a page may submit at once.

### 9.4 Sliders (`ui-slider`)
`widget: "slider"`: a number on a scale, built on native range inputs (keyboard, touch and screen
readers as the platform gives them). The scale is `minimum`…`maximum` (default 0…100) by
`multipleOf` (else `x-ui-options.step`, else 1); values snap to the grid (0.1 + 0.2 is 0.3). An
object field `{ from, to }` gets two thumbs, named "from" and "to", that cannot cross. The value shows
beside the label in `format` (`Intl.NumberFormat` options, also the thumbs' `aria-valuetext`);
`ticks: true` marks every step (up to 20) or a list of values, `labels: true` writes them (only the
ends in a narrow container). No value shows "—" until the thumb is moved.

### 9.5 Ratings (`ui-rating`)
`widget: "rating"` on a number: `maximum` stars (default 5), whole or, with `half: true`, halves.
The stars are one WAI-ARIA slider (one tab stop, read "3.5 of 5 stars"): the arrows step it, Home /
End go to none / all, a digit sets it; a mouse shows what a click would give, the start half of a
star is a half. Clicking the value it has clears it (0 is no value) unless the field is required.

### 9.6 Colours (`ui-color`)
`widget: "color"`: stored as `#rrggbb` (lower case; check with `"pattern": "^#[0-9a-f]{6}$"`).
The native colour input (the platform's picker), a code box that takes `#rgb`, `#rrggbb`, `rgb()`,
`hsl()` and CSS names, and a palette of swatches (`palette`: codes or `{ value, label }`; a default
set otherwise), the chosen one pressed and ticked in the ink that reads on it. Where the browser has
the EyeDropper API a button picks a colour from the screen. In a narrow column the code box keeps
room for `#rrggbb` and the eyedropper goes to the next line.
With `"x-ui-options": { "picker": "drawn" }` (or `data-ui-picker="drawn"` on an ancestor, as for
dates, 4.1) the swatch opens a drawn picker instead of the system's dialog: an area of saturation
(across) and brightness (up) and a hue bar, both sliders for the keyboard (arrows, Shift for ten
steps, Home / End) and for a pointer; each change is the value at once; Escape or Enter closes.

### 9.7 Mentions (`ui-mention`, wave W3)
```json
{ "comment": { "type": "string", "widget": "mention", "x-ui-options": { "mentions": [
    { "trigger": "@", "resource": "users", "labelField": "name" },
    { "trigger": "#", "items": [{ "id": "42", "label": "ORD-0042" }] } ] } } }
```
- Several lines of text; typing a trigger (`@` by default) at the start or after a space lists
  suggestions: `items` matched in the browser (case and accents ignored), or a `resource` asked
  through the data client like `ui-select`'s options (a list with `q`, `fields=id,<label>` and
  `limit=8`, backend-contract.md 2), the request before cancelled. An email address does not open the list.
- The value keeps each mention as `@[Label](id)`; the box shows `@Label`. `mentionsOf(value)` (from
  `mention-model.ts`) lists them, for the server to notify people or link records. A mention
  edited away becomes plain text.
- The text box keeps the focus (`aria-autocomplete="list"`, `aria-activedescendant`); the first
  suggestion is marked, arrows move, Enter or Tab takes it, Escape closes the list; the count and
  the mention added are announced. The list is the shared suggestions popover (as `ui-autocomplete`).

## 10. Layout and history (wave W2)

### 10.1 Split panes (`ui-split`)
`<ui-split label="Folders" at="30" min="15" max="70" [vertical] [storage="key"]>` with two children:
the panes, side by side (or one above the other with `vertical`, which needs a height), and a bar
between them. The bar is a WAI-ARIA window splitter: `role="separator"`, focusable, `aria-valuenow`
the first pane's share in %, `aria-controls` that pane. Drag it (mouse, pen, touch: the grip is
touch-sized though the bar looks thin), or focus it: the arrows move it by 1 % (Shift: 10), Home /
End go to `min` / `max`, Enter folds the first pane away and back, a double click restores `at`.
Right to left, the horizontal arrows follow the reading direction. `ui-change { at }` fires when a
move ends; with `storage` the share is kept in localStorage. In a container narrower than 36rem,
side-by-side panes stack and the bar goes (one column reads better on a phone than two slivers).

### 10.2 Timelines (`ui-timeline`)
`<ui-timeline label="Order history" time-zone="Europe/Berlin" order="asc" level="3">` with `items`:
`{ at, title, text?, by?, tone? }`, `at` an ISO date-time with an offset or a bare date. Events are
grouped by the day they happened on in `time-zone` (default the browser's), under a heading per day
("Today", "Yesterday", else the full date in the page's language) at `level`; each event has its time
in a `<time datetime>` (the full date and time as its title), a title, a note and who did it, and a
dot coloured by `tone` (info, success, warning, danger). It is a list of lists, so screen readers
count days and events. Newest first unless `order="asc"`; an empty list says so. The time sits
beside the event, or above it in a narrow container.

### 10.3 Playground (`ui-playground`)
Type a schema, see the screen. A JSON editor (a textarea: Tab and Shift+Tab indent the lines,
Escape leaves it, so the keyboard is never trapped) and, beside it in a `ui-split` (stacked when
narrow), the `ui-form` the schema makes and the value it holds. The text is read again 300 ms after
typing stops. A JSON syntax error is reported with its line and column and a button that selects the
place; the form keeps the last schema that parsed. A schema that parses goes through `checkSchema`,
the same meta-validator the lint and the server use (with the app's `registry`, so unknown rule names
show too): each problem is listed with its JSON Pointer, message and code, and a button that selects
the key it names in the text (or its nearest parent). The report is a live region; the editor is
`aria-invalid` while there are problems. Values typed into the form stay across edits of the
schema. Properties: `schema` (an object or JSON text), `registry`, `samples` (`{ name, schema }[]`,
a "Start from a sample" select), `problems` (read only); `ui-change { schema, problems }` after each
read.

### 10.4 Command palette (`ui-command-palette`, wave W3)
```js
palette.commands = [{ label: "New order", keywords: ["sale"], shortcut: "Alt+N", run: () => newOrder() }];
palette.nav = navItems;            // the shell's menu: its links are the screens, their groups the path
palette.roles = ["clerk"];         // screens for other roles left out, as in ui-nav-menu
palette.sources = [{ resource: "customers", labelField: "name", group: "Customers",
                     href: (o) => `/customers/${o.id}` }];
```
- Ctrl+K (⌘K) opens it anywhere on the page (`hotkey` sets the letter, `none` turns it off); a
  button with `commandfor` and `command="--open"` opens it on a phone. A modal dialog, the whole
  screen on a narrow one.
- Every word typed must be found in the label, the path or the keywords, accents ignored. Results
  come in groups (Commands, Screens, each record source), the group of the best result first; within
  a group: starts with the text, then a word does, then contains it, then only the keywords match.
- Records come through the data client like a select's options (backend-contract.md 2), from two
  letters on, after a pause, the earlier request cancelled; at most 5 per source.
- The search is a WAI-ARIA combobox: the focus stays in it, the first result is marked, arrows move,
  Enter picks, Escape closes and gives the focus back; the number of results is said.
- Picking fires `ui-command` { item } (cancelable, for the app's router); unless cancelled the
  command runs, or the page goes to its `href`.

### 10.5 Developer tools (`ui-devtools`, wave W3)
```js
const client = new UiDataClient(recorded(new UiRestAdapter({ base: "/api" })));   // development only
```
```html
<ui-devtools></ui-devtools>   <!-- Ctrl+Shift+D, or the open attribute -->
```
- A panel docked at the bottom of the window, in the top layer, with four tabs (WAI-ARIA tabs,
  arrows move between them):
  - Requests: every call of an adapter wrapped with `recorded()`: method, target, outcome
    (pending / ok / error / cancelled), time, rows read; the last 200 kept; Clear.
  - Cache: the data client's cached list reads (`client.inspect()`), loading or not, rows, total;
    the number of labels cached.
  - Forms: each `ui-form` on the page: value, dirty, valid, errors, and the final schema.
  - Queries: the shared query stores (`queryStores()`): resource, state, selection.
- The client is `data`, or the one the page provides. Plain text and tables, to read and copy.

## 11. Charts (wave W3)

Hand-written SVG, no library (roadmap decision 7). Each chart is its own file, loaded when its tag
first appears.

**Size of the drawing.** Charts draw totals the server computed, so the points stay few: a time axis
fills at most 1000 buckets, and a scatter reads at most `limit` records. Paths for that many points
take well under a millisecond, so they are computed on the main thread; the Worker rule of
architecture.md 3.3 is for charts drawn from raw rows by the hundred thousand, which these are not.

### 11.1 Bar, line and area (`ui-chart-bar`, `ui-chart-line`, `ui-chart-area`)
```html
<ui-query id="orders" resource="orders"></ui-query>
<ui-chart-bar query="orders" x="createdAt:month" y="total:sum" series="status" stacked label="Sales"></ui-chart-bar>
<ui-chart-line query="orders" x="createdAt:week" y="id:count"></ui-chart-line>
```
- **Data.** `x` is the category field, with a bucket for dates (`day`, `week`, `month`, `quarter`,
  `year`); `y` the measures (`field:op`, op `sum` by default; several separated by commas, each a
  series); `series` a second field whose values become the series (then one measure); `names` names the measures' series
  ("Sales,Orders"). The chart sends
  **one** grouped request (`group=`, `aggregate=`, `limit=0`: backend-contract.md 2) and sends it
  again when the shared query's search or filters change. `resource` reads without a shared query;
  `tz` sets the zone of date buckets. `values` (`{ categories, series: [{ name, values }] }`) draws
  numbers given by hand. `data` is the data client, as on a form or a table.
- **Time axes have no silent gaps**: missing buckets between the first and the last are filled
  (0 for `sum` and `count`, a gap in the line for `avg`, `min`, `max`). Empty values form a "(none)"
  category.
- **Bars:** side by side, or `stacked` (negatives stack below zero); `horizontal` for long category
  names. **Lines:** a dot per value while there are at most 40 categories; a missing value breaks the
  line. **Areas:** filled to zero, or piled up with `stacked`.
- **Reading it.** A title (`label`). The plot is one tab stop: the arrow keys, Home and End move
  through the categories, a tooltip shows the values and a live region reads them ("Mar 2026: North
  1,200, South 900"); the pointer shows the same tooltip. Its name says what it is ("Sales: 12
  categories, 3 series"). Below: a legend whose keys (`aria-pressed`) hide and show series (one always
  stays), and a "Data table" disclosure with the same numbers. `format` is `Intl.NumberFormat` options
  as JSON (`{"style":"currency","currency":"USD"}`); axis ticks use the compact form of it.
- **Downloads:** SVG and PNG (twice the size, for sharp prints), with the theme's colours written in.
  `ui-download { kind, blob, name }` fires first; cancel it to handle the file yourself.
- **Responsive:** the drawing takes its container's width and `--ui-chart-height` (18rem; 14rem in
  a container under 24rem); value ticks thin out with the height, category labels with the width,
  long labels end in "…". Colours are `--ui-chart-1…12`: the theme's primary hue turned by the golden
  angle, each at 3:1 or more on the surface in every theme (tested for seeds of every hue).

### 11.2 Pie and donut (`ui-chart-pie`)
```html
<ui-chart-pie query="orders" x="status" y="id:count" donut label="Orders by status"></ui-chart-pie>
```
- One slice per category of the first measure; negative and empty values count as 0. `donut` leaves
  a hole with the total in it.
- The legend lists the **slices**: hiding one makes the others share the whole again. The tooltip and
  the arrow keys go slice by slice, with the value and its share ("c: Orders 4 (50%)"); the plot's
  name counts the slices. A share is written on its slice when the slice has room for it.
- Use it for a few parts of one whole (up to about 6); more, or values to compare closely: a bar chart.

### 11.3 Bars and lines together (`ui-chart-combo`)
```html
<ui-chart-combo query="orders" x="createdAt:month" y="total:sum,id:count" names="Sales,Orders" dual></ui-chart-combo>
```
- The last `lines` measures (1 by default) are drawn as lines, the others as bars side by side.
- `dual` gives the lines their own scale on the right (two kinds of number, such as money and a
  count); with one line, that axis is drawn in the line's colour. `format` applies to every value, so
  leave it out when the two scales are different kinds of number.

### 11.4 Scatter (`ui-chart-scatter`)
```html
<ui-chart-scatter query="products" x="price" y="rating" series="category" point-label="name" names="Price,Rating"></ui-chart-scatter>
```
- One dot per **record** (not totals), at two numeric fields; `series` colours them by a field,
  `point-label` names each one (tooltip, data table). Records missing either number are left out.
- It reads at most `limit` records (1000 by default) with the shared query's search and filters; when
  there are more, a line says "Showing 1,000 of 4,210 points." `names` titles the two axes.
- The keyboard goes from dot to dot, left to right ("P2: Price 10, Rating 3"); the pointer shows the
  nearest dot within 24px (a finger's width). The data table has a row per dot.

### 11.5 Small ones (`ui-sparkline`, `ui-gauge`)
```html
<ui-sparkline values="12,14,11,15,18" label="Sales, last 5 weeks" kind="area"></ui-sparkline>
<ui-gauge value="72" low="30" high="60" optimum="100" label="Stock level"></ui-gauge>
```
- **`ui-sparkline`**: a word-sized trend for a sentence, a table cell or a key figure; a line (or
  `kind="bar"`, `kind="area"`) with the last value marked, empty values as gaps. One image to
  assistive tech: "Sales, last 5 weeks: 5 values, from 12 to 18, lowest 11, highest 18". Numbers from
  the `values` attribute or property; sized by `--ui-sparkline-width` / `-height` (6rem × 1.5rem), the
  line keeping its width at any size. No tooltip, legend or table: it is a glance; put a full chart
  one click away when the numbers matter.
- **`ui-gauge`**: one measurement on a half dial, a `meter` to assistive tech (`aria-valuenow`,
  `-min`, `-max`, and the value as text with `format`). `low`, `high` and `optimum` work as on HTML's
  `<meter>`: the arc is green in the best region, amber next to it, red across (`data-ui-state` good,
  fair, poor); without them it is the primary colour. The value is kept within `min` and `max`
  (0 and 100 by default). The dial scales with `--ui-gauge-width` (12rem).

### 11.6 Heat map and funnel (`ui-heatmap`, `ui-funnel`)
```html
<ui-heatmap query="orders" x="createdAt:month" y="id:count" series="status"></ui-heatmap>
<ui-funnel query="deals" x="stage" y="id:count" order="lead,qualified,proposal,won"></ui-funnel>
```
- **`ui-heatmap`**: the categories across, the `series` field's values down, each cell shaded by its
  value in one hue (lighter is less; empty cells are blank), with a scale from least to most below.
  The number is written in a cell when it fits. The keyboard and the tooltip go column by column with
  every row's value.
- **`ui-funnel`**: one centred bar per step, its width the step's share of the largest; each says how
  much of the first step reached it. `order` lists the steps (the others follow, largest first). The
  tooltip and the keyboard (which follows the steps' order) add the share of the step before; the data
  table has both shares.

## 12. Calendars and scheduling (wave W3)

### 12.1 Repeating (`ui-recurrence`, RRULE)
```json
{ "repeat": { "title": "Repeat", "type": "string", "widget": "recurrence" } }
```
- The value is an RFC 5545 RRULE string: `"FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=10"`; "Does not
  repeat" is no value. The server stores it as text, beside the series' first start and its IANA time
  zone (a series repeats on the wall clock of its zone: 09:00 in Berlin stays 09:00 across a clock
  change).
- Controls: Repeat (daily, weekly, monthly, yearly) every n; weekly on weekdays (toggle buttons,
  Monday first, one always on); monthly and yearly on a day of the month (or its last day) or on the
  first … fourth or last weekday, yearly in a month; ends never, after n occurrences, or on a date
  (`UNTIL`, inclusive). The rule is said in words below, read out as it changes: "Every 2 weeks on
  Monday and Wednesday, 10 times".
- A stored rule richer than the controls (several days of the month, months in a monthly rule, …) is
  kept as it is and said in a note ("Set elsewhere: …. Changing it here replaces it."), its details
  hidden, until a control here is changed.
- `rrule.ts` (DOM-free) reads and writes rules and lists a series' starts in a window, with
  exceptions; it supports FREQ (DAILY to YEARLY), INTERVAL, BYDAY (ordinals in monthly and yearly
  rules), BYMONTHDAY (negative from the end), BYMONTH, COUNT, UNTIL, WKST=MO, and refuses the rest
  (BYSETPOS, BYWEEKNO, BYYEARDAY, HOURLY and finer) rather than misread them. As in RFC 5545 the
  first start always counts; days a rule names that a month lacks (the 31st) are skipped; a series
  ends by the year 9999.

### 12.2 Event calendar (`ui-scheduler`)
```html
<ui-scheduler resource="events" view="week" tz="Europe/Berlin" editable label="Team calendar"></ui-scheduler>
```
- **Events** are records of `resource` with `title`, `start`, `end` (instants in UTC; for
  `allDay: true`, dates with the end the day after), and optionally `rrule` (12.1), `tz` (the series'
  zone), `exdates` (starts taken out, wall clock), `color` (1–12: the theme's `--ui-chart-N`). For the
  window shown the scheduler sends **two** list reads, with filters every backend already has:
  single events touching it (`filter[rrule][null]=true&filter[start][lt]=…&filter[end][gt]=…`) and
  the series that may (`filter[rrule][null]=false&filter[start][lt]=…`); series are expanded in the
  browser. `events` sets them by hand instead. Reads repeat when the window moves or the resource
  changes (another screen saved one).
- **Views:** month (weeks of seven days, events as bars in lanes, "+n more" opens the day), week and
  day (an all-day row, then a scrolling 24-hour grid opened at `day-start`, 08:00; overlaps side by
  side; a line at the current time), list (the month's days with their events). `date` is the day
  the view is around (default today), `week-start` 0 (Monday) … 6 (Sunday), `tz` the display zone
  (default the browser's), `slot` the grid step in minutes (30). In a container under 40rem, week
  shows as day and month as list, and only those two views are offered.
- **Toolbar:** Today, Previous, Next, the period shown (read out when it changes), the views
  (`aria-pressed`). Day headings are buttons: `ui-day-select { day }`, then the day view (cancel the
  event to stay).
- **Events are buttons** named with their title, time and day ("Review, 11:00 AM – 12:30 PM, Tuesday,
  March 9, repeats"); activating one fires `ui-event-open { event, key, start, end }`.
- **Editing** (`editable`): drag on an empty part of a day column to make a range (`ui-create
  { start, end, allDay }`: the app opens its form); drag an event to move it (to another day too),
  its lower edge to change its end, snapped to `slot`; Escape cancels a drag. Bars (all-day row,
  month view) move by whole days, dropped on a day. From the keyboard, on a focused event: Alt +
  Up/Down move it by a slot, Alt + Left/Right by a day, Alt + Shift + Up/Down change its end. Every
  change fires `ui-event-change { event, key, start, end, series }` first (cancel it to handle it
  yourself). A single event is then saved with the client's `patch` (shown at once; if the save fails
  it goes back and a status line says so) and the change is read out. **A series is never changed
  here:** the event says `series: true` and the app asks "this occurrence or all?" (an exception in
  `exdates` plus a new event, or a new `rrule`).
- Times move on the display zone's wall clock: an event moved by a day keeps its time across a clock
  change.

### 12.3 Calendar by resource (`ui-resource-timeline`)
```html
<ui-resource-timeline resource="bookings" resources="rooms" resource-field="room" view="day" editable></ui-resource-timeline>
```
- `ui-scheduler` (12.2) drawn by resource: the same reads, series, toolbar, events (`ui-event-open`,
  `ui-event-change`, `ui-create`) and saving; only the drawing and the keys differ.
- **Rows** are the records of `resources` (one read, sorted by `resource-label`, default `name`), or
  `rows` (`{ id, label }[]`) set by hand. An event sits in the row its `resource-field` (default
  `resource`) names; events of no known row go in a last "Unassigned" row, so none is hidden.
- **Views:** day (24 hours across) and week (7 days across). Time runs across on the wall clock of
  the display zone; the names stay in place while the axis scrolls across, so narrow containers
  scroll rather than squeeze. Overlapping bookings of one row stack in lanes; the row grows.
- Each track is a group named by its row; a bar's name ends with its row ("Board meeting, 9:00 AM –
  11:00 AM, Wednesday, March 10, Board room").
- **Editing** (`editable`): drag on an empty part of a row to make a range (`ui-create` adds
  `resource`), drag a bar along its row or to another row, its end edge to change its end, snapped
  to `slot`; Escape cancels. Keys on a focused bar: Alt + Left/Right move it by a slot (a day for an
  all-day bar), Alt + Shift + Left/Right change its end, Alt + Up/Down move it to the row above or
  below. A change of row is in `ui-event-change` under the `resource-field` name and is saved in that
  field. Free slots, rules on who may be booked, and conflicts are the server's: it refuses a save
  with a 409 or 422 (backend-contract) and the bar goes back.

## 13. Boards (`ui-kanban`, wave W3)
```html
<ui-kanban resource="tasks" group="status" order="rank" card-fields="assignee,due"
  columns='[{"value":"todo","label":"To do","limit":5},{"value":"doing","label":"In progress","limit":3},{"value":"done","label":"Done"}]'></ui-kanban>
```
- **Columns** are values of the `group` field (`columns` attribute as JSON, or the property), each
  with a name and an optional WIP `limit`. A column's header says its count ("3 / 5" against a
  limit); over its limit the column is marked and says "Over the limit of 5" in words. A limit warns,
  it does not refuse: refusing is the server's (a 422 on the save, below).
- **Reads:** each column reads its own cards, `page-size` (20) at a time:
  `filter[status][eq]=todo&sort=rank,id&offset=0&limit=20`, and "Show more" reads the next ones, so a
  long backlog never loads whole. The count is the page's `total`. When the resource changes (saved
  here or elsewhere) the columns are read again, as many cards as each showed. `records` set by hand
  are grouped and sorted here instead.
- **Cards** are buttons in a list per column, showing `card-title` (default `title`) and the
  `card-fields`; activating one fires `ui-card-open { record, column }`. Arrows go from card to card
  (up and down a column, across to the same place in the next).
- **Moving** (unless `readonly`): drag a card to any place in any column (the shared drag of
  `src/dom/transfer.ts`: a copy follows the pointer, a marker shows where it lands, edges scroll,
  Escape cancels; on touch a short hold starts the drag so a swipe still scrolls). From the keyboard:
  Alt + Up/Down within the column, Alt + Left/Right to the next column. Each move fires
  `ui-card-move { record, from, to, index, rank }` first (cancel it to handle it yourself); then the
  board shows it at once, reads it out ("Fix the lock: Done, 2 of 7"), and saves `group` and, with
  `order`, a rank halfway between the new neighbours (`rankBetween`; the server may renumber a column
  whenever it likes, only the order counts). Saves of one card go one after another; a failed save
  reads the columns again and a status line says so.
- Columns sit side by side and scroll across, snapping to a column; on a narrow screen one column
  fills most of the width and the next one peeks in.

## 14. Text and documents (wave W3)

### 14.1 Rich text (`ui-rich-text`)
```json
{ "notes": { "title": "Delivery notes", "type": "string", "widget": "rich-text", "maxLength": 500 } }
```
- **The value is HTML, and only this HTML**: `p br h2 h3 h4 strong em u s sub sup code pre blockquote
  hr ul ol(start) li a(href title) img(src alt width height) table thead tbody tr th(colspan rowspan
  scope) td(colspan rowspan)`. `sanitize.ts` applies the list with a small tokenizer and no DOM, so a
  server running JavaScript applies the same rule to what it receives (backend-contract: the server
  never trusts stored HTML from a client); others apply the same list. Everything else goes:
  unknown tags keep their text, `script`/`style`/`iframe`/… lose their content too, `style`,
  `class` and `on*` attributes go, links keep only `http`, `https`, `mailto`, `tel` and relative
  addresses (and get `rel="noopener noreferrer"`), pictures only `http(s)`, relative or
  `data:image/png|jpeg|gif|webp`. Output is well formed. Empty text is no value. `maxLength` counts
  the text, not the markup ("120 / 500 characters", marked when over).
- **Toolbar** (`role="toolbar"`, one tab stop, arrows/Home/End between controls): text style
  (paragraph, heading, subheading, small heading, quote, code), bold, italic, underline,
  strikethrough (with `aria-pressed` from the selection), bulleted and numbered lists, link, picture,
  table, clear formatting, undo, redo. Ctrl/Cmd + B, I, U, K in the text. Tab leaves the field.
- **Links and pictures** are asked for in a panel under the toolbar (address; for a picture a
  description and, when the app sets `uploadImage(file) → Promise<url>`, a file); a bad address is
  refused with a message; Escape cancels; never a browser dialog.
- **Paste and drop** go in cleaned: HTML through the same list (Word's markup, styles and classes
  removed, its pictures by local path dropped), plain text as paragraphs; picture files are uploaded
  with `uploadImage`, or left out without it.
- Editing uses the browser's editing commands, behind one module (`commands.ts`), keeping the
  native undo.

### 14.2 Markdown (`ui-markdown`)
```json
{ "readme": { "title": "Read me", "type": "string", "widget": "markdown" } }
```
- The value is the Markdown text. The preview (`markdownToHtml`, DOM-free) covers the common parts
  of CommonMark and GitHub's tables and strikethrough: headings (shown from `h2`, as the page has
  its own `h1`), paragraphs, emphasis, code spans and blocks, quotes, nested lists, links, pictures,
  autolinks, breaks, pipe tables (alignment not kept). Raw HTML in the text is shown as text, and the
  result goes through the rich-text allowlist (14.1), so a preview holds what ui-rich-text holds.
- In a container 48rem or wider, the text and the preview sit side by side; narrower, Write and
  Preview tabs (`role="tablist"`, arrows switch). Read only: the preview alone.
- A toolbar (one tab stop) edits around the selection: bold, italic, heading, bulleted and numbered
  lists, quote, code, link (`edit.ts`, DOM-free); Ctrl/Cmd + B, I, K. Edits go through the editing
  commands, so Undo takes them back.

### 14.3 Code (`ui-code`)
```json
{ "query": { "title": "Report query", "type": "string", "widget": "code", "x-ui-options": { "language": "sql", "indent": 2 } } }
```
- Code as text, coloured as it is typed (`highlight.ts`, DOM-free, rules for js, ts, json, css,
  html, xml, sql and python; others plain), line numbers in a margin that stays put, no wrapping (the
  box scrolls across and down). The text is a real textarea over its coloured copy, so typing,
  selection, undo and screen readers are the browser's; the copy is hidden from them. In forced
  colours only the plain text shows.
- Tab indents (the selected lines, or at the caret), Shift + Tab outdents, Enter keeps the line's
  indent (one more after `{ [ ( :`). Tab must not trap the keyboard: Escape, then Tab, leaves the
  field, and the field's description says so to screen readers.
- Colours are the theme's text colours (primary, the "on container" colours, muted), readable on
  the surface in every theme.

### 14.4 JSON (`ui-json`)
```json
{ "rules": { "title": "Shipping rules", "type": "object", "widget": "json",
  "x-ui-options": { "schema": { "type": "object", "properties": { "rate": { "type": "number", "minimum": 0 } } }, "mode": "tree" } } }
```
- The value is the JSON value itself (any type). Two views in tabs, Tree (default) and Text.
- **Tree:** a row per member or item: open/close (`aria-expanded`) for objects and lists, the
  member's name (editable, refused when empty or taken, kept in its place), its kind (text, number,
  true/false, empty, object, list: changing it keeps what can be kept, "12" → 12), its value, and Add
  (objects and lists), Up/Down (items) and Remove. Every control is named by its place ("Value of
  /zones/1/rate"). Focus stays on the control that was used, or goes to what was added.
- **Text:** the JSON typed out. While it is not JSON, the value stays as it was and the place it
  stops being JSON is said ("Not JSON from line 3, column 8", from the field's own scanner, as
  engines do not all tell); Format lays it out again.
- **Schema check:** with `x-ui-options.schema`, the framework's validator checks the value as it
  changes; problems are listed by place with the usual messages, and the rows are marked. The form's
  own schema for the field (its `type`, `required`) still applies as for any field.

### 14.5 Comparing versions (`ui-diff`)
```js
const diff = document.createElement("ui-diff");
diff.schema = ordersSchema;           // field names from its titles
diff.previous = yours; diff.current = latest;
diff.setAttribute("only-changed", "");
```
- A table, field / earlier / later (`previous-label`, `current-label`), one row per field: nested
  objects by their leaves, lists of records item by item ("Lines › 2 › Quantity"), lists of plain
  values as one field. Changed, added and removed rows are marked on their edge and say so in a word;
  `only-changed` leaves the rest out; the caption counts the changes.
- Long or multi-word texts show the words that changed: struck on the earlier side, underlined on the
  later, each with a hidden "removed:"/"added:" for screen readers (`diffText`: longest common
  subsequence of words, lines for very long texts). Values are shown as the field would read them
  (numbers in the locale, Yes/No, "—" for nothing).
- `diff.ts` is DOM-free (`diffRecords`, `diffText`); the property names are `previous`/`current`
  because `before`/`after` are DOM methods already. Used for history, audit, and a 409 on save
  (backend-contract): the form shows "your version / latest version" with it.

## 15. Plans over time (`ui-gantt`, wave W4)
```html
<ui-gantt resource="tasks" scale="week" editable label="Shop refit"></ui-gantt>
```
- Tasks are read through the data client (`limit=2000`), or set by hand as `tasks`. Record fields:
  `name`, `start`, `end` (days; `end` is the last day), `progress` (0–100), `dependsOn` (ids),
  `parent`, `milestone`; other names through `fields` (JSON). DOM-free parts in `gantt-model.ts`.
- The outline: children under their parent; a parent is a summary bar spanning its children, with
  their progress weighted by length; it folds them (a button with `aria-expanded`). A milestone is a
  diamond on its day.
- Links are finish-to-start, drawn from the end of a task to the start of the one after it. A task
  that starts before what it waits for has ended is marked (dashed, in the danger colour) and its
  label says so; the app decides what to do about it.
- Scales: day, week, month (`scale`, or the buttons), with a two-line header (months over days,
  months over weeks, years over months); a line marks today (`today` sets it, for a plan seen from
  another day); Today scrolls there. The names stay in place while the time scrolls; in a box under
  36rem only the names show.
- Keyboard: every bar is a button in one tab stop; Up/Down go from task to task, Home/End to the
  first and the last; Enter fires `ui-task-open` { task, record }. Its label says the name, dates,
  length, progress, the tasks it waits for and any conflict.
- `editable`: drag a bar to move it, its end edge to change its end; Alt + Left/Right move a task a
  day (a week in the month scale), Alt + Shift + Left/Right move its end; Escape drops a drag.
  Summaries are not moved by hand. Each change fires `ui-task-change` { task, record, start, end }
  (cancel it to handle it), then shows at once, is read out, and is saved with a patch of `start` and
  `end`, one save after another per task; a failed save reads the tasks again and says so.
- Right-to-left: time runs from the right, links and keys follow it.

## 16. Guided tours (`ui-tour`, wave W4)
```js
tour.steps = [{ target: "#new-order", title: "New orders", text: "Start an order here." }, { title: "Done", text: "…" }];
tour.start();
```
- One step at a time: the step's target is lit (the rest of the page dimmed, clicks still go
  through) and scrolled into view (instantly with reduced motion); the card sits beside it, or in
  the middle of the window when the step has no target. A target not on the page is skipped, both
  ways.
- The card is a non-modal dialog named by the step title and described by its text: "Step 2 of 5"
  (after the tour's `label`), Back, Next, Done on the last step, Skip. Focus goes to the title and
  back to where it was when the tour ends; Escape ends it.
- `start(index)`, `next()`, `back()`, `end()`, `index`; events `ui-tour-step` { index, step },
  `ui-tour-end` { completed, index }.
- `storage-key` remembers the tour as seen (finished or skipped); `autostart` starts it on connect
  only for people who have not seen it (`seen`).

## 17. Dashboards (`ui-dashboard`, wave W4)
```html
<ui-dashboard editable storage-key="home" label="Shop overview">
  <section data-ui-tile="sales" data-ui-span="8" data-ui-rows="2"><h2>Sales</h2><ui-chart-bar …></ui-chart-bar></section>
  <section data-ui-tile="orders" data-ui-span="4"><ui-stat …></ui-stat></section>
</ui-dashboard>
```
- Tiles are any content the app puts in children marked `data-ui-tile` (an id), `data-ui-span`
  columns wide (of `columns`, default 12) and `data-ui-rows` rows high (1–6, `--ui-dashboard-row`).
  Titles come from `data-ui-title`, else the first heading.
- The grid follows its box (architecture.md 8): two columns under 64rem (tiles of half the grid or
  more take both), one under 40rem, in the layout's order.
- `editable` adds Customize. While customizing each tile has a toolbar: a handle (drag it; or focus it
  and use the arrow keys to move the tile a place), Narrower/Wider, Shorter/Taller, Hide; hidden
  tiles are listed with Show; Reset layout goes back to the declared one. Moves are read out.
- The layout (`layout`: ids in order, span, rows, hidden) is the DOM order, so reading and tab order
  follow what people see. Each change fires `ui-layout-change` { layout } (the app saves it per
  person); with `storage-key` it is also kept on the device. A layout set back is merged with the
  tiles there are: new tiles after, gone ones dropped, sizes kept inside the grid.
- DOM-free parts in `dashboard-model.ts` (`merge`, `move`, `step`, `update`).

## 18. Form designer (`ui-designer`, wave W4)
```js
designer.schema = existingSchema;   // optional: open one
designer.addEventListener("ui-schema-change", (e) => save(e.detail.schema));
```
- Kinds of field to add (text, long text, email, phone, web address, number, whole number, money,
  date, date and time, time, one choice, several choices, checkbox, switch, rating, colour,
  formatted text); a new field goes after the selected one, its key made from its title.
- The fields in order: select one to edit it; drag its handle, or focus the handle and use Up/Down;
  Duplicate (a new key), Delete. Moves, additions and deletions are read out.
- Settings of the selected field: title, key (follows the title until typed by hand; conditions that
  read it follow a rename), kind, help text, required, limits by kind (length, value, number
  picked), options (value and label; labels go to `x-ui-options.labels`), and "show only when"
  another field has a value (`x-ui-visibleWhen`).
- The preview is a real `ui-form` of the schema; the schema is shown as JSON with Copy. Problems are
  listed (bad or repeated keys, a choice with no options, smallest over largest, a condition on a
  field that is gone), then the meta-validator's; the preview keeps the last schema without any.
- Plain JSON schema out. A schema opened keeps every keyword the designer does not edit (on the form
  and on each field; a property of an unknown kind is kept whole), so opening and saving loses
  nothing. Round trip and checks are DOM-free in `designer-model.ts`.
- Narrow boxes stack the parts; at 48rem two columns, at 72rem three.
