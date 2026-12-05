# Dev/test workflow with kernway studio ultimate

> Draft 2026-12-03. How to use the kernway studio ultimate tools to write, debug and accept
> kernway-ui. Every test in `roadmap.md` section 5 must have a place to run in the table in section 3 of this file.

## 1. Already set up (checked with kernway on 2026-12-03)

| File | Purpose | Checked |
|---|---|---|
| `api/contract.http` + `api/http-client.env.json` | 25 requests checking the backend contract: 3 pagination styles, sort/filter/totals, create/update/delete, 409, 422 with `path`, duplicate code, fetching labels by id, server-side validation, bulk actions by filter, export job, load test with 1 million rows | `http_requests`: reads all 25 requests + asserts + captures |
| `flows/contract.flow.yaml` | Starts the mock server, runs the requests of `api/contract.http` in order and checks each one, load test checks p95 ≤ 300 ms and 0 errors. Environment `mock` or `custom` (real backend) | `flow_outline`: valid |
| `flows/dev-check.flow.yaml` | Pre-commit check: lint, typecheck, unit tests + coverage (Q7 threshold), build + size budget, calls the contract flow | `flow_outline`: valid |
| `flows/gallery-smoke.flow.yaml` + `flows/data/gallery-pages.json` | Opens the gallery in Chrome via Reins; for each component × 3 themes: reads the accessibility tree, catches `UI…` runtime errors, catches interactive elements without a name, takes screenshots | `flow_outline`: valid |
| `flows/gallery-focus.flow.yaml` + `flows/data/gallery-focus.json` | The quick form of `gallery-smoke` for the pages being worked on: the listed pages at 320 and 1440 px, crisp light and soft dark, same checks, no screenshots. Browser checks go through flows rather than one Reins call at a time: a flow runs outside the agent's context and only its result is read | run: passes |
| `flows/browser-tests.flow.yaml` + `test/browser/` | Opens `/test/` in Chrome via Reins: tests of code that needs a real DOM (`mountScreen` of `kernway-ui/testing` driving a `<ui-form>`); the page writes `browser-tests: done (N passed, M failed)` into a status region and the flow reads it; `/test/?only=<text>` runs the tests whose name contains the text | run: passes |
| `.kernway/launch.json` | 4 Node debug configurations: currently open test file, all tests, mock server, lint CLI | `debug_configs`: all 4 `ready` |

The files these flows and configurations use all exist: the mock server (`examples/mock-server/server.ts`, its logic in
`mock.ts`, tested in `test/examples/mock.test.ts`), `src/cli/lint.ts`, and the scripts in `package.json`. The mock passes
`flows/contract.flow.yaml` (every request, p95 of the far block well under 300 ms), and `dev-check` runs that flow.

The mock's `GET /__stats` returns `{ requests, routes: { "GET /ui-conformance-items": 2, … }, log: [{ method, url }] }`
(the last 200 requests, its own calls not counted); `DELETE /__stats` starts the count again.

## 2. Test suite (decided: TypeScript only, 0 external libraries)

- **Unit tests:** `node --test`. Built into Node, 0 dependencies. Node ≥ 22.18 runs `.ts` files directly
  (the dev machine has Node 26), so tests need no build step.
- **Coverage:** kernway's `coverage_run` picks the V8 engine automatically when `package.json` has a `test` script that is not
  jest/vitest. Green/red gutter marks show up right in the editor (`coverage_in_editor`).
- **Debugging tests:** set a breakpoint, pick "Tests: current file", run `debug_start`. Kernway uses
  vscode-js-debug and source maps back to the right `.ts` file.
- **Browser tests** (component, e2e, responsive): Reins drives Chrome, kernway flows orchestrate.
  No additional driver or test library. Tests that need a DOM live in `test/browser/` (plain async
  functions that throw), run by the page at `/test/` and read by `flows/browser-tests.flow.yaml`.
- **a11y and layout checks:** a checker written in TS, run inside the gallery page when `?check=1` is set. It writes
  its results into a `role="status"` region on the page. The flow reads this region via `reins_snapshot`, so no
  `reins_eval` is needed and no script run has to be approved.
- **Image comparison:** a TS script compares `reins_screenshot` captures against baseline images, reading PNG with `node:zlib`.

`package.json` scripts the flows need: `lint`, `typecheck`, `test`, `build`, `size`, `dev` (gallery on port
4200 + mock server on port 4100).

## 3. Acceptance tests ↔ kernway tools

| Test group (`roadmap.md`) | Run with | Notes |
|---|---|---|
| S1–S6 schema, C3 DSL ceiling | `node --test` + `npm run lint`, in `dev-check` | Debug with "Lint CLI: examples" |
| S3 one validator in two places | `node --test` (Node) + gallery in Chrome (Reins) | Same `conformance/` folder |
| Q7 test coverage | `coverage_run`, `coverage_report` for `src/schema`, `src/form` | Threshold lives in `dev-check` |
| Q4, V9, budget in architecture section 3.4 | `npm run size` in `dev-check` | Hand-written script, measures gzip of `dist/` |
| D5 contract, contract 2.1 | `flows/contract.flow.yaml` (`http_run`, `http_load`) | Hand the whole `api/` + flow to the backend team to run themselves with the `custom` env |
| C1, C2, C7 dependent dropdowns, server-side validation | `debug_events` (probe `http-out`) or count requests at the mock server | Counting the exact number of requests is the core of these tests |
| T2, A3, A5 request count, request cancellation | Mock server logs requests; the flow reads the log via `http_run` to the mock's `/__stats` endpoint | The mock server must have `/__stats` (added to W1's work) |
| Q1, T10, gallery a11y | `flows/gallery-smoke.flow.yaml`: accessibility tree + in-page a11y checker results | |
| RS1–RS3 responsive | `gallery-smoke` runs each page at 7 widths via the `?width=` parameter (components size to their container, so the gallery frame is enough); `ui-shell` follows the viewport, so resize the Chrome window | |
| V8 screenshot comparison | `reins_screenshot` in `gallery-smoke` + TS image comparison script | |
| T1, A2, A8 speed, memory leaks | Chrome DevTools / `reins_eval` measuring `PerformanceObserver`, heap | `reins_eval` needs human approval (risk level 3) or a permission for `127.0.0.1` in Reins' `policy.toml` |
| R1–R14 reference app | `flows/reference-apps.flow.yaml`: each app of `examples/apps` (R1–R5, R7, R8 so far) at 375 and 1440 px; the backend in `test/examples/apps.test.ts` | R1–R5, R7, R8 |

Supporting tools while coding:

| Task | Tool |
|---|---|
| Find code, who calls whom | `code_search`, `code_explore`, `code_symbols` (index updates itself) |
| Compile / lint errors in the editor | `code_problems`, `code_fixes` |
| Check sample JSON schema files while typing | `json_validate` with `$schema` pointing to the kernway-ui meta-schema (W1 generates `schemas/ui-schema.schema.json`) |
| Query inside a large schema | `json_query` (JSONPath) |
| Try individual mock server APIs by hand | HTTP window, file `api/contract.http` |
| Run the mock server, view logs | `run_task`, `run_wait` (wait for the "listening" line), `run_output` |
| Save a restore point before a large change | `local_history_checkpoint`, `local_history_diff` |

## 4. Work loop

1. **Inner loop (every edit):** run "Tests: current file" (debug when needed), turn on coverage in the
   editor to see lines without tests.
2. **Before committing:** run the `dev-check` flow; if a step fails, fix it and rerun from that step
   (`flow_run_file` with `from: N`), not the whole flow.
3. **Adding a new component:** add one line to `flows/data/gallery-pages.json`; the `gallery-smoke` flow
   checks it in 3 themes automatically.
4. **Turning trial actions into tests:** an agent tries out a reference screen with the tools, kernway records it; a
   reviewer replaces hard-coded values with input/data, marks `check:`, and saves it as `flows/<screen>.flow.yaml`.
5. **CI:** `kernway-ultimate flow run dev-check --yes --junit out.xml`; results land in `flows/runs/`
   (already outside Git).

## 5. Known limitations
| Limitation | Workaround |
|---|---|
| Kernway can only debug JS running in Node | Keep logic (schema, form, data client, reactive) DOM-independent so it can be debugged in kernway; for code running in the page, use Chrome's built-in DevTools |
| Reins drives a real Chrome, so the machine needs Chrome | Run browser flows on the dev machine or a CI machine with Chrome installed |
| Changing the viewport size | Components: the `?width=` frame in the gallery. `ui-shell` and floorplans: Chrome window set to each width |

## 6. Upgrading Reins (whatever is missing goes into Reins, no external libraries)

Reins currently has 15 tools, uses only the `Page`, `DOM`, `Accessibility` domains of the Chrome DevTools Protocol,
and already runs headless (`--headless=new`). To cover the whole kernway-ui acceptance table, Reins
needs the following tools (code in `kernway-studio-ultimate/reins`):

| New tool | What it does | CDP | Risk level | Needed for |
|---|---|---|---|---|
| `reins_viewport` | Set viewport size, device pixel ratio, mobile mode, touch (`pointer: coarse`, `hover: none`), landscape | `Emulation.setDeviceMetricsOverride`, `Emulation.setTouchEmulationEnabled`, `Emulation.setEmitTouchEventsForMouse` | 0 | RS1–RS3, RS5, viewport-driven `ui-shell` |
| `reins_media` | Emulate `prefers-color-scheme`, `prefers-reduced-motion`, `forced-colors`, `prefers-contrast`, `print` media | `Emulation.setEmulatedMedia` | 0 | V5–V8, RS7, `auto` theme |
| `reins_network` | List requests since a marker: URL, method, status, timing, **canceled or not**, from cache or not | `Network.enable` + the `requestWillBeSent`, `loadingFinished`, `loadingFailed` (`canceled`) events | 0 | T2, A3, A5, C1, C2, C7 (counting requests, canceled requests) |
| `reins_throttle` | Slow CPU (e.g. 4x), slow network or **offline** | `Emulation.setCPUThrottlingRate`, `Network.emulateNetworkConditions` | 0 | A2 (INP with 4x CPU slowdown), offline behavior in `components.md` section 7, C8 (resumable upload) |
| `reins_metrics` | JS heap, DOM node count, listener count, layout count; optional garbage collection before measuring | `Performance.getMetrics`, `HeapProfiler.collectGarbage`, `DOMDebugger.getEventListeners` | 0 | A8 (memory leaks), T1 (heap while scrolling 1 million rows) |
| `reins_console` | Console logs and uncaught JS errors (with stack) since a marker | `Runtime.consoleAPICalled`, `Runtime.exceptionThrown` | 0 | Every flow: catch runtime errors instead of scanning the page for `UI…` text |
| `reins_upload` | Assign files (paths inside the project folder) to a file input | `DOM.setFileInputFiles` | 1 | `ui-file`, `ui-image`, `ui-import`, C8, C9 |
| `reins_screenshot` (extended) | Capture the full page or a single element (`ref`); save to the flow run's files; compare with a baseline (`baseline`), return the difference ratio + an image marking the differences | `Page.captureScreenshot` (`clip`, `captureBeyondViewport`) | 0 | V8, screenshots per theme × density × width × text direction |
| `reins_open` (extended) | `headless: true` option for CI | already in `chrome.rs` | 2 | Running browser flows on CI |
| `reins_close` | No code change needed: just restart `reins browser` with the new build (see below) | | 1 | |

Order of work, by when kernway-ui needs it:
1. **Batch 1 (done 2026-12-03, not yet committed on the Reins side):** `reins_viewport`, `reins_media`, `reins_console`,
   `reins_screenshot` capturing the full page (`full_page`) or one element (`ref`). Chrome keeps painting when the window
   is covered or the screen is locked (flag `--disable-backgrounding-occluded-windows`…). Live test:
   `reins/tests/live.rs` → `viewport_media_console_and_pictures`. Comparison with baseline images is done by a
   TS script in kernway-ui (`node:zlib` reads PNG), not in Reins.
   Since then every call is checked against the tool's schema first (`mcp.rs` `check_args`): a missing required
   argument, a wrong type or an unknown name (`value` for `text`) is an error naming what the tool takes, instead of
   typing nothing and still clearing the field.
   `reins_history` (level 1) goes back or forward in the tab's history (`Page.navigateToHistoryEntry`); entries a page
   added with `pushState` count, so a flow can check that Back restores a table's query (T2). Live test:
   `back_and_forward_go_through_the_tabs_history`.
2. **Once the data client and `ui-table` exist:** `reins_network`, `reins_throttle`.
3. **When measuring performance and memory:** `reins_metrics`.
4. **When building `ui-file` / `ui-import` (W2):** `reins_upload`.

**Capturing while the screen is locked:** Chrome with a window stops painting when the screen is locked or turned off. Reins now sets
flags that keep Chrome painting, but the most reliable option is still running Reins headless
(`REINS_HEADLESS=1`): Chrome paints in memory and needs no screen. If a capture command hangs, Reins reports the
reason and how to fix it.

**Where Reins lives and how it is updated (since 2026-12-03):** Reins is a separate program. kernway's `reins` module
runs `reins mcp` as a child process, so changing Reins does not require rebuilding kernway.
- Release build: sits next to kernway in the app (`Kernway Studio Ultimate.app/Contents/MacOS/reins`).
- Dev build: `reins/install.sh` installs into kernway's tool store (`<kernway config folder>/tools/reins/reins`)
  and points `~/.reins/bin/reins` to it. Kernway runs the newer of the two builds.
- Reins data (Chrome profile, `policy.toml`, logs, socket) stays in `~/.reins/`.
- `reins browser` rejects commands from a different Reins build and says it needs restarting, so there is no more silent mismatch.

**`reins_close` asks for level-3 approval:** because the running `reins browser` is an old build (before 2026-12-02). The current
code rates it level 1. kernway-ui flows do not close tabs: each run opens a new tab.

Each new tool has its own tests in Reins and a self-check flow in `selftest/flows/` of kernway studio
ultimate, like the other modules.
