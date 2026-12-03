# Schema-defined UI — prior art & lessons

> Notes 2026-12-02, groundwork for designing **kernway-ui**: a standalone (modular) TypeScript UI framework
> that generates screens from schemas. Design direction under discussion: section 3.
> Source: Claude's general knowledge, **not yet verified system by system against official documentation** — verify before
> relying on a specific detail.

## 1. Groups of systems that have done this

### 1.1 First-generation business tools (1980s–2000s)
| System | Main idea |
|---|---|
| Oracle Forms | Forms declared over tables/data blocks, runtime renders + does CRUD automatically |
| PowerBuilder (DataWindow) | One object binding a query + its presentation (grid/form/report) |
| MS Access | Forms/reports generated from tables, wizards |
| Delphi (.dfm files) | Screens declared as files, components bound to datasets |

→ Origin of the idea "screen = declaration over data".

### 1.2 Metadata-driven enterprise systems
| System | Main idea | Worth learning |
|---|---|---|
| **Odoo** (ERP, with POS) | Python model + XML views (form / list / kanban / search) | Multiple view types on the same model; view inheritance/override via XPath |
| **Frappe / ERPNext** | Each data type is one JSON "DocType" file (fields, types, required, permissions) → generates **DB table + REST API + form + list + validation** | **Single source of truth** for every layer — closest to our idea |
| **SAP Fiori elements** | Backend attaches annotations to the model (OData) → frontend generates List Report / Object Page | Annotations live on the model, standardized UI floorplans |
| **Salesforce** | Page layouts are metadata, admins drag and drop; custom code via Lightning Web Components | Layouts editable without deploying; clear code escape hatch |
| **Microsoft Dynamics / Power Apps (model-driven)** | Forms, views, business rules are metadata on Dataverse | Simple declarative business rules, plugin code for complex ones |
| **Django admin** | Generates admin screens from Python models | Good defaults, customized gradually via ModelAdmin classes |
| **Laravel Filament** | PHP Resource classes declare form/table | Declared in code (fluent API) instead of JSON |
| **react-admin** | React components declare List/Edit/Create over a data provider | Data provider separated from UI |

### 1.3 Web form libraries using JSON Schema
| Library | Main idea |
|---|---|
| **react-jsonschema-form (RJSF)** | JSON Schema (data) + `uiSchema` (rendering) → form |
| **JSON Forms** (EclipseSource) | Clear separation of **data schema** (JSON Schema) and **UI schema** (layout: VerticalLayout, Group, Control…); renderers pluggable per framework |
| **Formily** (Alibaba) | Schema + "reactions" (fields depending on fields) — powerful, but the embedded expression language is hard to debug |
| **Form.io** | Drag-and-drop form builder, JSON schema, has its own server |
| **SurveyJS** | Surveys/forms from JSON, has an expression language |

### 1.4 Server-driven UI (mobile)
| System | Main idea |
|---|---|
| Airbnb (Ghost Platform), Lyft, DoorDash | Server sends screen layouts as JSON to the app; UI changes without an app release. Client keeps a fixed component set, server only composes |

## 2. Lessons paid for by others

1. **Separate the 2 schemas.** *Data schema* (types, required, limits — shared with the backend) ≠ *UI schema* (order, grouping, column count, widget). Merging them makes them very hard to split later (JSON Forms and RJSF both separate them).
2. **Use standard JSON Schema instead of inventing keywords.** `required`, `minimum`, `maximum`, `minLength`, `maxLength`, `pattern`, `enum`, `format` already exist; custom parts use the `x-ui-` prefix. Documentation + validators on both ends come for free.
3. **Single source of truth.** Frappe/Odoo/Django succeed because the data definition drives DB + API + validation + UI. Three separate definitions → drift. kernway-ui does not own the DB, but its schema must be the only contract between client and server (`docs/spec/backend-contract.md`).
4. **Always have a code escape hatch.** Metadata covers ~80% of CRUD screens; the remaining 20% (calendars, checkout, interactive screens) need custom code — Odoo widgets, Salesforce LWC, Frappe custom pages.
5. **Biggest trap: the DSL grows into a programming language.** "required" → "show B when A = x" → "compute C from A, B" → nested conditions → embedded expression language (Odoo `attrs`/domain, Formily reactions, SurveyJS expressions) harder to debug than plain code. **Set a ceiling from the start:** complex logic = call a function registered by name.
6. **Validate on both ends.** Client validation is only UX; the server must recheck the same rules (ideally the same schema).
7. **View inheritance/override** (Odoo XPath) lets each tenant/customer customize without forking — but makes debugging hard; a tool to view the "final view" after merging is needed.
8. **Server-driven UI** allows changing screens without deploying the client, but the client must stay compatible with schema versions (versioning).

## 3. kernway-ui design direction (under discussion — no code yet)

### 3.1 Agreed
- **Standalone framework `kernway-ui`**: not tied to any backend, server language or DB. The backend only needs to meet the contract in `docs/spec/backend-contract.md` (API, errors, validation, DB).
- Everything public carries the `ui` prefix (element `ui-*`, CSS `--ui-*`, events `ui-*`, keyword `x-ui-*`, types `Ui*`); full table in `CLAUDE.md`.
- Schemas are **plain JSON**; custom rules are **called by name** (`"x-ui-validate": "phone"`) → a function registered in the engine, no functions stuffed into the schema.
- The engine **validates at 2 levels**:
  1. The schema itself, before rendering: unknown/misspelled keywords, nonexistent `type`, duplicate `name`, missing label, i18n key missing in one locale, unregistered validator. The same function runs in tests/CLI for every schema.
  2. User-entered data against the schema (`required`, `minimum`, `maximum`, `minLength`, `maxLength`, `pattern`, `enum`, `format`, `x-ui-validate`); errors show under the field; Save is enabled only when **dirty + valid**.
- **The server rechecks with the same schema** (client validation is only UX).
- Schemas generate CRUD screens; heavily interactive screens (calendar, kanban, point of sale…) are composed by the app itself, but the framework provides **every** component for them (`docs/spec/components.md`).

### 3.2 Modules (initial proposal)
| Module | Purpose | Depends on |
|---|---|---|
| `schema` | TS types for the data schema (JSON Schema subset + `x-`) and UI schema; meta-validator + data validator | no DOM (runs in browser + Node) |
| `reactive` | signal / effect / computed | — |
| `form` | values, dirty, errors, touched; Save = dirty && valid | schema, reactive |
| `data` | `UiAdapter` (list/get/create/update/remove/action, server-side pagination/sorting/filtering) in the style of react-admin; REST + in-memory adapters | — |
| `widgets` | inputs registered by name → element `ui-<name>`: `ui-text`, `ui-money`, `ui-percent`, `ui-date`, `ui-select`, `ui-chips`, `ui-search`… | reactive, theme |
| `renderer` | reads the UI schema → looks up widgets → renders DOM | widgets, form |
| `table` | server-paginated table, column picker, standard empty state | data, widgets |
| `floorplans` | screen templates: list, list + detail, multi-tab form (SAP Fiori style) | renderer, table |
| `i18n`, `theme` | dictionaries (missing-key checks), color/font-size tokens | — |
| `lint` / `testing` | CLI that checks every schema; test-writing helpers | schema |

### 3.3 Open decisions
1. ~~Standalone product or tied to one app~~ → **standalone framework**.
2. ~~TypeScript vs no-build~~ → **plain TypeScript**, `tsc` builds to ESM + `.d.ts`; apps stay no-build.
3. ~~What to write schemas in~~ → **plain JSON** + `defineScreen()` in TS for type hints.
4. ~~Rendering technology~~ → **hand-written Web Components + signals**.
5. ~~Source of truth~~ → **the kernway-ui JSON schema is the contract**; generating DB/models from it or the other way round is the backend's job.
6. ~~DSL ceiling~~ → **`$field` references + `*When` with a single comparison**; everything else calls functions by name (`components.md` section 3.2).
7. ~~Heavy components~~ → **write them all ourselves**.
8. ~~Shadow DOM or light DOM~~ → **light DOM** (`architecture.md` section 3.1).
9. ~~What to write styles in~~ → **plain CSS**, no SCSS; tokens and file bundling via a TS script (`architecture.md` section 7).
10. ~~Browser testing~~ → **Reins + kernway flows** drive Chrome; no other driver written or added. The a11y checker is written in TS and runs inside the gallery page (`docs/plan/dev-test.md`).

**All decided on 2026-12-03.** General principle: TypeScript only, 0 external libraries, including during development (the only dev dependency: `typescript`).
