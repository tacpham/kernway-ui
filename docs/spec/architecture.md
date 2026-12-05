# What kernway-ui wants: guiding architecture

> Draft 2026-12-02. This file is the "guiding compass": every component and every later decision must match
> it. The component catalog is in `components.md`; the server contract is in `backend-contract.md`.

## 1. In one sentence

**kernway-ui lets you build business apps as fast as writing a schema, runs as fast as hand-written code, and its
pieces fit together without hand-wired glue.**

## 2. Priority order when trade-offs are needed

| # | Priority | Meaning |
|---|---|---|
| 1 | **Correct data** | Never lose data being entered, never show old data as new data, never send the wrong type (money, dates, time zones) |
| 2 | **Fast** | Users never wait on the UI; every interaction has a time budget (section 3) |
| 3 | **Predictable** | A dev reading the schema or HTML knows how the screen behaves; no hidden "magic" |
| 4 | **Little app code** | Whatever repeats across apps, the framework does |
| 5 | **Customizable** | Every layer can be replaced: widget, adapter, theme, text, function |

When two priorities conflict, the lower number wins. Example: a cache makes a table show faster but may
show old data. In that case still show it, but mark it "updating" and reload in the background (1 beats 2,
but 2 is preserved).

## 3. Speed

### 3.1 Rendering
- **No virtual DOM.** Each signal is bound directly to the exact DOM node that uses it. Changing a field's value
  updates only that field's node, without re-rendering the whole form or the whole table.
- **Batched updates.** Multiple signal changes within the same tick lead to a single DOM write. DOM writes are
  batched into `requestAnimationFrame`. Size reads (measuring rows of a virtual table) are kept separate from writes, to avoid
  layout thrashing (the browser being forced to recompute layout many times in a row).
- **Light DOM, no Shadow DOM** (proposed, decision no. 8 in the roadmap):
  - A 100-row × 10-column table where each cell has a shadow root is too heavy.
  - `aria-describedby` cannot point across a shadow root.
  - Instead: styles live in `@layer ui` with `ui-`-prefixed classes, easy for the app to override; fields take part
    in the native `<form>` via `ElementInternals`.

### 3.2 Load only what is in use
- Each component is a separate ESM file.
- `kernway-ui/loader.js` (≤ 3 KB gzip) watches the DOM. Only when it first meets a `ui-*` tag does it load that
  component's file. The app does not have to import each component.
- Heavy code (XLSX, charts, text editing, calendar) loads only when a tag uses it.
- A `preload` can be declared for a screen about to open (e.g. when hovering over a link).

### 3.3 Do not block the main thread
- Heavy work runs in a Web Worker:
  - reading/writing XLSX, CSV files;
  - validating 100,000 rows on import;
  - computing paths for charts with many points;
  - filtering/sorting large local data.
- Long work on the main thread is split into chunks to yield to the browser (`scheduler.yield` if available,
  otherwise `setTimeout`).

### 3.4 Budgets (measured in CI; a miss turns the build red)
| Metric | Threshold |
|---|---|
| Loader | ≤ 3 KB gzip |
| Core (reactive + form + data client + renderer) | ≤ 25 KB gzip |
| A regular component | ≤ 8 KB gzip; heavy components state their own budget |
| Typing one character into a field → shown on screen | ≤ 16 ms |
| INP (interaction response latency) p75 on the reference app, 4× CPU slowdown | ≤ 100 ms |
| Open dialog/drawer → fully rendered | ≤ 50 ms |
| Open/close a dialog 100 times | Heap grows ≤ 1 MB, 0 DOM nodes left behind |

## 4. Components talking to each other

There are **5 channels**, each with one job. There is no global event bus, because an event bus means nobody knows who
is listening to whom.

| Channel | Direction | Use when | Example |
|---|---|---|---|
| 1. Properties | Parent → child | Passing data/configuration in | `<ui-select .options=${list} placeholder="Select a region">` |
| 2. `ui-*` events | Child → parent | Reporting what just happened | `ui-change`, `ui-action` |
| 3. Context | Ancestor → all descendants | Things the whole tree needs, without passing through every level | form, locale, time zone, theme, role, adapter |
| 4. Shared store | Peer to peer | Several components without a common parent need the same state | Filter bar + table + chart + export button on the same query |
| 5. Commands | Anyone → one component | Asking a component to do something | `form.submit()`, `<ui-button command="reload" for="orders-table">` |

### 4.1 Properties
- **Attributes** (strings, writable in HTML) for simple values. **Properties** for objects and arrays.
- A data source passed as a property is never modified by the component itself. If the component wants a change, it emits an event,
  and the parent decides (one-way flow).

### 4.2 Events: the standard name set
Every component uses the shared name set below. All events are `bubbles` and `composed`; `detail` is TS-typed.

| Event | When | `detail` |
|---|---|---|
| `ui-input` | Value changes on each step (while typing, while dragging) | `{ value }` |
| `ui-change` | Value is committed (leaving the field, selection done) | `{ value, oldValue }` |
| `ui-before-change` | Before committing; call `preventDefault()` to block | `{ value, oldValue }` |
| `ui-select` | Selection changes (row, item, date) | `{ selection }` |
| `ui-action` | An action is clicked (`⋯` menu, bulk button) | `{ name, target }` |
| `ui-open`, `ui-close` | Open/close (dialog, dropdown, expanded row) | `{ reason }` |
| `ui-submit`, `ui-invalid` | Form submitted / invalid | `{ data }` / `{ errors }` |
| `ui-load-start`, `ui-load-end`, `ui-error` | Data loading lifecycle | `{ query }` / `{ error }` |

A new component may define a new event name only when the set above cannot express it, and that name must be recorded in the
manifest (section 6.4).

### 4.3 Context
- Protocol: a child emits a `ui-context-request` event with a key (e.g. `form`, `locale`). The nearest ancestor
  that has that key answers with a signal. When the value changes every child receives it, without re-rendering the whole tree.
- A field inside a `ui-form` finds and registers with that form by itself, even when nested deep in a tab, group,
  dialog or table cell. No need to pass `form` through every level.
- `<ui-context locale="en-US" timezone="America/New_York" .roles=${roles} .adapter=${api}>` is placed at the app
  root; placing another one in the middle of the tree overrides it for that branch.

### 4.4 Shared store
Example of a report screen: a filter bar, table, chart and export button all connected to one named query:

```html
<ui-query id="orders" resource="orders" sort="-createdAt"></ui-query>

<ui-filter-bar query="orders" fields="status,createdAt,total"></ui-filter-bar>
<ui-chart-bar  query="orders" x="createdAt:month" y="total:sum"></ui-chart-bar>
<ui-table      query="orders" schema="orders"></ui-table>
<ui-button     command="export" for="orders">Export</ui-button>
```

- Changing the filter updates the table and the chart together. No wiring code at all.
- The store holds only **query state** (filter, sort, selection, page). The actual data lives in the data
  client (section 5), so two components on the same query make only **one** request.
- A store is named, lives for the lifetime of the screen, and disposes itself when the screen is left.

### 4.5 Commands
- Each component publishes its command list in the manifest: `ui-form` has `submit`, `reset`, `validate`;
  `ui-table` has `reload`, `export`, `clearSelection`; `ui-dialog` has `open`, `close`.
- Commands are invoked via a JS method, or declared in HTML: `command` + `for`.
- No component may poke into the internal DOM of another component.

## 5. How data flows

```
 Server ──HTTP──> UiAdapter ──> UiDataClient (cache) ──signal──> component
                  (transport)    │ key: resource + query / resource + id
                                 │ dedupe identical requests, cancel stale requests
                                 │ refresh after writes, on realtime events
                                 └─< mutation (create/update/delete) <── form, table, command
```

### 5.1 Layers
| Layer | Job | Does not |
|---|---|---|
| `UiAdapter` | Talks to the server, converts request/response shapes, throws `UiError` | No caching, no knowledge of components |
| `UiDataClient` | Cache, request deduping, refresh, optimistic updates, request cancellation | No knowledge of HTTP |
| `UiQuery` / `UiRecordRef` | Signals that components read: `data`, `status`, `error`, `isStale` | Never calls the server itself |
| Component | Shows data, emits events, calls mutations | Never calls `fetch` directly |

### 5.2 Rules
- **Cache normalized by `id`.**
  - Lists hold lists of ids; records live in one place.
  - Editing a customer in a drawer changes that customer's row in the table, in the dropdown, and on the detail
    page immediately, without waiting for a reload.
- **Dedupe identical requests.** When two components ask for the same thing at the same time, only one request goes out.
- **Show immediately, refresh in the background.**
  - If data is in the cache, show it immediately, marked "updating" when the data is older than `staleTime`.
  - When the server responds, swap it in.
- **After a write:**
  - The record is replaced with the data the server returns.
  - Every list of the same resource is marked stale and reloaded in the background if it is on screen.
- **Optimistic updates** (optional per action, e.g. toggles, dragging a kanban card): change the screen first; on error
  revert and report the error. `client.patch(resource, record, change, { optimistic: true })`: every cached read holding
  the record shows the change at once (no request); a failed write puts the old rows back and throws.
- **Every request is tied to the component lifecycle.** When the component leaves the DOM, or the query changes, the in-flight
  request is cancelled.
- **Data types are converted only at the boundary.**
  - The adapter converts JSON into correctly typed values and back: money is an integer, a date is a `YYYY-MM-DD` string,
    a date-time is UTC.
  - Inside the framework there are only correctly typed values; no component parses date strings itself.
- **Large data moves in chunks** (virtual table, import, export); never hold a million records in
  memory.

### 5.3 Data in a form
```
record (cache) ──copy──> form draft ──signal per path──> widget
                         │                                  │
                         └── validate (schema) <──ui-input──┘
submit: send draft → mutation → cache updated → form no longer dirty
```
- A form works on a **draft**, never editing the cache directly. Cancel discards the draft; the original data is unchanged.
- Each field is a signal per path (`/lines/2/qty`), so a change in one field does not re-render another.
- If a record is edited by someone else while I am editing it (known via realtime or 409): keep my draft and
  show a comparison of the two versions; never overwrite silently.

## 6. Building applications

### 6.1 Three levels of use; pick any
| Level | Use when | Needs |
|---|---|---|
| 1. Individual components | Adding a few date fields or tables to an existing page | One `<script type="module" src=".../loader.js">` tag, then write `<ui-date-range>` |
| 2. Screens from schema | CRUD screens | `<ui-page schema="orders">` + adapter |
| 3. Full app | New app | `createUiApp(...)`: app shell, router, role-based menu, screens, login (via app hooks) |

Level 1 does not require level 2; level 2 does not require level 3.

### 6.2 What a level-3 app looks like

```ts
import { createUiApp, restAdapter } from "kernway-ui";
import orders from "./schemas/orders.json" with { type: "json" };
import customers from "./schemas/customers.json" with { type: "json" };
import { lineTotal, uniqueCode } from "./functions.js";

createUiApp({
  mount: "#app",
  adapter: restAdapter({ baseUrl: "/api", headers: () => ({ Authorization: `Bearer ${token()}` }) }),
  context: { locale: "en-US", timezone: "America/New_York", roles: () => session.roles },
  schemas: [orders, customers],
  functions: { lineTotal, uniqueCode },          // functions called by name from the schema
  routes: [
    { path: "/orders",     screen: "orders" },   // list + detail + form generated automatically
    { path: "/pos",        load: () => import("./screens/pos.js") }, // hand-written screen
  ],
  menu: [{ label: "Orders", path: "/orders", icon: "cart" }],
  onUnauthorized: () => location.assign("/login"),
});
```

Suggested app structure:
```
app/
  schemas/*.json      # one file per resource: data + ui
  functions.ts        # validators, computes, renderers by name
  screens/*.ts        # hand-written screens (escape hatch)
  locales/{en,fr}.json
  main.ts
```

### 6.3 Registering extensions: a single entry point
```ts
ui.register.widget("tax-code", TaxCodeInput);    // usage: "widget": "tax-code" → <ui-tax-code>
ui.register.validator("phoneNumber", fn);
ui.register.fn("lineTotal", fn);
ui.register.exporter("xml", fn);
ui.register.icon("cart", svg);
ui.register.renderer("orderSummary", fn);        // expanded-row content, custom table cells
```
If a schema uses a name that has not been registered, `lint` reports an error before running.

### 6.4 Every component has a public "contract"
Each component automatically generates an entry in `custom-elements.json` (the Web Components manifest standard),
recording in full: attributes, properties, events, commands, slots, `--ui-*` CSS variables. From that we get:
- IDE suggestions and type checking for both HTML and TS;
- auto-generated documentation pages and gallery;
- lint that detects wrong event/attribute names.

### 6.5 Testing an app
```ts
import { formHarness, mountScreen, memoryAdapter } from "kernway-ui/testing";

// In Node (node --test): the form state of a schema, no DOM.
const f = formHarness(orderSchema, { value: { lines: [] }, registry });
f.set("/customer", 5);
await f.submit();
f.expectError("/lines", "minItems");

// In a browser page: a real <ui-form>, driven like a person (fill, choose, check, press "Next").
const s = await mountScreen(orderSchema, { adapter: memoryAdapter(seed) });
await s.field("/customer").choose("Ann");
await s.submit();
s.expectError("/lines", "minItems");
s.unmount();
```
`expect*` throw a plain `Error` naming the path and the errors found, so any test runner works.
Importing `kernway-ui/testing` in Node is safe: `mountScreen` loads the components when it is called.

### 6.7 Customization points: the app decides, the framework leaves room
kernway-ui ships generic behavior. Needs that belong to one kind of app (a till with large touch
keys, a backend that stores times as epoch seconds) are met by the app through these points, not
by special cases in the framework.

| Need | Point | Example |
|---|---|---|
| A field of its own (numeric keypad, phone input, barcode scan) | `kernway-ui/dom`: `UiFieldElement` + `registerWidget` | below |
| What an expanded table row shows (a chart, lines with stock levels) | `kernway-ui/dom`: `registerRowRenderer`; schema `"expand": { "type": name }` | components.md 2.6 |
| Larger touch targets | `--ui-touch-target` token (44px default) | `:root { --ui-touch-target: 3rem; }` |
| Touch sizing on a panel that reports a fine pointer | `data-ui-input="touch"` on any element | `<html data-ui-input="touch">` |
| Rows per page that fit the screen | `ui-table` property `pageSize` (over `x-ui-table.pageSize`) | `table.pageSize = Math.floor(free / rowHeight)` |
| Backend data in another shape | `mapAdapter(adapter, { read, write, filter })` | epoch seconds ↔ ISO strings |
| A screen the schema does not fit | a hand-written screen (escape hatch) using the same parts | below |
| Look | tokens, then the tiers of 7.8 | |
| Messages, other languages | `addMessages(locale, dict)`, any time: elements already on the page relabel; an element of its own marks fixed labels with `localize(node, key)` | `localize(button, "app.print", null, this)` |

A field of its own binds to the form like a built-in one (value, validation, readonly, errors):
```ts
import { registerWidget, UiFieldElement, el } from "kernway-ui/dom";

class Keypad extends UiFieldElement {
  #pad!: HTMLElement;
  protected get control() { return this.#pad; }
  protected build() {
    this.#pad = el("div", { class: "app-keypad" });
    for (const k of "1234567890") {
      const b = el("button", { type: "button" }, k);
      b.onclick = () => this.commit(Number(`${this.field?.value.peek() ?? ""}${k}`));
      this.#pad.append(b);
    }
    this.frame(this.#pad);
  }
  protected show(value: unknown) { /* show the value */ }
  protected lock(locked: boolean) { this.#pad.querySelectorAll("button").forEach((b) => (b.disabled = locked)); }
}
customElements.define("app-keypad", Keypad);
registerWidget("keypad", "app-keypad");   // schema: { "type": "integer", "widget": "keypad" }
```

A hand-written screen uses the same data client, form and components, so caching, validation and
look stay shared; only the layout and the flow are the app's:
```ts
import { UiDataClient, createForm } from "kernway-ui";

export function checkoutScreen(root: HTMLElement, data: UiDataClient) {
  const form = createForm(cartSchema, { value: { lines: [] } });
  const products = document.createElement("ui-table");
  products.schema = productSchema;
  products.data = data;
  products.addEventListener("ui-row-open", (e) => { e.preventDefault(); addLine(form, e.detail.row); });
  root.append(products /* , the app's own cart and pay buttons */);
}
```

### 6.6 When something goes wrong
- Schema errors: reported at lint/startup, pointing to the file + JSON path + a fix suggestion ("`widgt` does not
  exist, did you mean `widget`?").
- Runtime errors: messages with a code (`UI1042`) + a documentation link; errors are never swallowed silently.
- `ui-devtools` can show: the final schema, form state, data client cache, stores, in-flight
  requests.

## 7. Style: shared and component-specific CSS

### 7.1 Principles
- **Plain CSS, no SCSS, no CSS tooling at all.**
  - Modern browsers already have CSS nesting, `@layer`, `@container`, `color-mix()`,
    `clamp()`, `:has()`. What used to need SCSS can now be done in native CSS.
  - Repetitive parts (generating tokens, bundling files) are handled by the repo's **TypeScript** scripts at build time.
  - Everything an app may want to change (colors, sizes, spacing, radius, density, theme) is a `--ui-*` CSS variable.
    So an app changes its look **without a build**.
- **The app always wins without `!important`.**
  - All framework CSS lives in `@layer ui`.
  - App CSS is not placed in any layer, so it automatically beats everything in `@layer ui`, regardless of specificity.
- **Low specificity.** Framework selectors are wrapped in `:where()` where possible, at most equivalent to one class.
- **Style state follows ARIA and native attributes**, not custom classes: `[aria-invalid="true"]`,
  `[aria-expanded]`, `[aria-selected]`, `:disabled`, `[aria-busy]`. Style and accessibility therefore cannot
  drift apart: if it shows red, the screen reader also knows it is an error.
- **Only logical properties** (`margin-inline-start`, `padding-block`, `inset-inline-end`) so RTL works
  without separate CSS.
- **Components size themselves to where they are placed** (`@container`), not to the whole screen. For example a table
  in a narrow drawer switches to card layout even on a wide screen.

### 7.2 Layer order
```css
@layer ui.reset, ui.tokens, ui.base, ui.shared, ui.components, ui.utilities;
```
| Layer | Contains |
|---|---|
| `ui.reset` | Minimal reset, **scoped only to** `ui-*` elements (does not touch app CSS) |
| `ui.tokens` | `--ui-*` variable declarations for light, dark, high-contrast themes, density |
| `ui.base` | Typography, focus ring, reduced motion (`prefers-reduced-motion`), `forced-colors` |
| `ui.shared` | Shared "patterns" (section 7.4) |
| `ui.components` | Per-component styles |
| `ui.utilities` | Small utilities: `ui-visually-hidden`, `ui-stack`, `ui-truncate` |

### 7.3 Three-tier tokens
| Tier | Example | Who changes it |
|---|---|---|
| Primitive | `--ui-blue-600`, `--ui-space-4`, `--ui-radius-2`, `--ui-font-size-3`, `--ui-shadow-2` | Rarely changed |
| Semantic | `--ui-color-primary`, `--ui-color-danger`, `--ui-surface`, `--ui-text`, `--ui-text-muted`, `--ui-border`, `--ui-focus-ring`, `--ui-control-height`, `--ui-z-overlay` | The app changes them for a brand theme (usually 5–10 variables) |
| Component | `--ui-button-bg`, `--ui-table-row-height`, `--ui-dialog-width`, `--ui-chart-1…12` | The app changes them for one component type or one spot |

- Component tokens point to semantic tokens by default, e.g. `--ui-button-bg: var(--ui-color-primary)`.
- Hover/active/light colors are **derived** using `color-mix(in oklch, …)`. Change one primary color and the whole
  shade set follows.
- Colour roles come from `src/theme/palette.ts` (section 7.10). Other tokens:
  single source `tokens/*.json` in the W3C Design Tokens format. A TS script generates at build time:
  - CSS variables;
  - TS types;
  - chart palettes (JS needs to read colors);
  - a token documentation page.

### 7.4 Shared: "patterns" that many components wear
| Pattern (class `ui-<pattern>` + the pattern's own variables) | Used by | Includes |
|---|---|---|
| `control` | `ui-text`, `ui-number`, `ui-select`, `ui-date`, `ui-money`, `ui-search`… | Density-based height, border, padding, prefix/suffix, hover/focus/invalid/disabled/readonly states |
| `surface` | `ui-card`, `ui-dialog`, `ui-drawer`, `ui-popover`, `ui-menu`, dropdown | Background, border, radius, elevation (shadow), `z-index` scale |
| `list-item` | Menu items, select options, tree nodes, listbox rows | Height, touch target, hover/selected/focused/disabled states, icon + text + shortcut |
| `field-frame` | Every field in a form | Label, required marker, hint, error, label-left/label-top layout |
| `focus-ring` | Everything focusable | A single focus outline style, shown only for keyboard use (`:focus-visible`) |
| `motion` | Dialog, drawer, toast, row expansion | Shared duration + easing curve, disabled when the user chooses reduced motion |

As a result 20 kinds of input look and behave exactly alike. Fix the `control` pattern once and all 20 change together.

### 7.5 Per-component
- Each component has its own style file, next to its code:
  `src/components/table/ui-table.ts` + `ui-table.css`.
- The component file contains only that component's **layout and own tokens**. Colors, sizes, spacing come from tokens;
  writing `#fff` or `13px` directly is not allowed (lint blocks it).
- Class names follow prefixed BEM: `.ui-table`, `.ui-table__cell`, `.ui-table--dense`.
- **Public classes are part of the API:**
  - Classes the app is allowed to target are recorded in the manifest (`architecture.md` section 6.4) and kept stable under semver.
  - Classes not in the manifest are internal and may change at any time.

### 7.6 Loading styles
- `ui.css` (shared: reset + tokens + base + patterns) is loaded once by the loader, ≤ 8 KB gzip.
- **Component styles travel with the component.** At build time, a component's CSS is embedded in its JS file. The first time
  the component is used, the CSS is attached to the page via `document.adoptedStyleSheets`. A component not yet used
  has not loaded its CSS.
- No duplicate `<style>` tags: each style file is attached only once even if the page has 1,000 components of the same type.
- There is also `dist/ui.all.css` for anyone who wants a single CSS file (e.g. static pages, email, printing).

### 7.7 Themes, density, special modes
- **Set the theme on any element**; the subtree follows that theme:
  - `data-ui-theme="light|dark|high-contrast"`, or `auto` to follow the operating system;
  - for example a dark preview pane inside a light page.
- **Density:** `data-ui-density="compact|normal|comfortable"` changes `--ui-control-height`, spacing,
  table row height, for the whole app or per region.
- **Brand theme:** the app sets a few semantic variables; the rest is derived.
  ```css
  :root { --ui-color-primary: #0f766e; --ui-radius-control: 10px; --ui-font-family: "Inter", sans-serif; }
  ```
- **User settings are respected automatically:** `forced-colors` (Windows high contrast), `prefers-reduced-motion`, `prefers-color-scheme`,
  and dedicated print styles (`@media print`).

### 7.8 App customization by tier (use the lowest tier that meets the need)
| Tier | How | Example |
|---|---|---|
| 1 | Change semantic tokens | Change the brand color for the whole app |
| 2 | Change component tokens | `ui-button { --ui-button-radius: 999px; }` |
| 3 | Change for one spot | `<ui-table class="report" style="--ui-table-row-height: 28px">` |
| 4 | Target public classes | `.report .ui-table__header-cell { text-transform: uppercase; }` |
| 5 | Replace a component's style entirely | `ui.config({ styles: { "ui-table": myTableSheet } })` |
| 6 | Do not use framework styles (headless) | `kernway-ui/headless`: keeps behavior, a11y, keyboard; the app draws to its own design system |

### 7.9 App-written components that still look "first-party"
Apply the pattern class, then adjust via that pattern's variables. No tooling needed:
```html
<input class="ui-control my-tax-code">
```
```css
.my-tax-code {
  --ui-control-padding-inline: var(--ui-space-3);   /* adjust within the pattern's frame */
  @container (width < 480px) { font-size: var(--ui-font-size-2); }
}
```
Same height, border, and hover/focus/invalid states as every built-in input.

### 7.10 Style packs: `crisp` and `soft`
Two looks ship with the framework; markup, behaviour, keyboard and accessibility are the same in both.
Only `--ui-*` values and a few pattern rules differ.

| | `crisp` (default, inspired by IBM Carbon) | `soft` (inspired by Material 3) |
|---|---|---|
| Meant for | Dense business screens, data first | Roomier screens, friendlier feel |
| Corners | Square controls and surfaces; tags are pills | Small radius on fields, pill buttons, rounder cards and dialogs |
| Fields | Filled (sunken background) with a bottom line; focus is a 2 px inset ring | Outlined on all sides; focus is a 2 px ring in the primary colour |
| Labels | Small, regular weight, muted | Small, medium weight |
| Neutrals | Pure grays | Grays tinted with the brand hue |
| Density | Heights 2 / 2.5 / 3 rem (compact / normal / comfortable) | Heights 2.5 / 3 / 3.5 rem |
| States | Hover is a 5 % mix of the text colour; pressed 10 % | State layers: hover 8 %, pressed 12 % |
| Motion | Short and direct | Slightly longer, emphasised easing |

- **Choosing:** `data-ui-style="crisp|soft"` on any element; the subtree follows. It combines freely with
  `data-ui-theme` and `data-ui-density`. The app sets the default; it may let the user switch at runtime.
- **Not copied:** effects that need extra markup or script (floating labels, ripples) and the fonts of
  either system. Fonts come from `--ui-font-family` (the system font by default).
- **Colour from one seed:** the app sets `--ui-seed` (its brand colour). Every colour role in light and dark
  (`--ui-color-primary`, `--ui-color-on-primary`, `--ui-color-primary-container`, surfaces, text, borders…)
  is derived in CSS with relative colour syntax at fixed OKLCH lightness, so contrast holds whatever the
  seed: `--ui-color-primary: oklch(from var(--ui-seed) 0.5 min(c, 0.2) h)`.
  - Single source: the role table in `src/theme/palette.ts` (lightness, chroma cap, the contrast each pair
    must meet). `tools/build-themes.ts` writes `src/styles/themes/color.css` from it; a test checks the
    file is current and that every pair meets its contrast for seeds of every hue, both when the browser
    clips out-of-gamut colours and when it maps them.
  - `danger`, `success` and `warning` have their own seeds and roles the same way.
  - High contrast stays a fixed palette, not derived.
- **Browser baseline:** relative colour syntax sets the floor at Baseline 2024 (Chrome/Edge 119, Safari 18,
  Firefox 128).
- **Testing:** the gallery switches style and theme; the gallery flow captures every page in
  2 styles × 3 themes.

### 7.11 Style folder structure
```
src/styles/
  tokens/        primitives.json  semantic.json  components.json   (W3C Design Tokens)
  shared/        reset.css base.css control.css surface.css list-item.css
                 field-frame.css focus.css motion.css utilities.css breakpoints.css
  themes/        color.css (generated: light and dark roles from the seeds)  high-contrast.css
  packs/         crisp.css  soft.css   (geometry, density, states, motion per style)
src/components/<name>/ui-<name>.css                                (component styles)
tools/build-styles.ts   token JSON → CSS/TS, bundle ui.css, embed CSS into component JS files
```

## 8. Responsive: every size, every input type

### 8.1 Range that must work well
| Group | CSS width | Example |
|---|---|---|
| `xs` | < 480 px | Phone portrait, from **320 px** |
| `sm` | 480–767 | Phone landscape, foldables |
| `md` | 768–1023 | Tablet portrait |
| `lg` | 1024–1439 | Tablet landscape, laptop |
| `xl` | 1440–1919 | Desktop |
| `2xl` | ≥ 1920 | Large screens, 4K, ultra-wide |

Beyond width, it must also work correctly with:
- short screens (phone landscape at 360 px tall);
- 400% zoom (WCAG 1.4.10: at 320 px no two-dimensional scrolling, except tables);
- large text from operating system settings;
- printing.

### 8.2 Two tiers of responsiveness
- **App layout** (`ui-shell`, `ui-grid`, screen templates) responds to the **viewport**.
- **Components** respond only to **their container** (`@container`), never to the viewport. That way
  the same `ui-table` placed in a narrow drawer becomes cards, and placed in the middle of a wide page is a full table.
- The `xs…2xl` breakpoints are shared tokens for both tiers; components do not set their own breakpoints.

### 8.3 By input type, not only by size
- `pointer: coarse` (touch):
  - touch targets ≥ 44 px;
  - density automatically no lower than `normal`;
  - drag and drop has an alternative button.
- `hover: none`:
  - no features that only appear on hover;
  - the row `⋯` button is always visible;
  - tooltips open on tap or focus.
- Virtual keyboard:
  - the field being edited always stays in the visible area (via `visualViewport`);
  - bottom sheets are not covered by the keyboard.
- Notches, phone navigation bars: use `env(safe-area-inset-*)` and `dvh` units.
- Popups (pickers, selects, menus, popovers) are bottom sheets on a narrow window only (under
  480 px), never because of touch alone: a wide touch screen keeps them by their field, with touch-size
  targets. `data-ui-popup` on an ancestor decides instead (`wantsSheet`): `"sheet"` always, `"anchored"` never,
  a number (`"640"`) the window width in px under which popups are sheets.
  `data-ui-popup-width="anchor"` (on a button or above it) opens a menu at least as wide as the button
  it hangs from (a select's list already matches its field).

### 8.4 Components change form according to their container
| Component | Wide | Narrow |
|---|---|---|
| `ui-shell` | Full sidebar | Icon rail (`md`) → sliding drawer (`xs`, `sm`), optional bottom navigation bar; `nav="drawer"` keeps the drawer at every width (screens that give the content the whole width) |
| `ui-table` | Full table | Per `responsive`: `cards` (one card per row), `priority` (progressively hide columns by `priority` 1–5), `scroll` (horizontal scroll, first column pinned) |
| `ui-form` | Multiple columns per `cols` | 1 column, labels on top |
| `ui-dialog` | Centered box | Full screen (`xs`) |
| `ui-drawer`, `ui-popover`, `ui-menu` | Side / drop-down | Bottom sheet |
| `ui-select`, `ui-date`, `ui-date-range` | Drop-down; 2-month date range | Bottom sheet with search box; 1 month, quick picks become chips |
| `ui-tabs` | All tabs | Horizontal scroll + overflow tabs into a `⋯` menu |
| Toolbars, bulk actions | All buttons | Overflow buttons into `⋯` by priority order |
| `ui-steps`, `ui-pagination`, `ui-breadcrumb` | Full | "Step 2/5"; Previous/Next; parent item + current item only |
| `ui-descriptions` | Label left, value right | Label on top, value below |
| `ui-scheduler`, `ui-resource-timeline` | Week/month | Day/list |
| `ui-kanban`, `ui-gantt` | Many columns / full axis | Swipe column by column / compressed time axis |
| Charts | Full axis labels, legend at the side | Fewer ticks, legend below |
| `ui-dashboard` | Multi-column grid | Reflowed into 1–2 columns in declaration order |

### 8.5 Declaring it in the schema
```json
{
  "x-ui-layout": { "cols": { "xs": 1, "md": 2, "xl": 3 } },
  "fields": {
    "note":   { "span": { "xs": 1, "md": 2 } },
    "taxId":  { "hideBelow": "md" }
  },
  "x-ui-table": { "responsive": "priority", "columns": [ { "field": "code", "priority": 1 }, { "field": "note", "priority": 5 } ] }
}
```
With nothing declared, every component already has a sensible default narrow behavior per table 8.4.

### 8.6 Fluid text and spacing
- Font sizes and spacing use `clamp()` tokens, so they scale gradually with width instead of jumping between steps.
- `rem` units for text, to respect the font size the user has chosen.

### 8.7 Writing direction and forced colours
- Layout uses logical properties only (`inset-inline-start`, `margin-inline`), so a right-to-left page
  mirrors with no extra rule. A `translate` along the inline axis, which does not flip, gets a
  `:dir(rtl)` rule or is replaced by centring with `margin-inline: auto`.
- Arrow keys that mean "previous / next along the line" go through `inlineKey()` (`kernway-ui/dom`):
  in a right-to-left page ArrowLeft moves forward. Up and Down, and keys that move a picture, stay
  physical.
- A state shown by a fill (pressed, selected, current) also has a `forced-colors` rule (an outline
  or `Highlight`), unless the element uses a shared pattern that has one (`.ui-button`,
  `.ui-list-item`).

## 9. What kernway-ui does not do
- It does not manage login/sessions: the app provides them via hooks.
- No global event bus.
- Schemas may not contain code or free-form expressions.
- No markup from data reaches the page unsanitized: text goes in as text; rich text and Markdown pass
  the allow-list in `sanitize.ts`; links and pictures from data pass `safeUrl()` (no `javascript:`).
- No hidden requests: every server call is visible in devtools.
- Apps are never forced to use a build tool, not even to change the look.
- No external libraries, not even during development: only TypeScript and what Node and the browser provide.
- No `!important` and no styles leaking outside `ui-*` elements.
