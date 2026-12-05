# kernway-ui

A schema-driven UI framework for business apps: forms, tables and whole list/detail screens drawn
from plain JSON Schema, as Web Components (`<ui-form>`, `<ui-table>`, `<ui-page>`, about 130 `ui-*`
elements). Written in TypeScript, shipped as plain ES modules, **zero runtime dependencies**, no
bundler needed. It is tied to no backend: a server only has to meet
[the backend contract](docs/spec/backend-contract.md), or the app writes a small adapter.

```html
<script type="importmap">
  { "imports": { "kernway-ui": "/kernway-ui/dist/index.js", "kernway-ui/loader": "/kernway-ui/dist/dom/loader.js" } }
</script>
<link rel="stylesheet" href="/kernway-ui/dist/ui.all.css">
<ui-page></ui-page>
<script type="module">
  import { uiAutoload, uiLoad } from "kernway-ui/loader";
  import { UiDataClient, UiRestAdapter } from "kernway-ui";

  uiAutoload();              // from now on, each ui-* tag loads its module the first time it appears
  await uiLoad("ui-page");   // defined before its properties are set from code
  const page = document.querySelector("ui-page");
  page.data = new UiDataClient(new UiRestAdapter({ baseUrl: "/api" }));
  page.schema = await (await fetch("/schemas/customers.schema.json")).json();
</script>
```

## Use it in an app

Not on the npm registry yet: install it from GitHub. npm builds `dist/` on install (the `prepare`
script; needs Node 22.18 or later).

```sh
npm install github:tacpham/kernway-ui
```

npm 11 warns that the package has an install script (`prepare`, the build); the build still runs.
Where install scripts are turned off (`ignore-scripts`), build from a clone instead:

```sh
git clone https://github.com/tacpham/kernway-ui && (cd kernway-ui && npm install && npm run build)
npm install ./kernway-ui
```

With a bundler or TypeScript, import by package name (types come with it):

```js
import { uiAutoload, uiLoad } from "kernway-ui/loader";
import { UiDataClient, UiRestAdapter } from "kernway-ui";            // data client, adapters, schema engine
import { uiConfirm, addMessages } from "kernway-ui/dom";             // DOM helpers: confirm, i18n, widgets
import "kernway-ui/components/table/ui-table.js";                   // or one component directly
```

Importing `kernway-ui/loader` defines nothing by itself: call `uiAutoload()` once (every `ui-*` tag of
the page, now and later), or `await uiLoad("ui-table")` for a tag used from code.

**Without a build step**, serve `node_modules/kernway-ui/dist/` (or a copy of it) as static files and
map the names with an import map, as in the example at the top; nothing needs bundling.

What a browser needs from `dist/`: everything except `cli/`, `testing/`, the `.d.ts` files and the
`.map` files (about 3 MB of the 7 MB, of which a page loads only the modules of the tags it shows).
Styles: `ui.all.css` (every component), or `ui.css` plus each component's own sheet
(`components/<name>/ui-<name>.css`).

## What it covers

- **Forms from JSON Schema**: every standard keyword validated on the client, and the same schema
  re-checked on the server. Fields can show, hide or become required on conditions
  (`x-ui-visibleWhen`, …), dropdowns can depend on other fields, and forms can be split into groups,
  tabs and wizards. Repeaters, unsaved drafts and server errors are handled too.
- **`ui-table`**: server paging, virtual and infinite scrolling over millions of rows. Sort, filters
  and a condition builder; selection with bulk actions; inline editing, grouping with subtotals,
  pivot, saved views, export and import.
- **Screens**: `ui-page` gives a list, detail and form screen from one schema, with routes and
  record actions. App shell, navigation, dialogs, toasts and a command palette.
- **Inputs**: text, number, money, percent, dates and ranges, time zones, recurrence, select,
  autocomplete, tree select, transfer, chips, files and images, rich text, markdown, code, JSON,
  colour, signature, rating, OTP, phone, mask, and more. Charts, kanban, scheduler, gantt, calendar,
  org chart, timeline.
- **Theming**: everything is a `--ui-*` CSS variable. Colours derive from one seed with contrast held
  in light, dark and high-contrast themes. Two style packs (`crisp`, `soft`), three densities, and
  right-to-left support.
- **Every screen size**: components size to their container, from 320 px to 4K, for touch and mouse,
  and are accessible by keyboard and screen reader.
- **i18n**: ships English only. Apps add their languages with `addMessages` / `loadLocale`; schema
  texts may be keys, and `kernway-ui i18n-check` lists the keys a dictionary lacks.

## Documentation

| | |
|---|---|
| [docs/spec/architecture.md](docs/spec/architecture.md) | Priorities, data flow, how components talk, the style system |
| [docs/spec/components.md](docs/spec/components.md) | Every component and schema keyword |
| [docs/spec/backend-contract.md](docs/spec/backend-contract.md) | What a server needs: list/read/write shapes, errors, jobs, uploads, real time |
| [docs/plan/roadmap.md](docs/plan/roadmap.md) | What is done and what comes next |
| [CHANGELOG.md](CHANGELOG.md) | Changes, and what counts as the public API |

Examples: `gallery/` (a page per component group), `examples/customer.schema.json`,
`examples/mock-server/` (a backend that meets the contract) and `api/contract.http` (contract tests
to run against any backend).

## Develop

Node 22.18 or later; the only dev dependency is TypeScript.

```sh
npm install
npm run dev     # gallery at http://127.0.0.1:4200/gallery/, browser tests at /test/
npm test        # unit tests (node --test)
npm run lint    # style and naming rules, schema lint
npm run build   # dist/: ES modules, .d.ts, CSS
npm run size    # gzip size budgets
```

## Status

Pre-1.0: the API may still change between versions.

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE): free for personal and
other noncommercial use (including schools, charities and government); **commercial use (building
or running a product or service for a business) needs a commercial license** from the author.
