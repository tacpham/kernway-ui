/**
 * Uploads kept in memory (backend-contract.md 13), for tests, demos and prototypes: the four upload
 * calls of an adapter, with the server's rules (chunk size, a wrong chunk is 400, complete before
 * every chunk is 409); a finished file gets an object URL. `withUploads(adapter)` adds them to an
 * adapter that has none (the memory adapter).
 */
import { UiProblem } from "../../core/problem.ts";
import type { UiAdapter, UiCallOptions, UiFileRef, UiUploadFile, UiUploadStart } from "../../data/types.ts";

export interface UiMemoryUploadOptions {
  /** Bytes per chunk (default 5 MiB). */
  chunkSize?: number;
  /** Milliseconds each call waits. */
  latency?: number;
  /** Called on every call, as it would go over the wire. */
  onRequest?: (call: { method: string; resource: string; id?: string }) => void;
}

export type UiUploads = Required<Pick<UiAdapter, "startUpload" | "putChunk" | "uploadState" | "completeUpload">>;

export function memoryUploads(opts: UiMemoryUploadOptions = {}): UiUploads {
  const uploads = new Map<string, { file: UiUploadFile; chunks: Map<number, Blob> }>();
  const size = opts.chunkSize ?? 5 * 1024 * 1024;
  let next = 1;
  const hit = (method: string, id: string | undefined, o: UiCallOptions = {}): Promise<void> => {
    opts.onRequest?.({ method, resource: "ui-uploads", ...(id ? { id } : {}) });
    return new Promise((resolve, reject) => {
      if (o.signal?.aborted) return reject(o.signal.reason);
      const t = setTimeout(resolve, opts.latency ?? 0);
      o.signal?.addEventListener("abort", () => (clearTimeout(t), reject(o.signal!.reason)), { once: true });
    });
  };
  const find = (id: string): { file: UiUploadFile; chunks: Map<number, Blob> } => {
    const u = uploads.get(id);
    if (!u) throw new UiProblem(404, [], `upload ${id} not found`);
    return u;
  };
  const count = (u: { file: UiUploadFile }): number => Math.max(1, Math.ceil(u.file.size / size));
  return {
    async startUpload(file: UiUploadFile, o?: UiCallOptions): Promise<UiUploadStart> {
      await hit("POST", undefined, o);
      const uploadId = `u${next++}`;
      uploads.set(uploadId, { file: { ...file }, chunks: new Map() });
      return { uploadId, chunkSize: size };
    },
    async putChunk(uploadId: string, index: number, bytes: Blob, o?: UiCallOptions): Promise<void> {
      await hit("PUT", `${uploadId}/chunks/${index}`, o);
      const u = find(uploadId);
      const want = Math.min(size, u.file.size - index * size);
      if (!Number.isInteger(index) || index < 0 || index >= count(u) || bytes.size !== want) throw new UiProblem(400, [], `chunk ${index} must be ${want} bytes`);
      u.chunks.set(index, bytes);
    },
    async uploadState(uploadId: string, o?: UiCallOptions): Promise<{ received: number[] }> {
      await hit("GET", uploadId, o);
      return { received: [...find(uploadId).chunks.keys()].sort((a, b) => a - b) };
    },
    async completeUpload(uploadId: string, o?: UiCallOptions): Promise<UiFileRef> {
      await hit("POST", `${uploadId}/complete`, o);
      const u = find(uploadId);
      const n = count(u);
      if (u.chunks.size < n) throw new UiProblem(409, [], `upload ${uploadId} misses ${n - u.chunks.size} chunk(s)`);
      const blob = new Blob(Array.from({ length: n }, (_, i) => u.chunks.get(i)!), { type: u.file.type });
      uploads.delete(uploadId);
      const id = `f${next++}`;
      return { id, name: u.file.name, url: URL.createObjectURL(blob), size: blob.size, type: u.file.type };
    },
  };
}

/** `adapter` with `uploads` added (or replacing its own); its other calls go to it unchanged. */
export function withUploads(adapter: UiAdapter, uploads: Partial<UiUploads> = memoryUploads()): UiAdapter {
  return new Proxy(adapter, {
    get(target, key) {
      if (key in uploads) return (uploads as Record<PropertyKey, unknown>)[key];
      const v = Reflect.get(target, key) as unknown;
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}
