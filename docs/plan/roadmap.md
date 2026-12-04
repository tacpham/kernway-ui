# kernway-ui — build plan, timeline, acceptance criteria

> Draft 2026-12-02 (revision 4: scope = the full component catalog). **kernway-ui is a standalone UI framework**: it is not tied to any backend,
> server language or DB. Whatever the server side needs is written as a contract in
> `docs/spec/backend-contract.md`. The `ui-*` naming convention is in `CLAUDE.md`.

## 1. Independence principles

| Concern | Approach |
|---|---|
| Not tied to a backend | All data access goes through the `UiAdapter` interface. `ui-adapter-rest` (following the default REST contract) and an in-memory adapter ship out of the box. A backend of a different shape writes its own adapter |
| Server re-checks the same schema | The `schema` module is pure JS, no DOM, runs in the browser, Node, Deno, Bun. A JS server imports it directly. Backends in other languages implement their own validator and prove it correct with the **public JSON test vector** suite in `conformance/` |
| Source of truth | kernway-ui's own JSON schema is the contract. Generating the DB/model from it, or the other way round, is the backend's job |
| Server contract | List/detail/create/update/delete/bulk-action API, RFC 9457 errors with `path`, `version` against concurrent edits, indexes for sort/filter fields: `docs/spec/backend-contract.md` |
| Self-verifying | The repo has `examples/` + a dependency-free Node mock server, enough to prove every capability without an external app |
| No dependencies | 0 runtime dependencies; the only dev dependency is `typescript`. Tests use `node --test`; the browser is driven by Reins + kernway flows |

Every public name carries the `ui` prefix: element `ui-*`, class `ui-*`, CSS variable `--ui-*`, event `ui-*`,
`data-ui-*`, schema keyword `x-ui-*`, i18n key `ui.*`, TS type `Ui*`, endpoint `/ui-*`.

## 2. Decisions (prior-art section 3.3): all settled on 2026-12-03

| # | Question | Proposed default | Reason |
|---|---|---|---|
| 2 | TS or no-build | **Settled:** plain TypeScript, `tsc` builds to ESM + `.d.ts`; the only dev dependency is `typescript` | Apps stay no-build; no other tooling pulled in |
| 3 | What schemas are written in | **Settled:** plain JSON + `defineScreen()` in TS for type hints | Keeps server-driven UI possible |
| 4 | Rendering technology | **Settled:** hand-written Web Components + signals | 0 dependencies |
| 5 | Source of truth | **Settled:** kernway-ui's JSON schema is the contract | Not bound to any backend |
| 6 | DSL ceiling | **Settled.** Declarable: references `{"$field": ...}` and `*When` with **one** comparison (`eq, ne, in, notIn, empty, notEmpty, gt, gte, lt, lte`); everything else calls a function by name. Details in `components.md` section 3.2 | Enough for dependent dropdowns, show/hide, conditional required, without becoming a programming language |
| 7 | Heavy components (rich text editor, charts, calendar, Gantt) | **Settled:** write all of them ourselves | Keeps the zero-external-library principle; costs ~19 weeks in W3–W4 |
| 8 | Shadow DOM or light DOM | **Settled:** light DOM + `@layer ui` + `ElementInternals` | Light for large tables, ARIA can reference across elements, easy for apps to override styles (`architecture.md` section 3.1) |
| 9 | What styles are written in | **Settled:** plain CSS (nesting, `@layer`, `@container`, `color-mix`), no SCSS; token JSON → CSS/TS via a TS script | No CSS tooling pulled in; apps change the look without a build (`architecture.md` section 7) |
| 10 | In-browser testing | **Settled:** Reins + kernway flows drive Chrome; the a11y checker and screenshot comparison are written in TS in the repo | No added driver or test library (`dev-test.md`) |

## 3. Work to do

Scope of 1.0 = the **entire** catalog in `docs/spec/components.md` (about 120 components + the patterns
in sections 3–6 of that file). Built in 4 waves. Each wave ends with a usable release (0.1, 0.2,
0.3, 1.0); a later wave does not break the API of an earlier one.

```
W1 Foundation + forms + data ─> W2 Advanced table + select/date/file/import ─> W3 Charts, calendar, editors ─> W4 Gantt, dashboard, designer, polish ─> 1.0
 (schema, conformance, lint run continuously from W1)
```

Reasons for the order:
- Schema, forms and data are the foundation every other component stands on. Getting them wrong means fixing everything above.
- `ui-virtual-list` and the shared drag-and-drop mechanism come early, because table, select, kanban, calendar and dashboard all use them.
- Charts, calendar and the rich text editor are independent of each other, so W3 can be split in parallel if more people join.

### W1: foundation (release 0.1)
| Epic | Output | Time |
|---|---|---|
| Repo skeleton | `tsc` → ESM + `.d.ts`, `node --test`, hand-written dev server (TS + `node:http`), gallery page, kernway flows, size-measuring script (gzip via `node:zlib`) | 0.5 weeks |
| Hand-written test tools | a11y checker running in the gallery page (accessible name, role, contrast, focus), PNG comparison against baseline images (`node:zlib`), style lint | 1.5 weeks |
| `schema` + `conformance/` + lint | Data schema + UI schema, meta-validator, data validator, `$field` references, `*When`, ≥ 300 test vectors, `kernway-ui lint` CLI | 2.5 weeks |
| Core | `reactive` (batched updates, DOM write scheduling), `loader` loading components by tag, context, `ui-query` store, `command/for` commands, `UiDataClient` (normalized cache, request deduplication, refresh, optimistic updates, cancellation), `form` (draft copy, per-path signals, repeater, wizard, drafts, leave-page guard), `renderer`, `i18n`, shared drag-and-drop, `ui-virtual-list`, `custom-elements.json` generation, `testing` | 5 weeks |
| Style system | Token JSON → CSS variables/TS via a TS script; plain CSS; `ui.*` layers; 6 shared patterns (`control`, `surface`, `list-item`, `field-frame`, `focus-ring`, `motion`); light/dark/high-contrast themes; density; per-component CSS attachment; hand-written style lint | 1.5 weeks |
| W1 components | Every row marked W1 in `components.md` (basic inputs, `ui-select` with dependencies, date/time + from/to ranges, shell, menu, dialog, toast…) | 4 weeks |
| `data` + basic `ui-table` + screen templates | `UiAdapter`, `ui-adapter-rest`, in-memory adapter; table in `pages` mode, server sort/filter, row selection, click to open detail, `⋯` menu, column show/hide; List, List+Detail, multi-tab Form | 3 weeks |
| Mock server + R1–R6 | Mock server following `backend-contract.md`, with contract-check resources (section 15) and `/__stats` counting requests; passes `flows/contract.flow.yaml` | 1.5 weeks |
| Responsive infrastructure | Breakpoint tokens `xs…2xl`, `@container` for every component, touch mode, safe-area, shared bottom sheet, gallery viewable by width | 1 week |
| **Total** | | **~20.5 weeks** |

### W2: large data and advanced input (release 0.2)
| Epic | Time |
|---|---|
| Advanced `ui-table`: `virtual` with millions of rows, `infinite`, row expansion, column drag/pin/resize, select all matching the filter, totals row, grid keyboard | 4 weeks |
| `ui-export` (CSV/TSV/JSON/XLSX/print/clipboard + job) and `ui-import` (column mapping, preview, per-cell validation, job) | 3 weeks |
| `ui-cascader`, `ui-tree`, `ui-tree-table`, `ui-tree-select`, `ui-transfer` | 2.5 weeks |
| Period-based date/time, `ui-calendar`, `ui-timezone`, `ui-duration` | 1.5 weeks |
| `ui-file` (chunked, resumes after network loss), `ui-image` (crop, rotate, downscale), `ui-gallery` | 2.5 weeks |
| `ui-phone`, `ui-mask`, `ui-otp`, `ui-slider`, `ui-rating`, `ui-color`, `ui-split`, `ui-timeline` | 2 weeks |
| `ui-playground` | 1 week |
| **Total** | **~16.5 weeks** |

### W3: heavy components (release 0.3)
| Epic | Time |
|---|---|
| Charts: the 12 types in section 1.6, hand-written SVG, tooltip, legend, PNG/SVG export, alternative table for a11y | 5 weeks |
| `ui-scheduler` + `ui-resource-timeline` + `ui-recurrence` | 5 weeks |
| `ui-kanban` | 1.5 weeks |
| `ui-rich-text` | 5 weeks |
| `ui-markdown`, `ui-code`, `ui-json`, `ui-diff` | 3 weeks |
| Table: in-cell editing, grouping, pivot, user-built AND/OR filters, saved views | 4 weeks |
| `ui-mention`, `ui-signature`, `ui-camera`, `ui-qrcode`, `ui-barcode`, `ui-command-palette` | 2.5 weeks |
| Real-time (SSE), offline/retry, `ui-devtools` | 2 weeks |
| **Total** | **~28 weeks** |

### W4: finishing 1.0
| Epic | Time |
|---|---|
| `ui-gantt` | 4 weeks |
| `ui-dashboard`, `ui-tour` | 2.5 weeks |
| `ui-designer` (drag and drop to schema) | 5 weeks |
| RTL, responsive/touch for every component, high contrast | 2 weeks |
| Cross-check against 5 UI kits (`coverage.md`), fill the gaps | 2 weeks |
| Full a11y + performance + security, documentation, semver, CHANGELOG | 3 weeks |
| **Total** | **~18.5 weeks** |

## 4. How long

Assumes 1 person full time, with Claude Code writing most of the code. The person still has to review, try things out and
decide everything, so that is the real limit on speed.

| Milestone | 1 person | 3 people (parallel after W1) | Usable for |
|---|---|---|---|
| 0.1 (W1) | month 5 | month 5 | CRUD apps: forms, paginated tables, dependent dropdowns, date ranges |
| 0.2 (W2) | month 8 | month 6 | Million-row tables, file import/export, upload, trees |
| 0.3 (W3) | month 14.5 | month 9 | Charts, calendar, kanban, rich text editing |
| **1.0 (W4)** | **month 20–21** | **month 12.5–13.5** | The full catalog |

These figures include no buffer. The three riskiest parts (rich text editor, calendar, Gantt) typically run
30–50% late; plan for about 15% extra across the whole roadmap.

## 5. Acceptance table

P0 = required for release 0.1 (W1); P1 = required for 1.0; every row can be automated within the repo.

### 5.1 Schema & validation
| # | Capability | Pass/fail test | Level |
|---|---|---|---|
| S1 | Meta-validate | ≥ 40 deliberately wrong schemas (unknown keyword, nonexistent `type`, duplicate `name`, missing label, missing i18n key, unregistered validator): **100%** caught, each error with a JSON path (`/fields/3/type`) | P0 |
| S2 | Data validation | All 8 keywords `required, minimum, maximum, minLength, maxLength, pattern, enum, format` + `x-ui-validate` | P0 |
| S3 | One validator, two places | The same test vector suite runs in Chrome (via Reins) and Node: **0** differences | P0 |
| S4 | Plain JSON | lint rejects schemas containing functions, expression strings, or HTML | P0 |
| S5 | Schema version | Every schema has a `version`; an unknown version raises a clear error instead of rendering wrongly | P1 |
| S6 | DSL ceiling | The parser rejects nested conditions or AND/OR (with tests) | P1 |

### 5.2 Forms & widgets
| # | Capability | Test | Level |
|---|---|---|---|
| F1 | Form state | Save is enabled only when dirty and valid; editing back to the old value clears dirty; errors show only after touched | P0 |
| F2 | Server errors | A 422 error attaches to the right field by path; a 409 (concurrent edit) reports an error without losing the data being entered | P1 |
| F3 | Self-registering widgets | An app registers its own widget with 1 call, without modifying core; an unregistered widget is caught by S1 | P0 |
| F4 | 10 built-in widgets | `ui-text`, `ui-number`, `ui-money`, `ui-percent`, `ui-date`, `ui-select`, `ui-chips`, `ui-search`, `ui-checkbox`, `ui-textarea`; `ui-select` is its own widget, not the native `<select>` | P0 |
| F5 | Code escape hatch | A hand-written page reuses widgets + form state without a schema | P1 |

### 5.3 Data & tables
| # | Capability | Test | Level |
|---|---|---|---|
| D1 | Not tied to a backend | The same screen runs with `ui-adapter-rest` (mock server) and the in-memory adapter, without changing the schema | P0 |
| D5 | Contract-correct | The mock server passes the contract test suite: all 6 operations in section 2 and all error codes in section 3 of `backend-contract.md`; the suite can be exported so a real backend can run it itself | P1 |
| D2 | Server-side table | Pagination, sorting, filtering, column selection, row actions, multi-row selection; all 4 states loading/empty/error/with data (details: section 5.6) | P0 |
| D3 | Screen templates | List, List+Detail, multi-tab Form built from schema alone | P0 |
| D4 | Role-based permissions | Fields/columns/actions hidden or read-only per declared role; the mock server uses the same `schema` module to return 403/422 when the client is bypassed | P1 |

### 5.4 Cross-cutting quality
| # | Capability | Test | Level |
|---|---|---|---|
| Q1 | Accessibility | The repo's a11y checker: **0** violations on every example screen; a whole form usable with the keyboard alone; `aria-invalid` + `aria-describedby` for errors | P1 |
| Q2 | i18n | lint reports a key missing in any one language; numbers, money, dates formatted correctly in en-US and a second locale (e.g. de-DE) | P0 |
| Q3 | Performance | A 100-field form first renders in < 50 ms; a 100-row × 10-column table in < 30 ms; typing 1 character re-renders only that field (render count checked in tests) | P1 |
| Q4 | Size | Core (schema + reactive + form + renderer) ≤ 25 KB gzip; 0 runtime dependencies | P1 |
| Q5 | No-build | A blank HTML page importing `dist/` via `<script type="module">` can build a screen, no bundler | P0 |
| Q6 | Security | No `eval`/`new Function`; strings from schema/data never reach `innerHTML`; runs under CSP `script-src 'self'` | P0 |
| Q7 | Tests | Coverage ≥ 90% for `schema` + `form`, ≥ 75% overall; e2e for the 3 screen templates | P1 |
| Q10 | Naming convention | lint scans `dist/`: 100% of public custom elements, events, CSS variables, schema keywords carry the `ui` prefix | P1 |
| Q8 | DX | A wrong `defineScreen` is a TS compile-time error; runtime errors point to the path in the schema; every module has docs + a runnable example | P1 |
| Q9 | Stability | Semver; CHANGELOG; deprecated APIs live at least 1 minor release with a warning | P1 |

### 5.5 Acceptance by real use: reference apps in `examples/`
A set of screens covering the forms that Odoo/Frappe/Fiori/react-admin must all handle:

| # | Reference screen | Proves |
|---|---|---|
| R1 | Contacts (simple CRUD) | List + form, validation, server errors |
| R2 | Orders + order lines | List+Detail, child table inside a form, column computed by a named function |
| R3 | Employee profile | Multi-tab form, field depending on field, role-based permissions |
| R4 | Products | Multi-condition table filtering, multi-row selection, bulk actions |
| R7 | Transaction log (1,000,000 rows) | `ui-table` in `virtual` mode, row expansion for details, select all matching the filter, XLSX export via job |
| R5 | Settings | Single form with no list, i18n with two locales (English + one the app adds) switched live |
| R6 | Hand-written page (e.g. a point-of-sale screen) | Escape hatch: widgets + form state, no schema |
| R8 | Shipping address | Interdependent Province → District → Ward, opening the edit form shows the old labels immediately |
| R9 | Report over a time range | `ui-datetime-range` with quick picks, filtering table + chart by range, changing time zone |
| R10 | Booking | `ui-scheduler` + `ui-resource-timeline`, free slots depending on staff member + date |
| R11 | Project management | `ui-kanban` + `ui-gantt` on the same data |
| R12 | Bulk data import | `ui-import` of 100,000 XLSX rows with interspersed errors |
| R13 | Dashboard | `ui-dashboard` with `ui-stat`, charts, tables; layout saved per user |
| R14 | Article | `ui-rich-text`, `ui-image`, `ui-file`, draft saving, leave-page guard |

| # | Test | Pass threshold |
|---|---|---|
| U1 | R1–R5, R7–R9, R12 built **from schema alone** + functions registered by name | 0 lines of screen-specific DOM code |
| U2 | Build a new CRUD screen (outside R1–R6) | ≤ 1 hour from schema to a running screen + server validation |
| U3 | Each of screens R1–R5 | Schema ≤ 150 lines of JSON |
| U4 | New user | Following the README, builds R1 from a blank HTML page in ≤ 30 minutes |

### 5.6 `ui-table` and advanced components
Measured on reference app R7 with a 1,000,000-row mock server, Chrome via Reins, an ordinary dev machine.

| # | Capability | Pass/fail test | Level |
|---|---|---|---|
| T1 | Millions of rows | DOM always ≤ 100 rows; continuous scrolling for 10 seconds: p95 frame ≤ 16 ms; dragging the scrollbar to row 900,000 shows data ≤ 500 ms after the server responds; heap ≤ 150 MB after scrolling through the whole table (bounded block cache) | P1 |
| T2 | Lazy sort/filter | Typing 5 characters into a filter box produces only **1** request; the old request is cancelled; state is written to the URL and F5 restores it correctly | P0 |
| T3 | Row expansion | Child data loads exactly once per row; opening/closing rows in the virtual list shifts the scroll position by no more than 1 px | P1 |
| T4 | Columns | Show/hide, reorder, resize, pin; configuration survives a page reload; "Reset to default" restores correctly | P0 (show/hide), P1 (the rest) |
| T5 | Row selection | The header checkbox has 3 states; Shift + click selects the right range; "select all matching the filter" sends `{all, filter, except}`, not a list of ids; the selected row count displays correctly | P0 (single/multiple), P1 (all by filter) |
| T6 | Row click | `rowClick: open` opens the detail page; Ctrl/Cmd + click opens a new tab; clicking the checkbox, the ▸ button, or the `⋯` button does **not** open the page | P0 |
| T7 | `⋯` menu | Opens with the mouse, Enter/Space, Shift + F10; arrow keys move, Esc closes and returns focus to the button; items hidden/disabled correctly per role; `danger` items ask for confirmation | P0 |
| T8 | Data export | CSV/TSV/JSON/XLSX reopen and match the data (checked with a parser in tests); non-ASCII text displays correctly in Excel; cells starting with `=+-@` have formulas neutralized; > 10,000 rows automatically switch to a job with progress and cancellation | P1 |
| T9 | `…` truncation | A `truncate` cell shows "…" on overflow; hover **and** keyboard focus both show the full content; screen readers read the full content | P0 |
| T10 | Table keyboard + a11y | All of T2–T7 usable with the keyboard alone; `aria-rowcount` = the real total row count; a11y checker 0 violations | P1 |
| T11 | Full catalog | See C10 | P1 |

### 5.7 Form behavior, date/time, catalog coverage
| # | Capability | Pass/fail test | Level |
|---|---|---|---|
| C1 | Dependent dropdowns | With no Province selected, District is disabled; changing Province clears District and Ward and reloads their options; the old options request is cancelled; each parent value loads only once (cache); the edit form shows old labels **without** loading the whole list; submitting a Ward that does not belong to the District makes the server return 422 `x-ui-relation` and the error shows on the right field | P0 |
| C2 | Multiple parents, parent not a dropdown | The free-slot list reloads when the staff member **or** the date changes, exactly 1 request per change | P0 |
| C3 | DSL ceiling | A `*When` with 2 comparisons or nesting is rejected by lint with an error pointing to the path | P0 |
| C4 | Date/time ranges | Choosing "until Dec 5" sends `lt` = Dec 6 00:00 in the display time zone converted to UTC; `from > to` cannot be selected; `maxSpanDays` blocks correctly; every quick pick gives correct results in the 3 test time zones (UTC+7, UTC, UTC−5), including daylight saving transition days | P0 |
| C5 | Repeater + wizard | Adding/removing/drag-reordering rows keeps per-row errors correct; going back a step loses no data; conditional steps are skipped correctly | P0 |
| C6 | Form lifecycle | Leaving the page while dirty asks first; a draft can be restored after F5; a 409 shows `ui-diff` of the two versions | P1 |
| C7 | Server-side validation | Typing a duplicate code: 1 request after debounce, the `x-ui-unique` error shows under the field; the server still blocks on save | P1 |
| C8 | Upload | A 500 MB file, network dropped midway, on reconnect only the missing chunks are sent | P1 |
| C9 | Import | 100,000 XLSX rows with 1% bad rows: the preview pinpoints each bad cell; the downloadable error report matches | P1 |
| C10 | Catalog coverage | `coverage.md` cross-checks 5 UI kits: 0 empty cells without a reason; every component has a gallery page, its own tests, a11y checker 0 violations, works at 320 px and in RTL | P1 |

### 5.8 Architecture (`architecture.md`)
| # | Capability | Pass/fail test | Level |
|---|---|---|---|
| A1 | Load only what is used | An HTML page with only `<ui-text>`: the network loads only loader + core + `ui-text`, total ≤ 35 KB gzip; adding `<ui-chart-bar>` to the DOM is what triggers loading the chart file | P0 |
| A2 | Speed budget | Every threshold in `architecture.md` section 3.4 is measured in CI; a miss turns the build red | P1 |
| A3 | Shared store | Filter bar + table + chart + export button wired to the same `ui-query`: changing the filter produces exactly **1** list request + 1 aggregate request; 0 lines of wiring code in the screen | P0 |
| A4 | Normalized cache | Editing a customer in a drawer: the table row, the dropdown label and the detail page update in the same frame the response arrives, without waiting for a reload | P0 |
| A5 | Request dedup and cancellation | 2 components with the same query → 1 request; leaving the screen while loading → the request is cancelled (checked with the request-counting mock server) | P0 |
| A6 | Context | A field inside a table cell, a dialog or a tab still registers with the right `ui-form`; changing the locale at the root changes all text, numbers and dates without reloading the page | P0 |
| A7 | Component contract | `custom-elements.json` covers 100% of public attributes/properties/events/commands/CSS variables; lint: 100% of events belong to the standard set in section 4.2 or are listed in the manifest | P1 |
| A8 | No memory leaks | Opening/closing a dialog 100 times, switching screens 50 times: heap grows ≤ 1 MB, 0 detached DOM nodes left, 0 stray listeners | P1 |
| A9 | Three usage levels | Level 1 runs with exactly one script tag; level 2 needs no router; level 3 builds apps R1–R14 | P0 |
| A10 | Form draft copy | Cancelling a form leaves the cache unchanged; if the record changes elsewhere during editing, the draft is kept and a comparison is shown | P0 |
| A11 | App customization points (`architecture.md` 6.7) | Without changing the framework, an app adds its own field (a numeric keypad) that validates and saves like a built-in one, raises touch targets to 48px, sets rows per page to fit its screen, maps a backend's epoch-second times to the schema's ISO strings, and writes one screen by hand with the same data client and components | P0 |

### 5.9 Style
| # | Capability | Pass/fail test | Level |
|---|---|---|---|
| V1 | The app always wins | Unlayered app CSS with single-class specificity can override every framework style; 0 `!important` in `dist/` | P0 |
| V2 | No leakage | A page with its own CSS: embedding kernway-ui changes no pixel outside `ui-*` (screenshot comparison) | P0 |
| V3 | Tokens only | The repo's style lint: 0 hard-coded colors/sizes in component style files; 0 physical properties (`margin-left`…); every selector starts with `.ui-` or `ui-` | P0 |
| V4 | Shared patterns | Changing `--ui-control-height` changes the height of 100% of input components equally (measured in tests) | P0 |
| V5 | Brand theme | Changing ≤ 5 semantic variables changes the whole gallery accordingly; every text/background pair meets WCAG AA 4.5:1 contrast in all 3 themes (checked automatically on tokens) | P1 |
| V6 | Theme and density per region | A `data-ui-theme="dark"` + `compact` region inside a light page renders correctly without affecting the rest | P1 |
| V7 | Per-component style loading | A page with only `ui-text`: table/chart CSS is not loaded; 1,000 `ui-text` on a page share just 1 stylesheet | P0 |
| V8 | Screenshot comparison | Every component × (light, dark, high contrast) × (3 densities) × (LTR, RTL) has a baseline image; differences beyond the threshold turn the build red | P1 |
| V9 | CSS budget | `ui.css` ≤ 8 KB gzip; an ordinary component's own styles ≤ 3 KB gzip | P1 |
| V10 | Headless | `kernway-ui/headless` loads no CSS at all yet passes all behavior and a11y tests | P1 |

### 5.10 Responsive
Measured at 7 widths: 320, 375, 768, 1024, 1440, 1920, 2560 px; plus a phone in landscape at 667 × 375.

| # | Capability | Pass/fail test | Level |
|---|---|---|---|
| RS1 | No breakage at any width | Every gallery page and R1–R14 at all 7 widths: no horizontal page scrolling (except inside a table in `scroll` mode), no clipped or overlapping text/buttons (in-page checker measures element boxes) | P0 |
| RS2 | Adapts to its container | The same `ui-table` placed in a 360 px frame and a 1440 px frame on the **same page**: the narrow frame becomes a card layout, the wide frame is a table | P0 |
| RS3 | Touch | In `pointer: coarse` mode: every touch target ≥ 44 × 44 px; no function is available only on mouse hover | P0 |
| RS4 | Layout changes match table 8.4 | Every row of table 8.4 in `architecture.md` has its own test at narrow and wide widths | P1 |
| RS5 | Zoom and large text | 400% zoom at 1280 px (equivalent to 320 px) remains fully usable; a 200% root font size does not clip text | P1 |
| RS6 | Virtual keyboard, notch | The input being edited in a bottom sheet stays visible when the virtual keyboard opens; content does not sit under the notch (checked on a real device or Chrome's emulation) | P1 |
| RS7 | Print | Detail pages and tables print to portrait A4 without losing important columns, repeating the table header | P1 |

**Scoring rule:** a P0 failure blocks release 0.1; a P1 failure (including sections 5.6–5.10) blocks the 1.0 label. U1–U4 are the final gate:
if the checklist passes but the reference apps still cannot be built, the checklist is incomplete and must be extended.

Out of scope for 1.0 (not UI components): SSR, native mobile apps, XPath-style view inheritance, validators
for languages other than JS (only `conformance/` is provided so others can build their own).

## 6. Risks

| Risk | Early warning sign | Response |
|---|---|---|
| DSL bloat | AND/OR needed in schemas | S6 blocks it with tests; move to named functions |
| Designing around self-made examples, lacking realism | R1–R6 pass easily but real apps still get stuck | Take R1–R6 from the standard screens in prior-art, not from what is easy to build |
| Scope too large for 1 person | > 20% late after W1 | Each wave is releasable on its own; revisit decision 7 (allow external libraries for heavy components) or add people for W3 |
| Hand-written `ui-rich-text` (contenteditable differs between browsers, pasting from Word) | Cursor bugs, lost formatting | Own document model + use contenteditable only as the input layer; a test suite for pasting from Word/Google Docs/web pages |
| Calendar and Gantt (drag and drop, time zones, recurring events) | Wrong times around daylight saving transitions | Test in 3 time zones as in C4; share the date/time core with `ui-date-range` |
| Hand-written renderer is slow | Q3 red | Measure right away in W1 |
| Virtual table jitters when row heights vary (expanded rows, wrapped text) | T1/T3 red | Measure each row's real height, cache by `rowKey`; prototype `ui-virtual-list` early in W1 |
| Backend cannot meet block speed at large offsets | Mock server passes but the real backend is slow | Contract section 2.1 states the thresholds + the keyset approach; the contract test suite (D5) also measures timing |
| Hand-written XLSX violates the standard | Excel reports the file as corrupt | Reopen test with an XLSX reader written just for tests + manual open checks in Excel and LibreOffice |
