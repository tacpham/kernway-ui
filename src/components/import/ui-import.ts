/**
 * <ui-import>: rows from a file into a resource (components.md 5), symmetric with the table's export:
 *
 *   const imp = document.createElement("ui-import");
 *   imp.schema = customerSchema;   // its `resource`, fields, titles and rules
 *   imp.data = client;             // a UiDataClient
 *   imp.addEventListener("ui-import-done", (e) => console.log(e.detail.report));
 *
 * 1. Pick a CSV, TSV, XLSX or JSON file (or drop it).
 * 2. Match its columns to fields: guessed by name, editable; kept as a template (per resource, in
 *    `stateStore`) for the next file. Required fields must be matched.
 * 3. Preview: every row checked with the schema itself; an invalid cell is marked with its message
 *    and can be fixed in place. Rows still invalid are left out.
 * 4. Duplicates (when the adapter has server imports): skip, overwrite or report an error, found by
 *    a key field (the schema's `x-ui-unique` one by default).
 * 5. Import: a server job (backend-contract.md 9) with progress and Cancel; without one, the rows
 *    are created one by one. Then the report: counts, the failed rows, the server's file of them.
 * The resource's tables and selects read it again afterwards (`UiDataClient.invalidate`).
 */
import { UiProblem } from "../../core/problem.ts";
import type { UiDataClient } from "../../data/client.ts";
import { followJob } from "../../data/jobs.ts";
import type { UiImportReport, UiRecord } from "../../data/types.ts";
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { localStateStore, type UiStateStore } from "../../dom/state-store.ts";
import type { UiSchema } from "../../schema/types.ts";
import { guessMapping, importFields, importRows, mappingTemplate, unmappedRequired, type UiImportField, type UiImportMapping, type UiImportRow, type UiImportTemplate } from "./import-map.ts";
import { readImportFile, type UiImportTable } from "./import-parse.ts";
import { mappingTable, markRow, previewTable, reportView } from "./import-view.ts";

type Step = "file" | "map" | "preview" | "running" | "done";
type Duplicates = "skip" | "overwrite" | "error";

const PAGE = 50;

export class UiImport extends HTMLElement {
  readonly #id = uid("ui-import");
  #schema: UiSchema | null = null;
  #client: UiDataClient | null = null;
  #stateStore: UiStateStore = localStateStore;
  #step: Step = "file";
  #problem = "";
  #table: UiImportTable | null = null;
  #mapping: UiImportMapping = [];
  #rows: UiImportRow[] = [];
  #onlyErrors = false;
  #shown = PAGE;
  #duplicates: Duplicates = "skip";
  #key: string | null = null;
  #controller: AbortController | null = null;
  #progress = "";
  #report: UiImportReport | null = null;
  #reportUrl: string | null = null;

  get schema(): UiSchema | null {
    return this.#schema;
  }
  set schema(s: UiSchema | null) {
    this.#schema = s;
    this.#key = s ? (Object.entries(s.properties ?? {}).find(([, p]) => p["x-ui-unique"])?.[0] ?? null) : null;
    this.reset();
  }

  get data(): UiDataClient | null {
    return this.#client;
  }
  set data(c: UiDataClient | null) {
    this.#client = c;
    this.#draw();
  }

  /** Where mapping templates are kept (default localStorage). */
  get stateStore(): UiStateStore {
    return this.#stateStore;
  }
  set stateStore(s: UiStateStore) {
    this.#stateStore = s;
  }

  /** Back to the first step (a running import is cancelled). */
  reset(): void {
    this.#controller?.abort(new Error("reset"));
    this.#step = "file";
    this.#table = null;
    this.#problem = "";
    this.#report = null;
    this.#draw();
  }

  connectedCallback(): void {
    this.classList.add("ui-import");
    this.#draw();
  }

  disconnectedCallback(): void {
    this.#controller?.abort(new Error("removed"));
  }

  /** Reads `file` and goes on to the mapping (used by the file input and by drop). */
  async load(file: File): Promise<void> {
    const schema = this.#schema;
    if (!schema) return;
    try {
      const table = await readImportFile(file);
      if (!table.headers.length) throw new Error(t(this.#locale, "ui.import.empty"));
      this.#table = table;
      const template = (this.#stateStore.get(this.#templateKey()) ?? {}) as UiImportTemplate;
      this.#mapping = guessMapping(table.headers, importFields(schema), template);
      this.#problem = "";
      this.#step = "map";
    } catch (err) {
      this.#problem = t(this.#locale, "ui.import.unreadable", { name: file.name, reason: err instanceof Error ? err.message : String(err) });
    }
    this.#draw();
  }

  get #locale(): string {
    return localeOf(this);
  }

  get #resource(): string {
    return String((this.#schema as Record<string, unknown> | null)?.["resource"] ?? "");
  }

  #templateKey(): string {
    return `ui-import:${this.#resource}:mapping`;
  }

  #fields(): UiImportField[] {
    return this.#schema ? importFields(this.#schema) : [];
  }

  #check(): void {
    const words: [string, string] = [t(this.#locale, "ui.value.yes"), t(this.#locale, "ui.value.no")];
    this.#rows = this.#schema && this.#table ? importRows(this.#schema, this.#table, this.#mapping, words) : [];
  }

  #button(label: string, run: () => void, primary = false): HTMLButtonElement {
    const b = el("button", { type: "button", class: "ui-button" }, label);
    if (primary) b.dataset["uiPrimary"] = "";
    b.addEventListener("click", run);
    return b;
  }

  #go(step: Step): void {
    this.#step = step;
    this.#draw();
    this.querySelector<HTMLElement>(".ui-import__heading")?.focus();
  }

  #draw(): void {
    if (!this.isConnected) return;
    const locale = this.#locale;
    const steps: Step[] = ["file", "map", "preview", "done"];
    const at = Math.max(0, steps.indexOf(this.#step === "running" ? "done" : this.#step));
    const heading = el("h3", { class: "ui-import__heading", tabIndex: -1 }, t(locale, "ui.import.step", { n: at + 1, of: steps.length, name: t(locale, `ui.import.step.${steps[at]}`) }));
    const parts: (HTMLElement | string)[] = [heading];
    const status = el("p", { class: "ui-import__status" });
    status.setAttribute("role", "status");
    const actions = el("div", { class: "ui-import__actions" });
    if (this.#step === "file") this.#drawFile(parts);
    else if (this.#step === "map") this.#drawMap(parts, actions);
    else if (this.#step === "preview") this.#drawPreview(parts, actions, status);
    else if (this.#step === "running") {
      status.textContent = this.#progress;
      actions.append(this.#button(t(locale, "ui.import.cancel"), () => this.#controller?.abort(new Error("cancelled"))));
    } else if (this.#report) {
      parts.push(...reportView(locale, this.#report, this.#fields(), this.#reportUrl));
      actions.append(this.#button(t(locale, "ui.import.again"), () => this.reset()));
    }
    if (this.#problem) parts.push(el("p", { class: "ui-import__problem", role: "alert" }, this.#problem));
    this.replaceChildren(...parts, status, actions);
  }

  #drawFile(parts: (HTMLElement | string)[]): void {
    const locale = this.#locale;
    const input = el("input", { type: "file", class: "ui-import__input", accept: ".csv,.tsv,.txt,.json,.xlsx,text/csv,application/json" });
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (file) void this.load(file);
    });
    const zone = el("label", { class: "ui-import__drop" }, el("span", { class: "ui-import__pick" }, t(locale, "ui.import.pick")), el("span", { class: "ui-import__hint" }, t(locale, "ui.import.formats")), input);
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.dataset["uiOver"] = "";
    });
    zone.addEventListener("dragleave", () => delete zone.dataset["uiOver"]);
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      delete zone.dataset["uiOver"];
      const file = e.dataTransfer?.files[0];
      if (file) void this.load(file);
    });
    parts.push(zone);
  }

  #drawMap(parts: (HTMLElement | string)[], actions: HTMLElement): void {
    const locale = this.#locale;
    const table = this.#table!;
    const fields = this.#fields();
    const missing = unmappedRequired(fields, this.#mapping);
    parts.push(
      el("p", {}, t(locale, "ui.import.mapHelp", { rows: new Intl.NumberFormat(locale).format(table.rows.length) })),
      el(
        "div",
        { class: "ui-import__scroll" },
        mappingTable(locale, table, fields, this.#mapping, (i, f) => {
          this.#mapping = this.#mapping.map((m, k) => (k === i ? f : m === f && f ? null : m));
          this.#draw();
          this.querySelectorAll<HTMLSelectElement>(".ui-import__field")[i]?.focus();
        }),
      ),
    );
    if (missing.length) parts.push(el("p", { class: "ui-import__problem" }, t(locale, "ui.import.missing", { fields: missing.map((f) => f.title) })));
    const next = this.#button(
      t(locale, "ui.import.next"),
      () => {
        this.#stateStore.set(this.#templateKey(), { ...((this.#stateStore.get(this.#templateKey()) ?? {}) as UiImportTemplate), ...mappingTemplate(table.headers, this.#mapping) });
        this.#check();
        this.#shown = PAGE;
        this.#onlyErrors = this.#rows.some((r) => r.errors.length);
        this.#go("preview");
      },
      true,
    );
    next.disabled = missing.length > 0;
    actions.append(this.#button(t(locale, "ui.import.back"), () => this.reset()), next);
  }

  #drawPreview(parts: (HTMLElement | string)[], actions: HTMLElement, status: HTMLElement): void {
    const locale = this.#locale;
    const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
    const fields = this.#fields();
    const all = this.#rows.map((_, i) => i);
    const bad = all.filter((i) => this.#rows[i]!.errors.length);
    const order = (this.#onlyErrors && bad.length ? bad : all).slice(0, this.#shown);
    const summary = (): string => {
      const n = this.#rows.filter((r) => r.errors.length).length;
      return t(locale, n ? "ui.import.checkedErrors" : "ui.import.checked", { rows: fmt(this.#rows.length), bad: fmt(n) });
    };
    status.textContent = summary();
    const only = el("input", { type: "checkbox", checked: this.#onlyErrors, disabled: !bad.length });
    only.addEventListener("change", () => {
      this.#onlyErrors = only.checked;
      this.#shown = PAGE;
      this.#draw();
    });
    parts.push(el("label", { class: "ui-import__only" }, only, t(locale, "ui.import.onlyErrors")));
    const table = previewTable(locale, this.#id, this.#table!, this.#mapping, fields, this.#rows, order, (r, i, value, tr) => {
      const cells = this.#table!.rows[r]!;
      cells[i] = value === "" ? null : value;
      const words: [string, string] = [t(locale, "ui.value.yes"), t(locale, "ui.value.no")];
      this.#rows[r] = importRows(this.#schema!, { headers: this.#table!.headers, rows: [cells] }, this.#mapping, words)[0]!;
      const byField = new Map(fields.map((f) => [f.field, f]));
      markRow(tr, locale, this.#mapping.filter(Boolean).map((f) => byField.get(f!)), this.#rows[r]!);
      status.textContent = summary();
      send.textContent = sendLabel();
    });
    parts.push(el("div", { class: "ui-import__scroll" }, table));
    const left = (this.#onlyErrors && bad.length ? bad : all).length - order.length;
    if (left > 0) {
      parts.push(
        this.#button(t(locale, "ui.import.more", { count: fmt(Math.min(PAGE, left)) }), () => {
          this.#shown += PAGE;
          this.#draw();
        }),
      );
    }
    const adapter = this.#client?.adapter;
    if (adapter?.startImport && adapter.job) parts.push(this.#duplicateChoice(fields));
    const sendLabel = (): string => {
      const ok = this.#rows.filter((r) => !r.errors.length).length;
      return t(locale, ok < this.#rows.length ? "ui.import.sendSome" : "ui.import.send", { count: fmt(ok), left: fmt(this.#rows.length - ok) });
    };
    const send = this.#button(sendLabel(), () => void this.#send(), true);
    actions.append(this.#button(t(locale, "ui.import.back"), () => this.#go("map")), send);
  }

  #duplicateChoice(fields: readonly UiImportField[]): HTMLElement {
    const locale = this.#locale;
    const name = `${this.#id}-duplicates`;
    const box = el("fieldset", { class: "ui-import__duplicates" }, el("legend", {}, t(locale, "ui.import.duplicates")));
    for (const d of ["skip", "overwrite", "error"] as Duplicates[]) {
      const radio = el("input", { type: "radio", name, value: d, checked: this.#duplicates === d });
      radio.addEventListener("change", () => (this.#duplicates = d));
      box.append(el("label", {}, radio, t(locale, `ui.import.duplicates.${d}`)));
    }
    const key = el("select", { class: "ui-control" });
    key.setAttribute("aria-label", t(locale, "ui.import.key"));
    for (const f of fields) key.append(el("option", { value: f.field, selected: f.field === this.#key }, f.title));
    if (!this.#key && fields[0]) this.#key = fields[0].field;
    key.addEventListener("change", () => (this.#key = key.value));
    box.append(el("label", {}, t(locale, "ui.import.key"), key));
    return box;
  }

  async #send(): Promise<void> {
    const client = this.#client;
    const resource = this.#resource;
    if (!client || !resource) return;
    const locale = this.#locale;
    const fmt = (n: number): string => new Intl.NumberFormat(locale).format(n);
    // The rows sent, and their numbers in the file (the report speaks of those).
    const sent: [number, UiRecord][] = this.#rows.flatMap((r, i) => (r.errors.length ? [] : [[i + 1, r.record] as [number, UiRecord]]));
    const controller = (this.#controller = new AbortController());
    const progress = (done: number | undefined): void => {
      this.#progress = t(locale, "ui.import.running", { count: fmt(sent.length), percent: done === undefined ? "…" : `${Math.round(done * 100)}%` });
      const status = this.querySelector(".ui-import__status");
      if (status) status.textContent = this.#progress;
    };
    progress(undefined);
    this.#reportUrl = null;
    this.#go("running");
    let report: UiImportReport;
    try {
      const adapter = client.adapter;
      if (adapter.startImport && adapter.job) {
        const request = { rows: sent.map(([, r]) => r), duplicates: this.#duplicates, ...(this.#key ? { key: this.#key } : {}) };
        const { jobId } = await adapter.startImport(resource, request, { signal: controller.signal });
        const job = await followJob(adapter, jobId, { signal: controller.signal, onProgress: (j) => progress(j.progress) });
        if (job.status !== "done" || !job.result?.report) throw new Error(job.error?.detail ?? job.error?.title ?? t(locale, `ui.import.job.${job.status}`));
        report = { ...job.result.report, failed: job.result.report.failed.map((f) => ({ ...f, row: sent[f.row - 1]?.[0] ?? f.row })) };
        this.#reportUrl = job.result.url;
      } else {
        // No server import: one create per row.
        report = { done: 0, failed: [] };
        for (const [k, [row, record]] of sent.entries()) {
          controller.signal.throwIfAborted();
          try {
            await client.save(resource, record);
            report.done++;
          } catch (err) {
            const errors = err instanceof UiProblem && err.errors.length ? err.errors : [{ path: "", code: "unknown", params: { reason: err instanceof Error ? err.message : String(err) } }];
            report.failed.push(...errors.map((e) => ({ row, ...e })));
          }
          progress((k + 1) / sent.length);
        }
      }
    } catch (err) {
      this.#problem = controller.signal.aborted ? t(locale, "ui.import.cancelled") : t(locale, "ui.import.error", { reason: err instanceof Error ? err.message : String(err) });
      this.#step = "preview";
      this.#draw();
      return;
    } finally {
      client.invalidate(resource);
    }
    this.#report = report;
    this.#problem = "";
    this.#go("done");
    this.dispatchEvent(new CustomEvent("ui-import-done", { bubbles: true, detail: { report } }));
  }
}

if (!customElements.get("ui-import")) customElements.define("ui-import", UiImport);
