/**
 * UiDataClient: every component asks it, never the adapter directly (architecture.md 5).
 * - The same call made twice while the first is running goes out once.
 * - Results are cached by resource + query; a write to a resource drops its cached reads, and
 *   `revision(resource)` (a signal) lets tables and selects re-read.
 * - A call whose every caller went away (its signals aborted) is cancelled on the wire.
 * - Labels of chosen ids are asked for in one batch (`filter[id][in]=5,9`), whatever asks for them.
 * - `patch` with `optimistic` shows a change in every cached read before the server answers, and
 *   takes it back if the server says no.
 * - The caches are bounded: past `maxReads` reads (200) and `maxLabels` labels (10,000) the least
 *   recently used go, so scrolling through a million rows does not keep them all.
 * - `receive(change)` takes a change made elsewhere (real time, backend-contract.md 12): an update
 *   or a delete drops the resource's cached reads (tables re-read in place); a creation only tells
 *   the listeners (`onChange`), so a table can offer "3 new records" instead of moving rows under
 *   the person. The echo of this client's own writes (same id, version not newer) is ignored.
 */
import { signal, type UiSignal, type UiReadonlySignal } from "../core/signal.ts";
import type { UiActionResult, UiAdapter, UiId, UiListQuery, UiPage, UiRecord, UiSelectionRequest } from "./types.ts";
import type { UiError } from "../schema/types.ts";

interface Entry {
  promise: Promise<UiPage>;
  controller: AbortController;
  waiting: number;
  settled: boolean;
  /** The page, once it came: what `patch` changes in place. */
  page?: UiPage;
}

export interface UiOption {
  id: UiId;
  label: string;
}

export interface UiOptionsQuery {
  filter?: UiListQuery["filter"];
  q?: string;
  limit?: number;
  /** The record field shown as the label (default "label", then "name"). */
  labelField?: string;
  /** The order, as the list's `sort` ("position", "-createdAt"; default the label). */
  sort?: string;
  signal?: AbortSignal;
}

const labelOf = (r: UiRecord, field?: string): string => String(r[field ?? "label"] ?? r["label"] ?? r["name"] ?? r["id"]);

/** A change made elsewhere (backend-contract.md 12). */
export interface UiChange {
  resource: string;
  op: "create" | "update" | "delete";
  id: UiId;
  version?: number;
}

export interface UiDataClientOptions {
  /** Cached list reads kept (default 200); ones still loading are never dropped. */
  maxReads?: number;
  /** Cached labels of ids kept (default 10,000). */
  maxLabels?: number;
}

export class UiDataClient {
  readonly adapter: UiAdapter;
  readonly #maxReads: number;
  readonly #maxLabels: number;
  readonly #reads = new Map<string, Entry>();
  readonly #labels = new Map<string, string>();
  readonly #revisions = new Map<string, UiSignal<number>>();
  #batch = new Map<string, { ids: Set<string>; field: string | undefined; done: Promise<void> | null }>();
  readonly #listeners = new Set<(c: UiChange) => void>();
  /** This client's own writes, `resource:id` → the version written (Infinity: deleted). */
  readonly #own = new Map<string, number>();

  constructor(adapter: UiAdapter, opts: UiDataClientOptions = {}) {
    this.adapter = adapter;
    this.#maxReads = opts.maxReads ?? 200;
    this.#maxLabels = opts.maxLabels ?? 10_000;
  }

  /** Keeps a label, dropping the least recently used past the bound. */
  #label(key: string, label: string): void {
    this.#labels.delete(key);
    this.#labels.set(key, label);
    for (const k of this.#labels.keys()) {
      if (this.#labels.size <= this.#maxLabels) break;
      this.#labels.delete(k);
    }
  }

  /** Grows each time `resource` is written through this client. */
  revision(resource: string): UiReadonlySignal<number> {
    let s = this.#revisions.get(resource);
    if (!s) this.#revisions.set(resource, (s = signal(0)));
    return s;
  }

  /** A list read, shared and cached. */
  list(resource: string, query: UiListQuery = {}, opts: { signal?: AbortSignal } = {}): Promise<UiPage> {
    const key = `${resource}?${JSON.stringify(query)}`;
    let e = this.#reads.get(key);
    if (!e) {
      const controller = new AbortController();
      const entry: Entry = { controller, waiting: 0, settled: false, promise: Promise.resolve({ items: [] }) };
      entry.promise = this.adapter.list(resource, query, { signal: controller.signal }).then(
        (page) => {
          entry.settled = true;
          entry.page = page;
          for (const r of page.items) if (r["id"] !== undefined) this.#label(`${resource}:${String(r["id"])}`, labelOf(r));
          return page;
        },
        (err: unknown) => {
          entry.settled = true;
          this.#reads.delete(key);
          throw err;
        },
      );
      this.#reads.set(key, (e = entry));
      for (const [k, old] of this.#reads) {
        if (this.#reads.size <= this.#maxReads) break;
        if (old.settled) this.#reads.delete(k);
      }
    } else {
      // Just used: the last to go.
      this.#reads.delete(key);
      this.#reads.set(key, e);
    }
    const entry = e;
    if (!opts.signal) return entry.promise;
    if (opts.signal.aborted) return Promise.reject(opts.signal.reason);
    entry.waiting++;
    return new Promise<UiPage>((resolve, reject) => {
      const onAbort = (): void => {
        entry.waiting--;
        if (entry.waiting === 0 && !entry.settled) {
          entry.controller.abort(opts.signal?.reason);
          this.#reads.delete(key);
        }
        reject(opts.signal?.reason);
      };
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      entry.promise.then(
        (v) => {
          opts.signal?.removeEventListener("abort", onAbort);
          entry.waiting--;
          resolve(v);
        },
        (err: unknown) => {
          opts.signal?.removeEventListener("abort", onAbort);
          entry.waiting--;
          reject(err);
        },
      );
    });
  }

  /** Options for a select: `{ id, label }`, only the two fields asked for. */
  async options(resource: string, q: UiOptionsQuery = {}): Promise<UiOption[]> {
    const field = q.labelField ?? "label";
    const query: UiListQuery = { limit: q.limit ?? 100, fields: ["id", field], sort: q.sort ?? field };
    if (q.filter) query.filter = q.filter;
    if (q.q) query.q = q.q;
    const page = await this.list(resource, query, q.signal ? { signal: q.signal } : {});
    return page.items.map((r) => {
      const option = { id: r["id"] as UiId, label: labelOf(r, field) };
      this.#label(`${resource}:${String(option.id)}`, option.label);
      return option;
    });
  }

  /** The label of a chosen id: from the cache, or asked for with the other ids of this tick. */
  async label(resource: string, id: UiId, labelField?: string): Promise<string> {
    const key = `${resource}:${String(id)}`;
    const known = this.#labels.get(key);
    if (known !== undefined) return known;
    let b = this.#batch.get(resource);
    if (!b) this.#batch.set(resource, (b = { ids: new Set(), field: labelField, done: null }));
    b.ids.add(String(id));
    b.done ??= Promise.resolve().then(async () => {
      const batch = this.#batch.get(resource);
      this.#batch.delete(resource);
      if (!batch) return;
      const field = batch.field ?? "label";
      const page = await this.adapter.list(resource, { filter: { id: { in: [...batch.ids] } }, fields: ["id", field], limit: batch.ids.size });
      for (const r of page.items) this.#label(`${resource}:${String(r["id"])}`, labelOf(r, field));
    });
    await b.done;
    return this.#labels.get(key) ?? String(id);
  }

  get(resource: string, id: UiId, opts: { signal?: AbortSignal } = {}): Promise<UiRecord> {
    return this.adapter.get(resource, id, opts);
  }

  /** Creates (no `id`) or updates (with `id` and `version`); cached reads of the resource are dropped. */
  async save(resource: string, data: UiRecord): Promise<UiRecord> {
    const id = data["id"] as UiId | undefined;
    const saved = id === undefined ? await this.adapter.create(resource, data) : await this.adapter.update(resource, id, data, Number(data["version"] ?? 0));
    this.#wrote(resource, saved);
    this.#changed(resource);
    return saved;
  }

  /**
   * Changes some fields of `record` (which carries `id` and `version`). With `optimistic`, every
   * cached read holding the record shows the change at once (the revision grows, so tables re-read
   * from the cache, without a request); if the write fails the old rows come back and the error is
   * thrown. Either way, after the server answers, cached reads are dropped and read again.
   */
  async patch(resource: string, record: UiRecord, change: UiRecord, opts: { optimistic?: boolean } = {}): Promise<UiRecord> {
    const id = record["id"] as UiId;
    const undo: (() => void)[] = [];
    if (opts.optimistic) {
      for (const [key, entry] of this.#reads) {
        if (!key.startsWith(`${resource}?`) || !entry.page) continue;
        const items = entry.page.items;
        items.forEach((row, i) => {
          if (row["id"] !== id) return;
          items[i] = { ...row, ...change };
          undo.push(() => (items[i] = row));
        });
      }
      if (undo.length) this.#bump(resource);
    }
    try {
      const saved = await this.adapter.update(resource, id, { ...record, ...change }, Number(record["version"] ?? 0));
      this.#wrote(resource, saved);
      this.#changed(resource);
      return saved;
    } catch (err) {
      for (const back of undo) back();
      if (undo.length) this.#bump(resource);
      throw err;
    }
  }

  async remove(resource: string, id: UiId, version: number): Promise<void> {
    await this.adapter.remove(resource, id, version);
    this.#own.set(`${resource}:${String(id)}`, Infinity);
    this.#changed(resource);
  }

  /** Early checks of some fields on the server (backend-contract.md 11); none when the adapter has none. */
  async check(resource: string, request: { fields: string[]; data: unknown; id?: UiId }, signal?: AbortSignal): Promise<UiError[]> {
    if (!this.adapter.validate) return [];
    return (await this.adapter.validate(resource, request, signal ? { signal } : {})).errors ?? [];
  }

  /**
   * A bulk action on the selected rows (`POST /{resource}/actions/{name}`); the resource is read
   * again afterwards, whatever the outcome. Null when the adapter has no actions.
   */
  async action(resource: string, name: string, selection: UiSelectionRequest): Promise<UiActionResult | null> {
    if (!this.adapter.action) return null;
    try {
      return await this.adapter.action(resource, name, selection);
    } finally {
      this.#changed(resource);
    }
  }

  /**
   * `resource` changed outside this client (an import, a server job): its cached reads and labels
   * are dropped and its revision grows, so tables and selects read it again.
   */
  invalidate(resource: string): void {
    this.#changed(resource);
  }

  /** What the caches hold now (for ui-devtools): each list read and the number of labels. */
  inspect(): { reads: { key: string; loading: boolean; waiting: number; rows: number; total?: number }[]; labels: number } {
    return {
      reads: [...this.#reads].map(([key, e]) => ({ key, loading: !e.settled, waiting: e.waiting, rows: e.page?.items.length ?? 0, ...(e.page?.total !== undefined ? { total: e.page.total } : {}) })),
      labels: this.#labels.size,
    };
  }

  /** Listens to changes made elsewhere (see `receive`); returns the way to stop. */
  onChange(listener: (change: UiChange) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** A change made elsewhere: re-read what it touches, tell the listeners. */
  receive(change: UiChange): void {
    const key = `${change.resource}:${String(change.id)}`;
    const mine = this.#own.get(key);
    // Our own write coming back: a delete we made, or a version we wrote (or older).
    if (mine !== undefined && (change.op === "delete" ? mine === Infinity : change.version !== undefined && change.version <= mine)) return;
    if (change.op !== "create") this.#changed(change.resource);
    for (const listener of [...this.#listeners]) listener(change);
  }

  #wrote(resource: string, saved: UiRecord): void {
    if (saved["id"] === undefined) return;
    this.#own.delete(`${resource}:${String(saved["id"])}`);
    this.#own.set(`${resource}:${String(saved["id"])}`, Number(saved["version"] ?? Infinity));
    for (const k of this.#own.keys()) {
      if (this.#own.size <= 500) break;
      this.#own.delete(k);
    }
  }

  #changed(resource: string): void {
    for (const key of [...this.#reads.keys()]) if (key.startsWith(`${resource}?`)) this.#reads.delete(key);
    for (const key of [...this.#labels.keys()]) if (key.startsWith(`${resource}:`)) this.#labels.delete(key);
    this.#bump(resource);
  }

  #bump(resource: string): void {
    const s = this.revision(resource) as UiSignal<number>;
    s.value = s.peek() + 1;
  }
}
