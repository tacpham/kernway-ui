// The data side of the backend contract (backend-contract.md 2, 6), as TypeScript.
export type UiId = string | number;
export type UiRecord = Record<string, unknown>;

/** `filter[field]=v` (equals) or `filter[field][op]=v`. */
export type UiFilterOp = "eq" | "ne" | "lt" | "lte" | "gt" | "gte" | "in" | "contains";
export type UiFilter = Record<string, unknown | Partial<Record<UiFilterOp, unknown>>>;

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

/** What kernway-ui needs from a backend. `ui-adapter-rest` is the default; write one for other shapes. */
export interface UiAdapter {
  list(resource: string, query: UiListQuery, opts?: UiCallOptions): Promise<UiPage>;
  get(resource: string, id: UiId, opts?: UiCallOptions): Promise<UiRecord>;
  create(resource: string, data: UiRecord): Promise<UiRecord>;
  update(resource: string, id: UiId, data: UiRecord, version: number): Promise<UiRecord>;
  remove(resource: string, id: UiId, version: number): Promise<void>;
}
