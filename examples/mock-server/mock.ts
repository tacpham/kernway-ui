/**
 * A mock backend that meets docs/spec/backend-contract.md, for the gallery, the contract flow and
 * request-count tests. No I/O here: `handle(request)` gives the response; server.ts serves it.
 *
 * - `ui-conformance-items` (contract 15): a dozen records from a seed, full read and write, the
 *   schema's own rules checked on save (kernway-ui's validator, the same one the client runs).
 * - `ui-conformance-big`: 1,000,000 read-only rows made on the fly from their index, so a block at
 *   any offset costs the same.
 * - `GET /__stats`: requests counted per route and the last 200 of them (acceptance T2, A3, C1);
 *   `DELETE /__stats` starts the count again. Its own calls are not counted.
 */
import { readListParams, UiListParamError, type UiServerListQuery } from "../../src/data/list-params.ts";
import { aggregates, matches } from "../../src/data/memory-adapter.ts";
import { groupRows } from "../../src/data/group.ts";
import type { UiId, UiRecord } from "../../src/data/types.ts";
import { validate } from "../../src/schema/index.ts";
import type { UiError, UiSchema } from "../../src/schema/types.ts";

export interface UiMockRequest {
  method: string;
  /** Path and query, as the request line has it: "/ui-conformance-items?page=1". */
  url: string;
  body?: unknown;
  /** The raw body of a request that is not JSON (an upload chunk). */
  bytes?: Uint8Array;
}

export interface UiMockResponse {
  status: number;
  body?: unknown;
  /** "application/json" (default), "application/problem+json", "text/csv"; a file's own type for bytes. */
  type?: string;
}

export const ITEMS = "ui-conformance-items";
export const BIG = "ui-conformance-big";
export const BIG_ROWS = 1_000_000;
const MAX = 500;

export const itemSchema: UiSchema = {
  type: "object",
  title: "Conformance item",
  resource: ITEMS,
  required: ["code", "name"],
  properties: {
    id: { type: ["string", "integer"], readOnly: true },
    code: { type: "string", title: "Code", minLength: 1, "x-ui-unique": true, "x-ui-sortable": true, "x-ui-filterable": true },
    name: { type: "string", title: "Name", maxLength: 100 },
    qty: { type: "integer", title: "Quantity", minimum: 0, "x-ui-filterable": true },
    status: { enum: ["active", "archived"], title: "Status", "x-ui-filterable": true },
    createdAt: { type: "string", format: "date-time", title: "Created", readOnly: true, "x-ui-sortable": true },
    label: { type: "string", readOnly: true },
    version: { type: "integer", readOnly: true },
  },
} as UiSchema;

const problem = (status: number, title: string, errors: UiError[] = []): UiMockResponse => ({
  status,
  type: "application/problem+json",
  body: { type: "about:blank", status, title, ...(errors.length ? { errors } : {}) },
});

/** Upload chunks in the mock: small, so a test file has several. */
export const CHUNK = 64 * 1024;
const MAX_UPLOAD = 50 * 1024 * 1024;
const KNOWN = ["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"];

/** A file's type from its first bytes, for the kinds the mock knows. */
function sniff(b: Uint8Array): string | null {
  const at = (sig: number[], from = 0): boolean => sig.every((x, i) => b[from + i] === x);
  if (at([0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (at([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (at([0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (at([0x52, 0x49, 0x46, 0x46]) && at([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (at([0x25, 0x50, 0x44, 0x46])) return "application/pdf";
  return null;
}

/** A small seeded random source (mulberry32), so a seed gives the same data every run. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ["Anchor bolt", "Bracket", "Cable tie", "Desk lamp", "Edge clamp", "Fuse", "Gasket", "Hinge", "Insulator", "Junction box", "Key ring", "Lever arm"];
const BASE_TIME = Date.UTC(2026, 0, 1);

/** Row `i` of the big resource. Code and createdAt rise with the index, so both sorts are the index order. */
function bigRow(i: number): UiRecord {
  const code = `B-${String(i + 1).padStart(7, "0")}`;
  const name = NAMES[i % NAMES.length] as string;
  return { id: i + 1, code, name, qty: i % 100, status: i % 10 === 0 ? "archived" : "active", createdAt: new Date(BASE_TIME + i * 60_000).toISOString(), label: `${code} — ${name}`, version: 1 };
}

const compare = (a: unknown, b: unknown): number => {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
};

interface Job {
  status: "done" | "cancelled";
  csv: string;
  /** An import's outcome (contract 9). */
  report?: { done: number; skipped: number; failed: (UiError & { row: number })[] };
}

export class UiMock {
  readonly #items: UiRecord[] = [];
  readonly #jobs = new Map<string, Job>();
  readonly #uploads = new Map<string, { name: string; size: number; type: string; chunks: Map<number, Uint8Array> }>();
  readonly #files = new Map<string, { name: string; type: string; bytes: Uint8Array }>();
  #nextUpload = 1;
  #nextId = 1;
  #nextJob = 1;
  #clock: number;
  #stats = { requests: 0, routes: {} as Record<string, number>, log: [] as { method: string; url: string }[] };

  constructor(seed = 42, now = Date.UTC(2026, 10, 1)) {
    const rnd = random(seed);
    this.#clock = now;
    for (let i = 0; i < 12; i++) {
      this.#insert({
        code: `C-${String(i + 1).padStart(3, "0")}`,
        name: NAMES[i] as string,
        qty: Math.floor(rnd() * 50),
        status: i % 4 === 3 ? "archived" : "active",
      });
    }
  }

  /** The time the mock gives new records: its own clock, one second per record, so runs repeat. */
  #now(): string {
    this.#clock += 1000;
    return new Date(this.#clock).toISOString();
  }

  #insert(data: UiRecord): UiRecord {
    const id = this.#nextId++;
    const record: UiRecord = { ...data, id, createdAt: this.#now(), version: 1 };
    record["label"] = `${String(record["code"])} — ${String(record["name"])}`;
    this.#items.push(record);
    return record;
  }

  get stats(): { requests: number; routes: Record<string, number>; log: { method: string; url: string }[] } {
    return this.#stats;
  }

  handle(req: UiMockRequest): UiMockResponse {
    const url = new URL(req.url, "http://mock");
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = req.method.toUpperCase();
    if (path === "/__stats") {
      if (method === "DELETE") {
        this.#stats = { requests: 0, routes: {}, log: [] };
        return { status: 204 };
      }
      return { status: 200, body: this.#stats };
    }
    const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
    const route = `${method} /${parts.map((p, i) => (i === 0 || ["actions", "validate", "export", "import", "chunks", "complete"].includes(p) || parts[i - 1] === "actions" ? p : ":id")).join("/")}`;
    this.#stats.requests++;
    this.#stats.routes[route] = (this.#stats.routes[route] ?? 0) + 1;
    this.#stats.log.push({ method, url: req.url });
    if (this.#stats.log.length > 200) this.#stats.log.shift();
    try {
      if (parts[0] === "ui-uploads" || parts[0] === "ui-files") return this.#uploadRoute(method, parts, req.body, req.bytes);
      return this.#route(method, parts, url.searchParams, req.body);
    } catch (e) {
      if (e instanceof UiListParamError) return problem(400, e.message);
      throw e;
    }
  }

  /**
   * Uploads (contract 13): chunks of CHUNK bytes; the type is checked by content for the kinds the
   * mock knows (PNG, JPEG, GIF, WebP, PDF); a finished file is served at /ui-files/{id}.
   */
  #uploadRoute(method: string, parts: string[], body: unknown, bytes?: Uint8Array): UiMockResponse {
    const [first, id, sub, index] = parts;
    if (first === "ui-files") {
      const f = id ? this.#files.get(id) : undefined;
      return f && method === "GET" ? { status: 200, type: f.type, body: f.bytes } : problem(404, `file ${id ?? ""} not found`);
    }
    if (!id) {
      if (method !== "POST") return problem(405, `${method} is not allowed here`);
      const b = (body ?? {}) as { name?: unknown; size?: unknown; type?: unknown };
      const errors: UiError[] = [];
      if (typeof b.name !== "string" || !b.name) errors.push({ path: "/name", code: "required" });
      if (typeof b.size !== "number" || !Number.isInteger(b.size) || b.size < 0) errors.push({ path: "/size", code: "type", params: { type: "integer" } });
      if (typeof b.size === "number" && b.size > MAX_UPLOAD) errors.push({ path: "/size", code: "maximum", params: { limit: MAX_UPLOAD } });
      if (errors.length) return problem(422, "The upload is not valid", errors);
      const uploadId = `u${this.#nextUpload++}`;
      this.#uploads.set(uploadId, { name: b.name as string, size: b.size as number, type: typeof b.type === "string" && b.type ? b.type : "application/octet-stream", chunks: new Map() });
      return { status: 201, body: { uploadId, chunkSize: CHUNK } };
    }
    const u = this.#uploads.get(id);
    if (!u) return problem(404, `upload ${id} not found`);
    const count = Math.max(1, Math.ceil(u.size / CHUNK));
    if (sub === "chunks" && method === "PUT") {
      const i = Number(index);
      const want = Math.min(CHUNK, u.size - i * CHUNK);
      if (!Number.isInteger(i) || i < 0 || i >= count) return problem(400, `chunk ${index ?? ""} is not one of 0…${count - 1}`);
      const got = bytes ?? new Uint8Array();
      if (got.length !== want) return problem(400, `chunk ${i} must be ${want} bytes, not ${got.length}`);
      u.chunks.set(i, got);
      return { status: 204 };
    }
    if (!sub && method === "GET") return { status: 200, body: { received: [...u.chunks.keys()].sort((a, b) => a - b) } };
    if (sub === "complete" && method === "POST") {
      const missing = Array.from({ length: count }, (_, i) => i).filter((i) => !u.chunks.has(i));
      if (missing.length) return problem(409, `chunks ${missing.join(", ")} have not arrived`);
      const all = new Uint8Array(u.size);
      for (const [i, c] of u.chunks) all.set(c, i * CHUNK);
      const sniffed = sniff(all);
      if (sniffed && sniffed !== u.type) return problem(422, `the content is ${sniffed}, not ${u.type}`, [{ path: "", code: "x-ui-fileType", params: { type: sniffed } }]);
      if (!sniffed && KNOWN.includes(u.type)) return problem(422, `the content is not ${u.type}`, [{ path: "", code: "x-ui-fileType", params: { type: "unknown" } }]);
      this.#uploads.delete(id);
      const fileId = `f${this.#nextUpload++}`;
      this.#files.set(fileId, { name: u.name, type: u.type, bytes: all });
      return { status: 200, body: { fileId, name: u.name, url: `/ui-files/${fileId}`, size: u.size, type: u.type } };
    }
    return problem(405, `${method} is not allowed here`);
  }

  #route(method: string, parts: string[], params: URLSearchParams, body: unknown): UiMockResponse {
    const [first, second, third] = parts;
    if (first === "ui-capabilities" && method === "GET") return { status: 200, body: { paging: ["pages", "virtual", "infinite"], export: ["csv", "json"], jobs: true } };
    if (first === "ui-schemas" && method === "GET") {
      return second === ITEMS ? { status: 200, body: { name: ITEMS, version: 1, data: itemSchema } } : problem(404, `no schema named "${second}"`);
    }
    if (first === "ui-jobs" && second) return this.#job(method, second, third);
    if (first === BIG) {
      if (method !== "GET" || second) return problem(405, `${BIG} is read-only and has no single-record reads in the mock`);
      return this.#bigList(readListParams(params));
    }
    if (first !== ITEMS) return problem(404, `no resource "${first ?? ""}"`);
    if (!second) {
      if (method === "GET") return this.#list(readListParams(params));
      if (method === "POST") return this.#create(body);
      return problem(405, `${method} is not allowed here`);
    }
    if (second === "validate" && method === "POST") return this.#validateCall(body);
    if (second === "export" && method === "POST") return this.#export(body);
    if (second === "import" && method === "POST") return this.#import(body);
    if (second === "actions" && third && method === "POST") return this.#action(third, body);
    const record = this.#items.find((r) => String(r["id"]) === second);
    if (!record) return problem(404, `${ITEMS}/${second} not found`);
    if (method === "GET") return { status: 200, body: record };
    if (method === "PUT") return this.#update(record, body);
    if (method === "DELETE") {
      if (Number(params.get("version")) !== record["version"]) return problem(409, `${ITEMS}/${second} was changed by someone else`);
      this.#items.splice(this.#items.indexOf(record), 1);
      return { status: 204 };
    }
    return problem(405, `${method} is not allowed here`);
  }

  /** Sort and filter only on fields the schema marks (contract 2: other fields are a 400). */
  #check(q: UiServerListQuery): UiMockResponse | null {
    const props = (itemSchema.properties ?? {}) as Record<string, UiSchema>;
    for (const k of (q.sort ?? "").split(",").filter(Boolean)) {
      const f = k.replace(/^-/, "");
      if (f !== "id" && !props[f]?.["x-ui-sortable"]) return problem(400, `"${f}" cannot be sorted on`);
    }
    for (const f of Object.keys(q.filter ?? {})) {
      if (f !== "id" && !props[f]?.["x-ui-filterable"]) return problem(400, `"${f}" cannot be filtered on`);
    }
    for (const a of q.aggregate ?? []) {
      if (a.field !== "qty" || !["sum", "avg", "min", "max", "count"].includes(a.op)) return problem(400, `cannot aggregate ${a.field}:${a.op}`);
    }
    // Groups: on fields that can be sorted or filtered on; buckets only on dates and date-times.
    for (const g of q.group ?? []) {
      const s = props[g.field];
      if (!s?.["x-ui-sortable"] && !s?.["x-ui-filterable"]) return problem(400, `"${g.field}" cannot be grouped on`);
      if (g.bucket && s.format !== "date" && s.format !== "date-time") return problem(400, `"${g.field}" is not a date: no "${g.bucket}" buckets`);
    }
    return null;
  }

  #matching(q: { q?: string; filter?: UiServerListQuery["filter"] }): UiRecord[] {
    // Filter values arrive as text: compare numbers as numbers.
    const filter = Object.fromEntries(
      Object.entries(q.filter ?? {}).map(([f, c]) => {
        const num = (v: unknown): unknown => (f === "qty" || f === "id") && typeof v === "string" && v !== "" && !v.includes(",") && !Number.isNaN(Number(v)) ? Number(v) : v;
        return [f, c !== null && typeof c === "object" && !Array.isArray(c) ? Object.fromEntries(Object.entries(c).map(([op, v]) => [op, num(v)])) : num(c)];
      }),
    );
    let rows = this.#items.filter((r) => matches(r, filter));
    if (q.q) {
      const s = q.q.toLowerCase();
      rows = rows.filter((r) => [r["code"], r["name"]].some((v) => String(v).toLowerCase().includes(s)));
    }
    return rows;
  }

  #list(q: UiServerListQuery): UiMockResponse {
    const bad = this.#check(q);
    if (bad) return bad;
    const keys = (q.sort ?? "").split(",").filter(Boolean).map((k) => (k.startsWith("-") ? { f: k.slice(1), d: -1 } : { f: k, d: 1 }));
    const rows = this.#matching(q).sort((a, b) => {
      for (const { f, d } of keys) {
        const c = compare(a[f], b[f]);
        if (c !== 0) return c * d;
      }
      return compare(a["id"], b["id"]);
    });
    const out = this.#slice(rows, rows.length, q);
    if (q.aggregate?.length) {
      const aggregates: Record<string, Record<string, number>> = {};
      for (const { field, op } of q.aggregate) {
        const values = rows.map((r) => Number(r[field] ?? 0));
        const sum = values.reduce((s, v) => s + v, 0);
        const value = op === "sum" ? sum : op === "avg" ? (values.length ? sum / values.length : 0) : op === "min" ? Math.min(...values) : op === "max" ? Math.max(...values) : values.length;
        (aggregates[field] ??= {})[op] = value;
      }
      (out.body as Record<string, unknown>)["aggregates"] = aggregates;
    }
    if (q.group?.length) (out.body as Record<string, unknown>)["groups"] = groupRows(rows, q.group, q.aggregate ?? [], aggregates, q.tz);
    return out;
  }

  /** Pages, offset blocks or cursor blocks (the cursor is the next offset, opaque to the client). */
  #slice(rows: UiRecord[] | ((from: number, to: number) => UiRecord[]), total: number, q: UiServerListQuery): UiMockResponse {
    const take = (from: number, to: number): UiRecord[] => (Array.isArray(rows) ? rows.slice(from, to) : rows(from, Math.min(to, total)));
    const pick = (items: UiRecord[]): UiRecord[] => (q.fields ? items.map((r) => Object.fromEntries(q.fields!.filter((f) => f in r).map((f) => [f, r[f]]))) : items);
    if (q.page !== undefined) {
      const size = Math.min(q.size ?? 20, MAX);
      return { status: 200, body: { items: pick(take((q.page - 1) * size, q.page * size)), total, page: q.page, size } };
    }
    const limit = Math.min(q.limit ?? 50, MAX);
    if (q.offset === undefined && (q.cursor !== undefined || q.limit !== undefined)) {
      const from = q.cursor ? Number.parseInt(atob(q.cursor), 10) || 0 : 0;
      const to = from + limit;
      return { status: 200, body: { items: pick(take(from, to)), total, nextCursor: to < total ? btoa(String(to)) : null } };
    }
    const offset = q.offset ?? 0;
    return { status: 200, body: { items: pick(take(offset, offset + limit)), total } };
  }

  #bigList(q: UiServerListQuery): UiMockResponse {
    if (q.filter || q.q || q.aggregate) return problem(400, `${BIG} takes no search, filter or totals in the mock`);
    const keys = (q.sort ?? "").split(",").filter(Boolean);
    if (keys.some((k) => !["id", "-id", "code", "-code", "createdAt", "-createdAt"].includes(k))) return problem(400, `${BIG} sorts on id, code or createdAt`);
    const desc = keys[0]?.startsWith("-") ?? false;
    const rows = (from: number, to: number): UiRecord[] => {
      const out: UiRecord[] = [];
      for (let i = from; i < to; i++) out.push(bigRow(desc ? BIG_ROWS - 1 - i : i));
      return out;
    };
    return this.#slice(rows, BIG_ROWS, q);
  }

  /** Schema rules, then uniqueness of `code` (not counting the record `self`). */
  #errors(data: UiRecord, self?: UiRecord): UiError[] {
    const errors = validate(itemSchema, data);
    if (typeof data["code"] === "string" && this.#items.some((r) => r !== self && r["code"] === data["code"])) errors.push({ path: "/code", code: "x-ui-unique" });
    return errors;
  }

  /** What a client may write: the schema's fields that are not read-only. */
  #writable(body: unknown): UiRecord {
    const props = (itemSchema.properties ?? {}) as Record<string, UiSchema>;
    const data = body !== null && typeof body === "object" ? (body as UiRecord) : {};
    return Object.fromEntries(Object.entries(data).filter(([k]) => props[k] && !props[k].readOnly));
  }

  #create(body: unknown): UiMockResponse {
    const data = this.#writable(body);
    const errors = this.#errors(data);
    if (errors.length) return problem(422, "Validation failed", errors);
    return { status: 201, body: this.#insert({ status: "active", ...data }) };
  }

  #update(record: UiRecord, body: unknown): UiMockResponse {
    const version = (body as UiRecord | null)?.["version"];
    if (version !== record["version"]) return problem(409, `${ITEMS}/${String(record["id"])} was changed by someone else`);
    const data = this.#writable(body);
    const errors = this.#errors(data, record);
    if (errors.length) return problem(422, "Validation failed", errors);
    Object.assign(record, data, { version: (record["version"] as number) + 1 });
    record["label"] = `${String(record["code"])} — ${String(record["name"])}`;
    return { status: 200, body: record };
  }

  #validateCall(body: unknown): UiMockResponse {
    const b = (body ?? {}) as { fields?: string[]; data?: UiRecord; id?: UiId };
    const self = b.id === undefined ? undefined : this.#items.find((r) => String(r["id"]) === String(b.id));
    const fields = b.fields ?? [];
    const errors = this.#errors(this.#writable(b.data), self).filter((e) => !fields.length || fields.some((f) => e.path === f || e.path.startsWith(`${f}/`)));
    return { status: 200, body: { errors } };
  }

  /** The records a selection (contract 2.2) names now. */
  #selected(selection: unknown): UiRecord[] {
    const s = (selection ?? {}) as { ids?: UiId[]; all?: boolean; q?: string; filter?: UiServerListQuery["filter"]; except?: UiId[] };
    if (Array.isArray(s.ids)) return this.#items.filter((r) => s.ids!.some((id) => String(id) === String(r["id"])));
    if (s.all) {
      const except = new Set((s.except ?? []).map(String));
      return this.#matching({ ...(s.q ? { q: s.q } : {}), ...(s.filter ? { filter: s.filter } : {}) }).filter((r) => !except.has(String(r["id"])));
    }
    return [];
  }

  #action(name: string, body: unknown): UiMockResponse {
    if (name !== "archive") return problem(404, `no action "${name}"`);
    const rows = this.#selected(body);
    for (const r of rows) {
      r["status"] = "archived";
      r["version"] = (r["version"] as number) + 1;
    }
    return { status: 200, body: { done: rows.length, failed: [] } };
  }

  #export(body: unknown): UiMockResponse {
    const b = (body ?? {}) as { format?: string; columns?: string[]; sort?: string; selection?: unknown };
    if (b.format !== "csv" && b.format !== "json") return problem(400, `the mock exports csv or json, not "${String(b.format)}"`);
    const columns = b.columns?.length ? b.columns : ["code", "name", "qty", "status"];
    const rows = this.#selected(b.selection ?? { all: true });
    const cell = (v: unknown): string => {
      let s = v === undefined || v === null ? "" : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = `﻿${[columns.join(","), ...rows.map((r) => columns.map((c) => cell(r[c])).join(","))].join("\r\n")}\r\n`;
    const id = `j${this.#nextJob++}`;
    this.#jobs.set(id, { status: "done", csv });
    return { status: 202, body: { jobId: id } };
  }

  /**
   * An import (contract 9): each row checked like a create or an update. A row whose `key` value is
   * a record's already is skipped, overwrites it, or fails (`duplicates`). Done at once; the report
   * lists the failed rows, also as a CSV file.
   */
  #import(body: unknown): UiMockResponse {
    const b = (body ?? {}) as { rows?: unknown; duplicates?: string; key?: string };
    if (!Array.isArray(b.rows)) return problem(400, "rows: an array of records is expected");
    const duplicates = b.duplicates ?? "error";
    if (!["skip", "overwrite", "error"].includes(duplicates)) return problem(400, `duplicates: skip, overwrite or error, not "${duplicates}"`);
    const key = b.key ?? "code";
    const report: NonNullable<Job["report"]> = { done: 0, skipped: 0, failed: [] };
    b.rows.forEach((raw, i) => {
      const row = i + 1;
      const data = this.#writable(raw);
      const same = data[key] === undefined ? undefined : this.#items.find((r) => String(r[key]) === String(data[key]));
      if (same && duplicates === "skip") {
        report.skipped++;
        return;
      }
      if (same && duplicates === "error") {
        report.failed.push({ row, path: `/${key}`, code: "x-ui-unique" });
        return;
      }
      const next = same ? { ...this.#writable(same), ...data } : data;
      const errors = this.#errors(next, same);
      if (errors.length) {
        report.failed.push(...errors.map((e) => ({ row, ...e })));
        return;
      }
      if (same) {
        Object.assign(same, data, { version: (same["version"] as number) + 1 });
        same["label"] = `${String(same["code"])} — ${String(same["name"])}`;
      } else this.#insert({ status: "active", ...data });
      report.done++;
    });
    const csv = `\uFEFFrow,path,code\r\n${report.failed.map((f) => `${f.row},${f.path},${f.code}`).join("\r\n")}\r\n`;
    const id = `j${this.#nextJob++}`;
    this.#jobs.set(id, { status: "done", csv, report });
    return { status: 202, body: { jobId: id } };
  }

  #job(method: string, id: string, file?: string): UiMockResponse {
    const job = this.#jobs.get(id);
    if (!job) return problem(404, `no job "${id}"`);
    if (method === "DELETE") {
      job.status = "cancelled";
      return { status: 204 };
    }
    if (file === "file") return { status: 200, type: "text/csv; charset=utf-8", body: job.csv };
    const result = { url: `/ui-jobs/${id}/file`, expiresAt: new Date(this.#clock + 3_600_000).toISOString(), ...(job.report ? { report: job.report } : {}) };
    return { status: 200, body: { status: job.status, progress: 1, ...(job.status === "done" ? { result } : {}) } };
  }
}
