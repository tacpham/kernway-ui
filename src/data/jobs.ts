/**
 * Following a server job (backend-contract.md 9) to its end: the adapter's `job` read again and
 * again, each wait longer than the last (from 0.5 s up to 5 s), its progress reported on the way.
 * Aborting the signal cancels the job on the server (`cancelJob`) and rejects.
 */
import type { UiAdapter, UiJob } from "./types.ts";

export interface UiFollowOptions {
  signal?: AbortSignal;
  /** Each read's job while it runs. */
  onProgress?: (job: UiJob) => void;
  /** The waits, in ms (tests pass a short one). */
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });

/** The job once it is done, failed or cancelled. */
export async function followJob(adapter: UiAdapter, jobId: string, opts: UiFollowOptions = {}): Promise<UiJob> {
  if (!adapter.job) throw new Error("the adapter has no jobs");
  const { signal } = opts;
  const wait = opts.wait ?? sleep;
  try {
    for (let ms = 500; ; ms = Math.min(5000, ms * 1.5)) {
      signal?.throwIfAborted();
      const job = await adapter.job(jobId, signal ? { signal } : {});
      if (job.status === "done" || job.status === "failed" || job.status === "cancelled") return job;
      opts.onProgress?.(job);
      await wait(ms, signal);
    }
  } catch (err) {
    if (signal?.aborted) await adapter.cancelJob?.(jobId).catch(() => undefined);
    throw err;
  }
}
