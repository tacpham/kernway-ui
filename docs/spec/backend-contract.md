# Backend contract: what the API, server, and DB need in order to work with kernway-ui

> Draft 2026-12-02. kernway-ui does not know what language the backend is written in or which DB it runs. It only needs the backend
> to meet the contract below. A backend that does not follow the default REST shape writes its own `ui-adapter`
> (section 6); the framework does not need to be changed.

## 1. Overview

```
 ┌──────────── kernway-ui (browser) ────────────┐        ┌──────────── any backend ────────────┐
 │ ui-schema ─> ui-form / ui-table / ui-page    │  HTTP  │ API per contract, sections 2–4      │
 │        └──> ui-adapter (REST | memory | custom) ────> │ re-validates with the same schema   │
 └──────────────────────────────────────────────┘        │ DB meets section 5                  │
                                                          └─────────────────────────────────────┘
```

Three things the backend must do: (1) return and accept data in the shape of section 2; (2) re-validate data with the
same schema (section 4); (3) check permissions itself, because the client hiding a button is not security.

## 2. Data API (default shape of `ui-adapter-rest`)

`{resource}` is the resource name declared in the schema (`"resource": "contacts"`). Every body is UTF-8 JSON.

| Operation | Request | Success response |
|---|---|---|
| List | `GET /{resource}?page=1&size=20&sort=name,-createdAt&q=an&filter[status]=active&filter[total][gte]=100` | `200 { "items": [...], "total": 123, "page": 1, "size": 20 }` |
| Single record | `GET /{resource}/{id}` | `200 { "id": "...", "version": 7, ...field }` |
| Create | `POST /{resource}` body = the fields | `201` the saved record (with `id`, `version`) |
| Update | `PUT /{resource}/{id}` body = the fields + the `version` being edited | `200` the new record (`version` incremented) |
| Delete | `DELETE /{resource}/{id}?version=7` | `204` |
| Bulk action | `POST /{resource}/actions/{action}` body = **selection** (section 2.2) | `200 { "done": 120, "failed": [{ "id": "...", "error": {...} }] }`, or `202 { "jobId": "..." }` when large (section 9) |
| Child rows (row expansion) | `GET /{resource}/{id}/{child}?…` with the same list parameters | Same as list |

List parameter conventions:
- Three ways to paginate, matching the three modes of `ui-table` (`docs/spec/components.md` section 2.2):

  | Mode | Parameters | Additional response |
  |---|---|---|
  | `pages` | `page` (from 1), `size` | `total` |
  | `virtual` | `offset`, `limit` | `total`; very large tables may return an estimate together with `"totalExact": false` |
  | `infinite` | `offset`, `limit` (the `ui-table` default); or `cursor` (empty on the first request), `limit` for very large tables | `total` if available (if absent, the client stops when a returned block has fewer than `limit` rows); with `cursor`: `nextCursor` (null when exhausted) |

  The backend enforces its own maximum `size`/`limit` (e.g. 500) and returns the actual value. The backend is only required to support
  the modes its schemas use.
- `sort`: comma-separated list of fields; a `-` prefix means descending.
- `q`: free-text search; the backend decides which fields to search.
- `filter[field]=v` means equals; `filter[field][op]=v` with `op` ∈ `eq, ne, lt, lte, gt, gte, in, contains, null`;
  `in` takes a comma-separated list; `null=true` matches an empty (null or missing) value, `null=false` the rest.
- Conditions are all required (AND). Groups the **user** builds (a table's advanced filter) add
  `$or` and `$and`: a list of filters by index, any (`$or`) or all (`$and`) of which must hold, nested
  at most 3 groups deep, 50 conditions in all:
  `filter[status]=new&filter[$or][0][total][gte]=100&filter[$or][1][vip]=true&filter[$or][1][$and][0][city]=Lyon`.
  This is query data, never logic in a schema. A backend that does not take groups answers `400`
  (and says so in `capabilities`: `"filterGroups": false`); the table then offers plain conditions
  only. Fields in a group obey the same rules as plain filters (only filterable fields; else `400`).
- Tree resources (`ui-tree`, `ui-tree-select`, `ui-cascader`, `ui-tree-table`): each record names its parent in
  a field (`parentId` by default, `null` at the top) and may say whether it has children (`hasChildren`;
  without it a node shows as a branch until opened). A level is the list endpoint itself:
  `filter[parentId][null]=true` for the top, `filter[parentId]=5` under node 5, with `fields=id,label,parentId,hasChildren`.
  The path of a chosen node is read upwards with `filter[id][in]=…` (one request per level, every
  chosen node at once). `q` searches every level; the client then asks for the matches' ancestors.
- Pickers that load their list remotely (`ui-select`, `ui-cascader`, `ui-autocomplete`…) reuse the list endpoint itself
  with `q`, `limit`, `filter` (dependent dropdowns send the parent field's value via `filter`, see
  `components.md` section 3.1) and `fields=id,label` to fetch only the needed columns.
- Fetching labels for selected values: `filter[id][in]=5,9` returns exactly those records, regardless of pagination.
- Reference fields in a record should be returned with their label: `"district": { "id": 5, "label": "District 1" }`; the client
  only needs to send the `id`.
- Sort/filter only on fields the schema marks `x-ui-sortable` / `x-ui-filterable`; other fields
  return `400`.
- Totals row: `aggregate=total:sum,qty:avg` adds `"aggregates": { "total": { "sum": 12345 } }` to the response,
  computed over **all** rows matching the filter.
- Grouped totals (charts): `group=region,createdAt:month&aggregate=total:sum` adds one entry per group,
  ordered by key, computed over all rows matching the filter and search:
  `"groups": [ { "key": ["North", "2026-03"], "aggregates": { "total": { "sum": 1200 } } } ]`.
  - At most **two** group fields (a series and a category: stacked bars, a heatmap); more is `400`.
  - A `date` or `date-time` field may take a bucket: `day`, `week` (ISO 8601: `2026-W11`), `month`
    (`2026-03`), `quarter` (`2026-Q1`), `year` (`2026`). Date-times fall in the bucket of their day in
    the IANA time zone `tz=Europe/Berlin` (default `UTC`); an unknown zone or bucket is `400`. A bucket
    on any other field is `400`.
  - Grouping is allowed on fields the schema marks `x-ui-sortable` or `x-ui-filterable`; others are `400`.
  - The key holds the field's value (a reference field's `id`); an empty value is `null` and sorts first.
  - A chart sends `limit=0`: only `groups` (and `total`) come back, no rows.
  - A table grouping its rows (components.md 2.10) sends the same, with `aggregate=id:count` (the
    row key's count: each group's row count; a backend allows `count` on the row key wherever it
    allows grouping) beside its columns' totals. Opening a group reads its
    rows with the usual list request plus the group's key as a filter: its value
    (`filter[status]=paid`), a bucket as a range of days (`filter[createdAt][gte]=2026-03-01&filter[createdAt][lt]=2026-04-01`,
    in UTC), no value as `filter[status][null]=true`; when the field is already filtered, both go
    in a `$and` group.
- Ordering must be stable: when rows are equal by `sort`, the backend orders them further by `id`, so that data blocks
  do not duplicate or skip rows while scrolling.

### 2.1 Performance for millions of rows
| Requirement | Threshold |
|---|---|
| One block of `limit=100` at any `offset`, with sort + filter on indexed fields | p95 ≤ 300 ms on 1,000,000 rows |
| Do not use raw SQL `OFFSET` for large offsets | Use keyset/seek internally or a "deferred join"; `cursor` is an encoded keyset |
| `total` | Exact count if ≤ 300 ms, otherwise return an estimate (`totalExact: false`) |
| Request cancelled by the client | The server stops the query if the platform allows it |

### 2.2 Selection sent to the server
Bulk actions and file exports accept **one of two** shapes:

```json
{ "ids": ["a1", "a2"] }
```
```json
{ "all": true, "q": "an", "filter": { "status": "active", "total": { "gte": 100 } }, "except": ["a7"] }
```

The second shape means "every row matching the filter at execution time, except `except`". The client never loads
millions of ids. `filter` uses the same syntax as the list parameters, written as JSON.

### 2.3 Saved views (optional)
A table set to keep its views on the backend (`x-ui-table.views: "<resource>"`) stores them as plain
records of that resource, through the usual list / create / update / delete (no endpoint of its own):

```json
{ "id": 7, "version": 2, "table": "orders", "name": "Paid this month", "shared": true,
  "state": { "sort": [{ "field": "total", "desc": true }], "q": "", "filters": { "code": "A" },
             "where": { "match": "any", "items": [{ "field": "status", "op": "eq", "value": "paid" }] },
             "size": 50, "layout": { "hidden": ["note"], "order": [], "widths": {}, "pinned": {} } } }
```

- The client lists `GET /{resource}?filter[table]=orders&sort=name&size=200` and saves by name
  (a name already there is updated with its `version`).
- Which views a person sees and may change (their own, and those marked `shared`) is the server's
  rule; `state` is stored as given. The client checks a view before using it: only sortable /
  filterable fields, known operators, within the filter limits.
- Without this resource, views stay on the person's device.

## 3. Errors

Every error is returned as **RFC 9457 Problem Details** (`Content-Type: application/problem+json`):

```json
{
  "type": "about:blank",
  "status": 422,
  "title": "Validation failed",
  "errors": [
    { "path": "/email", "code": "format", "params": { "format": "email" } },
    { "path": "/lines/2/qty", "code": "minimum", "params": { "minimum": 1 } }
  ]
}
```

Contract-specific `code` values: `x-ui-relation` (child value does not belong to the parent value, e.g. a ward does not belong to the
district), `x-ui-unique` (duplicate), `x-ui-range` (`from > to`, exceeds `maxSpanDays`).

| Code | When | What kernway-ui does |
|---|---|---|
| 400 | Invalid parameters (sort/filter field not allowed…) | Shows a general error on the screen |
| 401 | Not signed in / session expired | Emits the `ui-unauthorized` event for the app to handle |
| 403 | Insufficient permissions | Shows a general error, without losing data being entered |
| 404 | Record does not exist | The screen template's "not found" state |
| 409 | The submitted `version` differs from the current `version` | Reports "someone else has edited this", keeps the data being entered, offers a reload |
| 422 | Data violates the rules | Attaches each error to the correct field by `path` (JSON Pointer) |

`code` uses the exact schema keyword name (`required`, `minimum`, `pattern`…) or the custom rule name
(`x-ui-validate`). The client translates the message itself from `code` + `params`; the server's `message` is optional.

## 4. Server-side validation

The server must re-run the **same schema** the client uses. Two options, pick one:

1. **JS server** (Node, Deno, Bun): import the `kernway-ui/schema` module directly (plain JS, no DOM),
   call `validate(schema, data)` and return the result in the shape of section 3.
2. **Server in another language**: implement its own validator for the set of keywords kernway-ui supports. That validator must
   pass 100% of the test vectors in `conformance/` (each vector consists of a schema, data, and the list of expected
   errors) to be considered compatible.

Custom rules (`"x-ui-validate": "phone"`) are names; the server must register a function with the same name. A name without a function
means the server refuses to start or refuses that schema; it must not be silently ignored.

## 5. What the DB needs

kernway-ui does not access the DB. The requirements below come from the API in section 2:

| Requirement | Reason |
|---|---|
| A stable primary key, exposed by the API under the name `id` (number or string) | Detail URLs, row selection, bulk actions |
| A `version` column (integer, incremented on every update) or equivalent (ETag) | Detecting concurrent edits → 409 |
| An index for every `x-ui-sortable` / `x-ui-filterable` field | Server-side paginated lists must be fast |
| `total` can be counted (an estimate is acceptable for very large tables, in which case also return `"totalExact": false`) | Pagination |
| Column types match schema types: `money` stored as an integer in the smallest unit or as decimal, never float; `date` stored as a date without time; `datetime` stored in UTC | Avoids money discrepancies and time zone shifts |

Generating DB tables from the schema or generating the schema from the DB is the backend's job; kernway-ui does not impose either.

## 6. When the backend differs from the default shape

Write a `ui-adapter` following the interface (TS):

```ts
interface UiAdapter {
  list(resource: string, query: UiListQuery): Promise<UiPage>;
  get(resource: string, id: UiId): Promise<UiRecord>;
  create(resource: string, data: UiRecord): Promise<UiRecord>;
  update(resource: string, id: UiId, data: UiRecord, version: number): Promise<UiRecord>;
  remove(resource: string, id: UiId, version: number): Promise<void>;
  action(resource: string, action: string, ids: UiId[]): Promise<UiActionResult>;
}
// Thrown errors must be UiError { status, errors: { path, code, params }[] } as in section 3.
```

The default REST adapter allows configuring the base URL, headers (e.g. a token), and a replacement `fetch` function.
Authentication, sign-in, and token refresh are the app's job, not part of kernway-ui.

## 7. Serving schemas from the server (optional, for server-driven UI)

| Request | Response |
|---|---|
| `GET /ui-schemas/{name}` | `200 { "name": "contacts", "version": 3, "data": {...}, "ui": {...} }` |

When the client encounters a `version` higher than the one it understands, it reports a clear error rather than rendering incorrectly. If this feature is not used,
schemas are bundled with the app.

## 8. Role-based permissions

The app passes the current list of roles into `ui-context` (`{ roles: ["manager"] }`); the schema declares which fields,
columns, and actions are hidden or read-only for which roles. This is only user experience: **the backend must still return 403/422**
when a request exceeds permissions, even if the client has hidden it.

The schema says it with `"x-ui-roles": { "hidden": ["staff"], "readonly": ["staff", "manager"] }` on a
property (or an object holding several). It applies to a person when **every** one of their roles is
listed (a role not listed grants the field; a person with no roles gets every field). A field hidden
for the person is not validated on the client; its value is sent back as it was read, unchanged. A
server that keeps a field from a role leaves it out of that role's reads and, on a write without
it, keeps the stored value.

## 9. Data export and long-running jobs

| Request | Response |
|---|---|
| `POST /{resource}/export` body `{ "format": "xlsx", "columns": ["code","total"], "sort": "-total", "selection": {…section 2.2} , "locale": "de-DE" }` | `202 { "jobId": "j1" }` |
| `GET /ui-jobs/{jobId}` | `200 { "status": "queued|running|done|failed|cancelled", "progress": 0.42, "result": { "url": "...", "expiresAt": "..." }, "error": {…section 3} }` |
| `DELETE /ui-jobs/{jobId}` | `204` (cancel) |

- `result.url` is absolute, or a path under the API base (`/ui-jobs/j1/file`), like every other path.
- Minimum `format`: `csv`, `tsv`, `json`, `xlsx`; `pdf` if the backend supports it (declared in
  `GET /ui-capabilities`, section 10).
- Money/date columns keep their number/date types in XLSX; CSV uses UTF-8 with a BOM.
- Formula injection prevention: cells starting with `=`, `+`, `-`, `@`, tab, or CR are prefixed with `'`.
- Export only the fields the caller has permission to view; permissions are checked when the job runs.
- Download links expire and can only be downloaded by the user who created the job.
- Large bulk actions (e.g. deleting 1 million rows) use the same job mechanism.
- Data import (`ui-import`) uses the same job mechanism: `POST /{resource}/import` body
  `{ "rows": [{ "code": "C-1", "name": "Ann Lee" }, …], "duplicates": "skip|overwrite|error", "key": "code" }`
  → `202 { jobId }`. The client has already read the file (CSV, TSV, XLSX, JSON), mapped its columns
  to fields and checked each row with the schema, so the rows come as records keyed by field and the
  server needs no file parsing. It still checks every row as a create (or, for an overwritten
  duplicate, an update). A row is a duplicate when a record has its `key` value already (default:
  the resource's unique business key). The job's `result` has a `report`:
  `{ "done": 120, "skipped": 3, "failed": [{ "row": 7, "path": "/email", "code": "format" }] }`
  (`row` 1 = the first row sent), and its `url` gives the failed rows as CSV.

## 10. Backend capabilities (optional)

`GET /ui-capabilities` → `{ "paging": ["pages","virtual","infinite"], "export": ["csv","xlsx","pdf"], "jobs": true, "filterGroups": true }`.
The client uses it to hide features the backend lacks (e.g. not showing "PDF"). Without this endpoint the
client only uses what the schema declares.

## 11. Server-side validation calls

| Request | Response |
|---|---|
| `POST /{resource}/validate` body `{ "fields": ["/code"], "data": {...}, "id": "being edited (if any)" }` | `200 { "errors": [] }` or `200 { "errors": [{ "path": "/code", "code": "x-ui-unique" }] }` |

Used for `x-ui-asyncValidate` (e.g. code must be unique). The client debounces and cancels stale requests. The server **must still
re-check** on save; this endpoint is only for early feedback.

## 12. Real time (optional)

`GET /ui-events?resources=orders,customers` as Server-Sent Events. Each event:

```
event: change
data: { "resource": "orders", "op": "create|update|delete", "id": "a1", "version": 8 }
```

The client only uses events to signal "new data available" or "the record being edited was changed by someone else"; the actual data
is still loaded through the API in section 2. The server only sends events for records the listener has permission to view.

## 13. File upload

| Request | Response |
|---|---|
| `POST /ui-uploads` body `{ "name": "a.pdf", "size": 52428800, "type": "application/pdf" }` | `201 { "uploadId": "u1", "chunkSize": 5242880 }` |
| `PUT /ui-uploads/{uploadId}/chunks/{index}` body = the chunk's bytes | `204` |
| `GET /ui-uploads/{uploadId}` | `200 { "received": [0,1,2] }` (to resume after a network drop) |
| `POST /ui-uploads/{uploadId}/complete` | `200 { "fileId": "f1", "url": "...", "size": ..., "type": "..." }` |

- A file field in a record stores the `fileId`; it is returned as `{ "id": "f1", "name": "a.pdf", "url": "...", "size": ... }`.
- The server checks the file type by content (does not trust the file extension) and enforces the same size limit as the schema.
- Files smaller than `chunkSize` still go through this flow, with just one chunk.
- A chunk is the raw bytes (`Content-Type: application/octet-stream`); every chunk but the last is
  exactly `chunkSize` bytes. A wrong index or length is `400`. Sending a chunk again replaces it (the
  client does so when an answer was lost).
- `complete` before every chunk has arrived is `409`. A file whose content is not the type it claims,
  or over the limit, is `422` with `errors[]` (`"x-ui-fileType"`, `"maximum"`).
- The client asks `GET /ui-uploads/{uploadId}` after any failed chunk and sends only the missing ones;
  it may keep `uploadId` to resume after a reload, so an unfinished upload should be kept a while
  (a day, say) before the server drops it.
- `url` may be a path under the API; it is resolved against the API's base URL.

## 14. Dates and times

- `date` is sent as `YYYY-MM-DD`; `time` as `HH:mm[:ss]`; `datetime` as ISO 8601 with `Z` (UTC).
- Filtering by range: `filter[createdAt][gte]=…&filter[createdAt][lt]=…`. The client always sends a **half-open** range
  `[from, to)`; the server does not add 1 day or 23:59:59 on its own.
- The server stores `datetime` in UTC; it does not convert time zones when returning it.

## 15. Contract test resources

The test suite `api/contract.http` (run via `flows/contract.flow.yaml`) requires the backend to provide the two resources below,
enabled only in the test environment. A backend that passes the whole suite is considered kernway-ui compatible.

**`ui-conformance-items`**: starts with ≥ 10 records, ≥ 1 record with `status = "active"`.

| Field | Type | Rules |
|---|---|---|
| `id` | string or number | key |
| `code` | string | required, unique (`x-ui-unique`), `x-ui-sortable`, `x-ui-filterable` |
| `name` | string | required, `maxLength` 100; **not** sortable/filterable (to test 400) |
| `qty` | integer | `minimum` 0, `x-ui-filterable`, allows `aggregate=qty:sum` |
| `status` | enum `active`, `archived` | `x-ui-filterable` |
| `createdAt` | datetime | set by the server, `x-ui-sortable` |
| `label` | string | derived by the server (e.g. `code — name`), used for `fields=id,label` |
| `version` | integer | incremented on every update |

The bulk action `archive` sets `status = "archived"` on the selected records.

**`ui-conformance-big`**: same structure, **≥ 1,000,000 records**, read-only. Used to measure section 2.1.

## 16. Releases (optional)

So a page left open learns that a new release of the app is live:

- `index.html` is served with `Cache-Control: no-cache` and names its release:
  `<meta name="ui-release" content="2026.12.05-3">`. The release's other files are served from a
  path of their own (`/r/<release-id>/…`) with `Cache-Control: public, max-age=31536000, immutable`;
  the files of the previous release stay served, for pages still running it.
- Every API response carries the release the server runs: `X-Release: 2026.12.05-4` (the name may
  differ; the client is told it). On another origin than the page, the server also sends
  `Access-Control-Expose-Headers: X-Release`, or the client cannot read it.
- The client (`ui-adapter-rest`) compares it with the page's: on a difference it sends `ui-release`
  (`{ current, next }`) once per new release, and the app offers a reload. The client never reloads
  by itself: a form may hold unsaved changes.
- During a switch of server processes, the old one closes Server-Sent Events (section 12) when it
  stops; the client reconnects and reads again what it listens to.
