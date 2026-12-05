/**
 * `ui-adapter-rest`: the default adapter, speaking the HTTP shape of backend-contract.md 2.
 * Auth is the app's: pass `headers` (a function, so a fresh token goes on every call) or `fetch`.
 */
import { UiProblem } from "../core/problem.ts";
import type { UiError } from "../schema/types.ts";
import { releaseWatcher, type UiReleaseOptions } from "./release.ts";
import type { UiActionResult, UiAdapter, UiCallOptions, UiExportRequest, UiSelectionRequest, UiFileRef, UiFilter, UiId, UiImportRequest, UiJob, UiListQuery, UiPage, UiRecord, UiUploadFile, UiUploadStart } from "./types.ts";

export interface UiRestOptions {
  baseUrl: string;
  headers?: () => Record<string, string>;
  fetch?: typeof fetch;
  /** Called on 401 before the error is thrown (the app signs in again). */
  onUnauthorized?: () => void;
  /** A new release on the server (release.ts): watched when the page has `<meta name="ui-release">`; false: not watched. */
  release?: UiReleaseOptions | false;
}

/** The query string of a list call, in the contract's form (`filter[total][gte]=100`). */
export function listParams(query: UiListQuery): URLSearchParams {
  const p = new URLSearchParams();
  const put = (k: string, v: unknown): void => {
    if (v !== undefined && v !== null && v !== "") p.append(k, Array.isArray(v) ? v.join(",") : String(v));
  };
  put("page", query.page);
  put("size", query.size);
  put("offset", query.offset);
  put("limit", query.limit);
  put("sort", query.sort);
  put("q", query.q);
  put("fields", query.fields);
  put("aggregate", query.aggregate?.map((a) => `${a.field}:${a.op}`));
  put("group", query.group?.map((g) => (g.bucket ? `${g.field}:${g.bucket}` : g.field)));
  put("tz", query.tz);
  // Groups nest by index: filter[$or][0][status]=new&filter[$or][1][total][gte]=100.
  const write = (prefix: string, filter: UiFilter): void => {
    for (const [field, cond] of Object.entries(filter)) {
      if (field === "$or" || field === "$and") {
        (cond as UiFilter[]).forEach((f, i) => write(`${prefix}[${field}][${i}]`, f));
      } else if (cond !== null && typeof cond === "object" && !Array.isArray(cond)) {
        for (const [op, arg] of Object.entries(cond)) put(`${prefix}[${field}][${op}]`, arg);
      } else put(`${prefix}[${field}]`, cond);
    }
  };
  write("filter", query.filter ?? ({} as UiFilter));
  return p;
}

export class UiRestAdapter implements UiAdapter {
  readonly #o: UiRestOptions;
  readonly #release: ((res: Response) => void) | null;

  constructor(opts: UiRestOptions) {
    this.#o = { ...opts, baseUrl: opts.baseUrl.replace(/\/+$/, "") };
    this.#release = opts.release === false ? null : releaseWatcher(opts.release);
  }

  async #call(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<unknown> {
    const f = this.#o.fetch ?? fetch;
    const raw = body instanceof Blob;
    const init: RequestInit = { method, headers: { accept: "application/json", ...(body !== undefined ? { "content-type": raw ? "application/octet-stream" : "application/json" } : {}), ...this.#o.headers?.() } };
    if (body !== undefined) init.body = raw ? body : JSON.stringify(body);
    if (signal) init.signal = signal;
    const res = await f(`${this.#o.baseUrl}${path}`, init);
    this.#release?.(res);
    if (res.status === 204) return undefined;
    const text = await res.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }
    if (!res.ok) {
      if (res.status === 401) this.#o.onUnauthorized?.();
      const problem = (json ?? {}) as { title?: string; errors?: UiError[] };
      throw new UiProblem(res.status, Array.isArray(problem.errors) ? problem.errors : [], problem.title ?? res.statusText);
    }
    return json;
  }

  list(resource: string, query: UiListQuery = {}, opts: UiCallOptions = {}): Promise<UiPage> {
    const qs = listParams(query).toString();
    return this.#call("GET", `/${resource}${qs ? `?${qs}` : ""}`, undefined, opts.signal) as Promise<UiPage>;
  }
  get(resource: string, id: UiId, opts: UiCallOptions = {}): Promise<UiRecord> {
    return this.#call("GET", `/${resource}/${encodeURIComponent(String(id))}`, undefined, opts.signal) as Promise<UiRecord>;
  }
  create(resource: string, data: UiRecord): Promise<UiRecord> {
    return this.#call("POST", `/${resource}`, data) as Promise<UiRecord>;
  }
  update(resource: string, id: UiId, data: UiRecord, version: number): Promise<UiRecord> {
    return this.#call("PUT", `/${resource}/${encodeURIComponent(String(id))}`, { ...data, version }) as Promise<UiRecord>;
  }
  async remove(resource: string, id: UiId, version: number): Promise<void> {
    await this.#call("DELETE", `/${resource}/${encodeURIComponent(String(id))}?version=${version}`);
  }
  startExport(resource: string, request: UiExportRequest, opts: UiCallOptions = {}): Promise<{ jobId: string }> {
    return this.#call("POST", `/${resource}/export`, request, opts.signal) as Promise<{ jobId: string }>;
  }
  validate(resource: string, request: { fields: string[]; data: unknown; id?: UiId }, opts: UiCallOptions = {}): Promise<{ errors: UiError[] }> {
    return this.#call("POST", `/${resource}/validate`, request, opts.signal) as Promise<{ errors: UiError[] }>;
  }
  action(resource: string, name: string, selection: UiSelectionRequest, opts: UiCallOptions = {}): Promise<UiActionResult> {
    return this.#call("POST", `/${resource}/actions/${encodeURIComponent(name)}`, selection, opts.signal) as Promise<UiActionResult>;
  }
  startImport(resource: string, request: UiImportRequest, opts: UiCallOptions = {}): Promise<{ jobId: string }> {
    return this.#call("POST", `/${resource}/import`, request, opts.signal) as Promise<{ jobId: string }>;
  }
  async job(jobId: string, opts: UiCallOptions = {}): Promise<UiJob> {
    const job = (await this.#call("GET", `/ui-jobs/${encodeURIComponent(jobId)}`, undefined, opts.signal)) as UiJob;
    // A path in the result is under the API, like every other path.
    if (job.result?.url.startsWith("/")) job.result = { ...job.result, url: `${this.#o.baseUrl}${job.result.url}` };
    return job;
  }
  async cancelJob(jobId: string): Promise<void> {
    await this.#call("DELETE", `/ui-jobs/${encodeURIComponent(jobId)}`);
  }
  startUpload(file: UiUploadFile, opts: UiCallOptions = {}): Promise<UiUploadStart> {
    return this.#call("POST", "/ui-uploads", file, opts.signal) as Promise<UiUploadStart>;
  }
  async putChunk(uploadId: string, index: number, bytes: Blob, opts: UiCallOptions = {}): Promise<void> {
    await this.#call("PUT", `/ui-uploads/${encodeURIComponent(uploadId)}/chunks/${index}`, bytes, opts.signal);
  }
  uploadState(uploadId: string, opts: UiCallOptions = {}): Promise<{ received: number[] }> {
    return this.#call("GET", `/ui-uploads/${encodeURIComponent(uploadId)}`, undefined, opts.signal) as Promise<{ received: number[] }>;
  }
  async completeUpload(uploadId: string, opts: UiCallOptions = {}): Promise<UiFileRef> {
    const f = (await this.#call("POST", `/ui-uploads/${encodeURIComponent(uploadId)}/complete`, undefined, opts.signal)) as { fileId: string; name?: string; url: string; size: number; type?: string };
    const url = f.url.startsWith("/") ? `${this.#o.baseUrl}${f.url}` : f.url;
    return { id: f.fileId, name: f.name ?? "", url, size: f.size, ...(f.type ? { type: f.type } : {}) };
  }
}
