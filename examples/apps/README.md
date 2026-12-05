# Reference apps

Screens from roadmap 5.5, each drawn from its schema alone (`schemas/`), served with a small backend
that checks every write with the same schemas.

```sh
npm run apps        # builds the framework, then serves http://127.0.0.1:4300/
```

| # | App | What it shows |
|---|---|---|
| R1 | Contacts | List and form; the schema's rules in the browser and on the server; a code already used comes back as an error on its field (`x-ui-unique`) |
| R2 | Orders | List with the record beside it; the order's lines in the form; line totals and the order total computed by named functions (`x-ui-compute`), again on the server |
| R3 | Employees | A form in tabs; the manager list narrowed by the department; the work address following the home one (`x-ui-default`); pay fields hidden or read-only by role (`x-ui-roles`: pick a role at the top) |
| R4 | Products | Filters on several columns; rows selected across pages; bulk actions run by the server |
| R8 | Addresses | Region → district → area: each list narrowed by the one before and emptied when it changes; an address opened shows its names at once |
| R5 | Settings | One record, no list; a form in titled groups; a second language the app adds (`locales/fr.json`, `loadLocale`) switched live with `<ui-locale-switch>` |

What each part is:

- `apps.json`: the menu, and the schema of each app. `app.js` builds every screen from it: it
  holds no code for any one screen.
- `functions.js`: the named functions the schemas call. The pages load it as the registry of
  `<ui-context>`, and the backend loads it too, so a computed value is the same on both sides.
- `backend.ts`: list, read, create, update and delete over records in memory (`seed.ts`), following
  `docs/spec/backend-contract.md`. A write keeps only the schema's fields, takes no client value for a
  read-only or computed field, keeps what the caller's roles (header `x-ui-roles`) may not change,
  and is checked with `validate` plus `x-ui-unique` (422 with the errors).
- `server.ts`: the pages, `dist/` and the backend under `/api` on one port.

Tests: `test/examples/apps.test.ts` (the backend, the schemas' size and lint),
`flows/reference-apps.flow.yaml` (each app in Chrome at 375 and 1440 px).
