/**
 * A chunked upload (backend-contract.md 13), DOM-free: the server picks the chunk size, a few
 * chunks go at once, a failed chunk waits and tries again, and before trying again the server is
 * asked which chunks it already holds, so after a network drop only the missing ones are sent.
 * With `store` (localStorage, say) an upload cut off by a reload resumes from the same `uploadId`.
 */
import { UiProblem } from "../../core/problem.ts";
import type { UiAdapter, UiFileRef } from "../../data/types.ts";

export interface UiUploadOptions {
  signal?: AbortSignal;
  /** Bytes the server holds so far, after each chunk. */
  onProgress?: (sent: number, total: number) => void;
  /** Chunks in flight at once (default 3). */
  parallel?: number;
  /** Tries per chunk after a network or server failure, waiting longer each time (default 6). */
  tries?: number;
  /** Resolves when it is worth trying again (the page is back online); default: at once. */
  online?: () => Promise<void>;
  /** Where an `uploadId` is kept to resume after a reload. */
  store?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** Milliseconds before try n (default 500 × 2ⁿ, at most 15 s). */
  backoff?: (n: number) => number;
}

type UploadBlob = Blob & { name?: string; lastModified?: number };

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason);
    }, { once: true });
  });

/** A failure worth trying again: the network, a timeout, a server error, 408 or 429; not a 4xx answer. */
export const retryable = (e: unknown): boolean => !(e instanceof UiProblem) || e.status >= 500 || e.status === 408 || e.status === 429;

/** The key a resumable upload is kept under. */
export const uploadKey = (file: UploadBlob): string => `ui-upload:${file.name ?? ""}:${file.size}:${file.lastModified ?? 0}`;

export async function uploadFile(adapter: UiAdapter, file: UploadBlob, opts: UiUploadOptions = {}): Promise<UiFileRef> {
  const { startUpload, putChunk, uploadState, completeUpload } = adapter;
  if (!startUpload || !putChunk || !uploadState || !completeUpload) throw new Error("UI1301: the adapter has no uploads (startUpload, putChunk, uploadState, completeUpload)");
  const { signal, store } = opts;
  const call = { ...(signal ? { signal } : {}) };
  const name = file.name ?? "file";
  const type = file.type || "application/octet-stream";
  const key = uploadKey(file);
  const backoff = opts.backoff ?? ((n: number) => Math.min(15_000, 500 * 2 ** n));
  const tries = opts.tries ?? 6;

  // Resume a kept upload when the server still knows it.
  let start: { uploadId: string; chunkSize: number } | null = null;
  let received = new Set<number>();
  const kept = store?.getItem(key);
  if (kept) {
    try {
      const k = JSON.parse(kept) as { uploadId: string; chunkSize: number };
      received = new Set((await uploadState.call(adapter, k.uploadId, call)).received);
      start = k;
    } catch (e) {
      if (signal?.aborted) throw e;
      store?.removeItem(key);
    }
  }
  if (!start) {
    start = await startUpload.call(adapter, { name, size: file.size, type }, call);
    store?.setItem(key, JSON.stringify(start));
  }
  const { uploadId, chunkSize } = start;
  const count = Math.max(1, Math.ceil(file.size / chunkSize));
  const length = (i: number): number => Math.min(chunkSize, file.size - i * chunkSize);
  let held = [...received].reduce((n, i) => n + (i < count ? length(i) : 0), 0);
  opts.onProgress?.(held, file.size);

  // A shared pause after a failure: wait, then learn what the server already holds.
  let pause: Promise<void> | null = null;
  let failures = 0;
  const recover = (): Promise<void> =>
    (pause ??= (async () => {
      await sleep(backoff(failures - 1), signal);
      await opts.online?.();
      try {
        const now = new Set((await uploadState.call(adapter, uploadId, call)).received);
        for (const i of now) if (!received.has(i) && i < count) {
          received.add(i);
          held += length(i);
        }
        opts.onProgress?.(held, file.size);
      } catch (e) {
        if (!retryable(e)) throw e;
      }
    })().finally(() => (pause = null)));

  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      if (pause) await pause;
      signal?.throwIfAborted();
      while (next < count && received.has(next)) next++;
      if (next >= count) return;
      const i = next++;
      for (;;) {
        if (received.has(i)) break;
        try {
          await putChunk.call(adapter, uploadId, i, file.slice(i * chunkSize, i * chunkSize + length(i)), call);
          failures = 0;
          received.add(i);
          held += length(i);
          opts.onProgress?.(held, file.size);
          break;
        } catch (e) {
          if (signal?.aborted || !retryable(e) || ++failures > tries) throw e;
          await recover();
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.parallel ?? 3, count) }, worker));
  const ref = await completeUpload.call(adapter, uploadId, call);
  store?.removeItem(key);
  return { ...ref, name: ref.name || name, type: ref.type ?? type };
}
