// R7's transaction log: a million rows made by rule from their position, so nothing is stored. A
// backend over a real database answers the same requests (backend-contract.md 2, 9): rows by
// offset/limit with the exact total, a filter, one row by id, and an export too large for the client
// as a job (progress, cancel, a file to download) written with the framework's own CSV and XLSX code.
import { UiProblem } from "../../src/core/problem.ts";
import { matches } from "../../src/data/memory-adapter.ts";
import type { UiExportRequest, UiFilter, UiJob, UiPage, UiRecord } from "../../src/data/types.ts";
import type { UiServerListQuery } from "../../src/data/list-params.ts";
import { toDelimited } from "../../src/components/table/table-export.ts";
import { columnsFrom } from "../../src/components/table/table-model.ts";
import { toXlsx, XLSX_TYPE } from "../../src/components/table/table-xlsx.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const TYPES = ["payment", "payment", "payment", "refund", "transfer", "fee"] as const;
const STATUSES = ["posted", "posted", "posted", "posted", "pending", "failed"] as const;
const START = Date.UTC(2026, 0, 1);

/** Row `i` (0-based) of the log: the same every time. */
export function ledgerRow(i: number): UiRecord {
  const h = Math.imul(i + 1, 2654435761) >>> 0;
  const type = TYPES[h % TYPES.length]!;
  const cents = ((h >>> 8) % 250_000) + 100;
  return {
    id: i + 1,
    version: 1,
    ref: `TX-${String(i + 1).padStart(7, "0")}`,
    date: new Date(START + i * 29_000).toISOString().slice(0, 19) + "Z",
    account: `ACC-${String((h >>> 4) % 5000).padStart(4, "0")}`,
    type,
    status: STATUSES[(h >>> 12) % STATUSES.length]!,
    amount: (type === "refund" || type === "fee" ? -cents : cents) / 100,
    note: type === "transfer" ? `Transfer to ACC-${String((h >>> 16) % 5000).padStart(4, "0")}` : "",
  };
}

interface LedgerJob {
  job: UiJob;
  file?: { type: string; name: string; bytes: Uint8Array };
  cancelled: boolean;
}

export class UiLedger {
  readonly size: number;
  readonly #schema: UiSchema;
  /** The rows of a filter and search, by their key: a few kept, the oldest dropped. */
  readonly #found = new Map<string, Int32Array>();
  readonly #jobs = new Map<string, LedgerJob>();
  #nextJob = 1;

  constructor(schema: UiSchema, size = 1_000_000) {
    this.#schema = schema;
    this.size = size;
  }

  list(query: UiServerListQuery): UiPage {
    const order = this.#order(query.sort);
    const rows = this.#matching(query.q, query.filter);
    const total = rows ? rows.length : this.size;
    const offset = query.offset ?? ((query.page ?? 1) - 1) * (query.size ?? 20);
    const limit = Math.min(query.limit ?? query.size ?? 20, 500);
    const items: UiRecord[] = [];
    for (let k = offset; k < Math.min(offset + limit, total); k++) {
      const at = order === "desc" ? total - 1 - k : k;
      items.push(ledgerRow(rows ? rows[at]! : at));
    }
    return { items, total, totalExact: true };
  }

  get(id: string): UiRecord {
    const n = Number(id);
    if (!Number.isInteger(n) || n < 1 || n > this.size) throw new UiProblem(404, [], `no transaction ${id}`);
    return ledgerRow(n - 1);
  }

  /** Rows go by date as they go by id; other orders would need an index a log of this size keeps on disk. */
  #order(sort = ""): "asc" | "desc" {
    if (!sort || sort === "id" || sort === "date") return "asc";
    if (sort === "-id" || sort === "-date") return "desc";
    throw new UiProblem(400, [], `the log is sorted by date only, not "${sort}"`);
  }

  /** The positions of the rows a search and filter keep, or null for all rows. */
  #matching(q?: string, filter?: UiFilter): Int32Array | null {
    const empty = !q && (!filter || !Object.keys(filter).length);
    if (empty) return null;
    const key = JSON.stringify([q ?? "", filter ?? {}]);
    const kept = this.#found.get(key);
    if (kept) return kept;
    const needle = q?.toLowerCase();
    const out = new Int32Array(this.size);
    let n = 0;
    for (let i = 0; i < this.size; i++) {
      const row = ledgerRow(i);
      if (needle && !`${row["ref"]} ${row["account"]} ${row["note"]}`.toLowerCase().includes(needle)) continue;
      if (filter && !matches(row, filter)) continue;
      out[n++] = i;
    }
    const found = out.slice(0, n);
    this.#found.set(key, found);
    if (this.#found.size > 8) this.#found.delete(this.#found.keys().next().value!);
    return found;
  }

  startExport(request: UiExportRequest): { jobId: string } {
    if (request.format !== "csv" && request.format !== "xlsx") throw new UiProblem(400, [], `no export as ${request.format}`);
    const jobId = `j${this.#nextJob++}`;
    const entry: LedgerJob = { job: { status: "queued", progress: 0 }, cancelled: false };
    this.#jobs.set(jobId, entry);
    void this.#run(jobId, entry, request).catch((e: unknown) => {
      entry.job = { status: "failed", error: { title: "Export failed", detail: e instanceof Error ? e.message : String(e) } };
    });
    return { jobId };
  }

  has(jobId: string): boolean {
    return this.#jobs.has(jobId);
  }

  job(jobId: string): UiJob {
    const entry = this.#jobs.get(jobId);
    if (!entry) throw new UiProblem(404, [], `no job ${jobId}`);
    return entry.job;
  }

  cancel(jobId: string): void {
    const entry = this.#jobs.get(jobId);
    if (!entry) throw new UiProblem(404, [], `no job ${jobId}`);
    entry.cancelled = true;
    if (entry.job.status === "queued" || entry.job.status === "running") entry.job = { status: "cancelled" };
  }

  file(jobId: string): { type: string; name: string; bytes: Uint8Array } {
    const file = this.#jobs.get(jobId)?.file;
    if (!file) throw new UiProblem(404, [], `no file for job ${jobId}`);
    return file;
  }

  async #run(jobId: string, entry: LedgerJob, request: UiExportRequest): Promise<void> {
    const sel = request.selection;
    let positions: ArrayLike<number>;
    if ("ids" in sel) positions = sel.ids.map((id) => Number(id) - 1).filter((i) => i >= 0 && i < this.size);
    else {
      const rows = this.#matching(sel.q, sel.filter) ?? Int32Array.from({ length: this.size }, (_, i) => i);
      const except = new Set(sel.except.map((id) => Number(id) - 1));
      positions = except.size ? rows.filter((i) => !except.has(i)) : rows;
    }
    const desc = this.#order(request.sort) === "desc";
    const all = new Map(columnsFrom(this.#schema).map((c) => [c.field, c]));
    const columns = request.columns.map((f) => all.get(f)).filter((c) => c !== undefined);
    const rows: UiRecord[] = [];
    entry.job = { status: "running", progress: 0 };
    for (let k = 0; k < positions.length; k++) {
      rows.push(ledgerRow(positions[desc ? positions.length - 1 - k : k]!));
      if (k % 50_000 === 49_999) {
        // Let requests in between: the progress, a cancel.
        await new Promise((r) => setTimeout(r, 0));
        if (entry.cancelled) return;
        entry.job = { status: "running", progress: (k / positions.length) * 0.8 };
      }
    }
    const xlsx = request.format === "xlsx";
    const bytes = xlsx ? await toXlsx(rows, columns) : new TextEncoder().encode(toDelimited(rows, columns, ","));
    if (entry.cancelled) return;
    entry.file = { type: xlsx ? XLSX_TYPE : "text/csv;charset=utf-8", name: `transactions.${request.format}`, bytes };
    entry.job = { status: "done", progress: 1, result: { url: `/ui-jobs/${jobId}/file`, expiresAt: new Date(Date.now() + 3_600_000).toISOString() } };
  }
}
