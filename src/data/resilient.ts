/**
 * Offline and flaky networks (components.md 7): an adapter wrapper and the connection state.
 *
 *   const client = new UiDataClient(resilient(new UiRestAdapter({ base: "/api" })));
 *   uiConnection().online.value;   // the browser's view (online / offline events)
 *   uiConnection().waiting.value;  // writes held until the connection is back
 *
 * - Reads (list, get, a job's or an upload's state) that fail on the network (no answer, 408, 502,
 *   503, 504) are tried again, `retries` times (2), waiting `delay` (500 ms) then twice as long each
 *   time; offline, they wait for the connection first. A cancelled read stops at once.
 * - Writes made while offline are held and sent when the connection is back (a form shows "Saving…"
 *   meanwhile; the draft is not lost). A write that was sent is not sent again on its own: the server
 *   may have done it, and a second create would make two records. Upload chunks are the exception
 *   (sending one again replaces it, backend-contract.md 13).
 */
import { signal, type UiReadonlySignal, type UiSignal } from "../core/signal.ts";
import { UiProblem } from "../core/problem.ts";
import type { UiAdapter, UiCallOptions } from "./types.ts";

export interface UiConnection {
  readonly online: UiReadonlySignal<boolean>;
  /** Writes waiting for the connection. */
  readonly waiting: UiReadonlySignal<number>;
}

interface Connection extends UiConnection {
  online: UiSignal<boolean>;
  waiting: UiSignal<number>;
}

let shared: Connection | null = null;

/** The page's connection state (one for the page). */
export function uiConnection(): UiConnection {
  if (!shared) {
    const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator;
    shared = { online: signal(nav?.onLine ?? true), waiting: signal(0) };
    const c = shared;
    globalThis.addEventListener?.("online", () => (c.online.value = true));
    globalThis.addEventListener?.("offline", () => (c.online.value = false));
  }
  return shared;
}

/** A connection state of one's own (tests, or an app that knows better than the browser). */
export function makeConnection(online = true): UiConnection & { online: UiSignal<boolean> } {
  return { online: signal(online), waiting: signal(0) };
}

export interface UiResilientOptions {
  retries?: number;
  delay?: number;
  connection?: UiConnection;
}

/** Whether a failure is the network's (worth trying again) rather than the server's answer. */
export function isNetworkError(e: unknown): boolean {
  if (e instanceof UiProblem) return [0, 408, 502, 503, 504].includes(e.status);
  return e instanceof TypeError;
}

const aborted = (signal?: AbortSignal): boolean => !!signal?.aborted;

/** Resolves when `online` is true (at once if it is), or rejects when `signal` aborts. */
function whenOnline(online: UiReadonlySignal<boolean>, signal?: AbortSignal): Promise<void> {
  if (online.peek()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (!online.peek()) return;
      clearInterval(timer);
      resolve();
    }, 250);
    signal?.addEventListener("abort", () => (clearInterval(timer), reject(signal.reason)), { once: true });
  });
}

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
  });

export function resilient(adapter: UiAdapter, opts: UiResilientOptions = {}): UiAdapter {
  const conn = (opts.connection ?? uiConnection()) as Connection;
  const retries = opts.retries ?? 2;
  const delay = opts.delay ?? 500;

  /** A read, tried again on network failures. */
  const read = async <T>(call: () => Promise<T>, signal?: AbortSignal, times = retries): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      await whenOnline(conn.online, signal);
      try {
        return await call();
      } catch (e) {
        if (aborted(signal) || attempt >= times || !isNetworkError(e)) throw e;
        await sleep(delay * 2 ** attempt, signal);
      }
    }
  };

  /** A write: held while offline, then sent once. */
  const write = async <T>(call: () => Promise<T>): Promise<T> => {
    if (!conn.online.peek()) {
      conn.waiting.value = conn.waiting.peek() + 1;
      try {
        await whenOnline(conn.online);
      } finally {
        conn.waiting.value = conn.waiting.peek() - 1;
      }
    }
    return call();
  };

  const out: UiAdapter = {
    list: (resource, query, o?: UiCallOptions) => read(() => adapter.list(resource, query, o), o?.signal),
    get: (resource, id, o?: UiCallOptions) => read(() => adapter.get(resource, id, o), o?.signal),
    create: (resource, data) => write(() => adapter.create(resource, data)),
    update: (resource, id, data, version) => write(() => adapter.update(resource, id, data, version)),
    remove: (resource, id, version) => write(() => adapter.remove(resource, id, version)),
  };
  const a = adapter;
  if (a.startExport) out.startExport = (r, q, o) => write(() => a.startExport!(r, q, o));
  if (a.startImport) out.startImport = (r, q, o) => write(() => a.startImport!(r, q, o));
  if (a.job) out.job = (id, o) => read(() => a.job!(id, o), o?.signal);
  if (a.cancelJob) out.cancelJob = (id) => write(() => a.cancelJob!(id));
  if (a.startUpload) out.startUpload = (f, o) => write(() => a.startUpload!(f, o));
  if (a.putChunk) out.putChunk = (id, i, b, o) => read(() => a.putChunk!(id, i, b, o), o?.signal);
  if (a.uploadState) out.uploadState = (id, o) => read(() => a.uploadState!(id, o), o?.signal);
  if (a.completeUpload) out.completeUpload = (id, o) => write(() => a.completeUpload!(id, o));
  return out;
}
