# kernway-ui — working rules

kernway-ui = a **standalone**, modular TypeScript UI framework that builds screens (forms, tables,
screen templates) from JSON schema. It is tied to no backend, server language or DB: a backend only
has to meet the contract in `docs/spec/backend-contract.md`.

## Status
**Design settled, W1 under way.** Read in this order:
1. `docs/research/prior-art.md`: prior art (Odoo, Frappe, SAP Fiori, Salesforce, JSON Forms, RJSF,
   Formily, server-driven UI), lessons, section 3 = agreed points + open decisions.
2. `docs/spec/architecture.md`: **what kernway-ui wants**: priorities, speed, the 5 channels components
   talk through, data flow, how apps are built, the style system. Every design must match this file.
3. `docs/plan/roadmap.md`: work to do, timing, acceptance table.
4. `docs/spec/components.md`: catalogue of all components (~120), the `ui-table` spec, form behaviour
   (dependent dropdowns, `*When`), dates and times, import.
5. `docs/spec/backend-contract.md`: what the API, server and DB need.
6. `docs/plan/dev-test.md`: dev/test with kernway studio ultimate tools (flows, .http, debug, coverage, Reins).

Every decision in prior-art section 3.3 is settled (2026-12-03); work follows the roadmap from W1.

## Rules
- Reply to the user in **Vietnamese**; code, comments and docs in English.
- **No Vietnamese anywhere in the repo**: docs, comments, i18n messages (the framework ships English
  only; apps add locales with `addMessages`), sample data, tests, fixtures.
- Commit with the repo's identity (tacpham). **Do NOT** add `Co-Authored-By: Claude`, `Claude-Session`,
  or "Generated with Claude Code" to commits/PRs.
- The repo is public on GitHub (`tacpham/kernway-ui`, PolyForm Noncommercial 1.0.0, see `LICENSE`):
  push only when the user says so; never put secrets, app names or private data in it.
- Docs and code **mention no specific app or backend**; server needs are written as the contract.
- **TypeScript only.** 0 runtime dependencies; the only dev dependency is `typescript`. No SCSS, no
  bundler, no test library: use `tsc`, `node --test`, and the APIs built into Node and the browser.
- **Responsive:** every component works from 320 px to 4K screens, touch and mouse
  (`docs/spec/architecture.md` section 8); components size to their container (`@container`), not the viewport.
- Output must be plain JS modules (ESM) usable **without a bundler**.
- Agreed rules: plain JSON schema; custom rules called by name; the engine validates both schema and
  data; the server re-checks with the same schema; heavily interactive screens are not forced into schema.

## Dev/test with kernway studio ultimate
- Before a commit run the flow `flows/dev-check.flow.yaml`; if a step fails, fix it and rerun from that step (`flow_run_file` + `from`).
- Backend contract: when `docs/spec/backend-contract.md` changes, change `api/contract.http` too (and vice versa); check with `http_requests`, `flow_outline`.
- New component: add it to `flows/data/gallery-pages.json`.
- DOM-free logic must be debuggable with the Node configuration in `.kernway/launch.json`.
- The browser is driven only through Reins. When Reins or kernway lacks something, upgrade them
  (`docs/plan/dev-test.md` section 6) instead of pulling in an outside library.

## Naming: the `ui-` prefix
Everything the framework exposes carries the `ui` prefix, to stay generic and not clash with app names:

| Kind | Convention | Example |
|---|---|---|
| Custom element | `ui-*` | `<ui-form>`, `<ui-table>`, `<ui-select>`, `<ui-page-list>` |
| Widget (name in schema → element) | short name → `ui-<name>` | `"widget": "money"` → `<ui-money>` |
| CSS class | `ui-*` | `.ui-field`, `.ui-field--error` |
| CSS variable (theme token) | `--ui-*` | `--ui-color-primary`, `--ui-space-2` |
| DOM event | `ui-*` | `ui-change`, `ui-submit`, `ui-unauthorized` |
| Data attribute | `data-ui-*` | `data-ui-path="/email"` |
| Schema extension keyword | `x-ui-*` | `x-ui-validate`, `x-ui-sortable`, `x-ui-filterable` |
| Framework i18n key | `ui.*` | `ui.form.save`, `ui.error.required` |
| Public TS type / interface | `Ui*` | `UiSchema`, `UiAdapter`, `UiError` |
| Endpoint the framework defines | `/ui-*` | `GET /ui-schemas/{name}` |

## Style rules (details: `docs/spec/architecture.md` section 7)
- All framework CSS lives in `@layer ui.*`; no `!important`; no styles outside `ui-*` elements.
- Colours, sizes and spacing come only from `--ui-*` tokens; no raw values in component styles.
- Use logical properties (`margin-inline-start`…), not `left/right`.
- Style states through ARIA/native attributes (`[aria-invalid]`, `:disabled`), not state classes.
- Anything used by ≥ 2 components goes into a shared pattern (`control`, `surface`, `list-item`, `field-frame`, `focus-ring`, `motion`).
