// The data side of the backend contract (backend-contract.md 2, 6), as TypeScript.
import type { UiError } from "../schema/types.ts";
export type UiId = string | number;
export type UiRecord = Record<string, unknown>;

/** `filter[field]=v` (equals) or `filter[field][op]=v`. */
/** `null`: true for empty (null or missing) values, false for the rest. */
export type UiFilterOp = "eq" | "ne" | "lt" | "lte" | "gt" | "gte" | "in" | "contains" | "null";
/**
 * Field conditions, all of which must hold; `$or` / `$and` hold lists of filters (any / all of them),
 * nested at most 3 groups deep: `{ status: "new", $or: [{ total: { gte: 100 } }, { vip: true }] }`.
 */
export type UiFilter = Record<string, unknown | Partial<Record<UiFilterOp, unknown>>> & { $or?: UiFilter[]; $and?: UiFilter[] };

/** How deep `$or` / `$and` groups may nest, and how many conditions a filter may hold in all. */
export const UI_FILTER_DEPTH = 3;
export const UI_FILTER_CONDITIONS = 50;

export interface UiListQuery {
  /** `pages` mode: from 1. */
  page?: number;
  size?: number;
  /** `virtual` / options mode. */
  offset?: number;
  limit?: number;
  /** "name,-createdAt" */
  sort?: string;
  q?: string;
  filter?: UiFilter;
  /** Only these fields ("id,label" for options). */
  fields?: string[];
  /** Totals over every row matching the filter (`aggregate=total:sum`), in the page's `aggregates`. */
  aggregate?: UiAggregate[];
  /** Totals per group instead of per page (`group=region,createdAt:month`, at most two), in `groups`. */
  group?: UiGroup[];
  /** The IANA time zone date-time buckets are counted in (`tz=Europe/Berlin`; default UTC). */
  tz?: string;
}

export type UiGroupBucket = "day" | "week" | "month" | "quarter" | "year";

/** A group field; a date or date-time field may be put in buckets. */
export interface UiGroup {
  field: string;
  bucket?: UiGroupBucket;
}

export type UiAggregateOp = "sum" | "avg" | "min" | "max" | "count";

export interface UiAggregate {
  field: string;
  op: UiAggregateOp;
}

export interface UiPage<T = UiRecord> {
  items: T[];
  total?: number;
  totalExact?: boolean;
  page?: number;
  size?: number;
  nextCursor?: string | null;
  /** The totals asked for with `aggregate`: `{ total: { sum: 12345 } }`. */
  aggregates?: Record<string, Partial<Record<UiAggregateOp, number>>>;
  /** With `group`: one entry per group, ordered by key; `key` has one value per group field. */
  groups?: { key: (string | number | boolean | null)[]; aggregates: Record<string, Partial<Record<UiAggregateOp, number>>> }[];
}

export interface UiCallOptions {
  /** Aborts the request (a newer one replaced it, the component went away). */
  signal?: AbortSignal;
}

export interface UiActionResult {
  done: number;
  failed?: { id: UiId; error: unknown }[];
  jobId?: string;
}

/** Rows picked by id, or all rows matching a search and filter except some (backend-contract.md 2.2). */
export type UiSelectionRequest = { ids: UiId[] } | { all: true; q?: string; filter?: UiFilter; except: UiId[] };

/** A server export (backend-contract.md 9). */
export interface UiExportRequest {
  format: string;
  /** The fields, in order. */
  columns: string[];
  sort?: string;
  selection: UiSelectionRequest;
  locale?: string;
}

/** A server import (backend-contract.md 9): the rows as records, read and checked by the client. */
export interface UiImportRequest {
  rows: UiRecord[];
  /** A row whose `key` value a record has already: skipped, overwrites it, or fails. */
  duplicates: "skip" | "overwrite" | "error";
  key?: string;
}

/** An import's outcome: rows imported, skipped as duplicates, and the errors of those that failed. */
export interface UiImportReport {
  done: number;
  skipped?: number;
  /** `row`: 1 for the first row sent. */
  failed: { row: number; path?: string; code: string; params?: Record<string, unknown> }[];
}

export type UiJobStatus = "queued" | "running" | "done" | "failed" | "cancelled";

/** A long-running server job (backend-contract.md 9). */
export interface UiJob {
  status: UiJobStatus;
  /** 0..1, when the server knows. */
  progress?: number;
  /** When done: the file, its `url` absolute (the adapter resolves a path against the API). */
  result?: { url: string; expiresAt?: string; report?: UiImportReport };
  error?: { title?: string; detail?: string };
}

/** What kernway-ui needs from a backend. `ui-adapter-rest` is the default; write one for other shapes. */
export interface UiAdapter {
  list(resource: string, query: UiListQuery, opts?: UiCallOptions): Promise<UiPage>;
  get(resource: string, id: UiId, opts?: UiCallOptions): Promise<UiRecord>;
  create(resource: string, data: UiRecord): Promise<UiRecord>;
  update(resource: string, id: UiId, data: UiRecord, version: number): Promise<UiRecord>;
  remove(resource: string, id: UiId, version: number): Promise<void>;
  /**
   * Optional: server jobs (backend-contract.md 9). Without them a table exports on the client only,
   * up to its limit.
   */
  startExport?(resource: string, request: UiExportRequest, opts?: UiCallOptions): Promise<{ jobId: string }>;
  startImport?(resource: string, request: UiImportRequest, opts?: UiCallOptions): Promise<{ jobId: string }>;
  job?(jobId: string, opts?: UiCallOptions): Promise<UiJob>;
  cancelJob?(jobId: string): Promise<void>;
  /**
   * Optional: a bulk action on the selected rows (backend-contract.md 1, `POST /{resource}/actions/{name}`):
   * how many were done and which failed, or a job when the server runs it in the background.
   */
  action?(resource: string, name: string, selection: UiSelectionRequest, opts?: UiCallOptions): Promise<UiActionResult>;
  /**
   * Optional: early checks on the server (backend-contract.md 11, `POST /{resource}/validate`): the
   * errors of `fields` in `data`, `id` the record being edited. The server re-checks on save anyway.
   */
  validate?(resource: string, request: { fields: string[]; data: unknown; id?: UiId }, opts?: UiCallOptions): Promise<{ errors: UiError[] }>;
  /** Optional: chunked uploads (backend-contract.md 13); `ui-file` and `ui-image` need them. */
  startUpload?(file: UiUploadFile, opts?: UiCallOptions): Promise<UiUploadStart>;
  putChunk?(uploadId: string, index: number, bytes: Blob, opts?: UiCallOptions): Promise<void>;
  uploadState?(uploadId: string, opts?: UiCallOptions): Promise<{ received: number[] }>;
  completeUpload?(uploadId: string, opts?: UiCallOptions): Promise<UiFileRef>;
}

/** What an upload is asked for with (contract 13). */
export interface UiUploadFile {
  name: string;
  size: number;
  type: string;
}

export interface UiUploadStart {
  uploadId: string;
  /** Bytes per chunk, chosen by the server; the last chunk may be shorter. */
  chunkSize: number;
}

/** A stored file, as a file field holds it: the server keeps `id`, the rest is for showing it. */
export interface UiFileRef {
  id: string;
  name: string;
  url: string;
  size: number;
  type?: string;
}
