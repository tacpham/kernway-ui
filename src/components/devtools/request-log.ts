/**
 * The request log of ui-devtools: an adapter wrapper that records every call (what, how long, how it
 * ended) in a signal, the last `max` (200) kept. For development: wrap the adapter only there.
 *
 *   const client = new UiDataClient(recorded(new UiRestAdapter({ base: "/api" })));
 */
import { signal, type UiReadonlySignal } from "../../core/signal.ts";
import type { UiAdapter } from "../../data/types.ts";

export interface UiRequestEntry {
  id: number;
  method: string;
  /** The resource or id, and a short form of the query. */
  target: string;
  started: number;
  ms?: number;
  outcome: "pending" | "ok" | "error" | "cancelled";
  detail?: string;
}

const log = signal<readonly UiRequestEntry[]>([]);
let next = 1;

/** The calls recorded so far, newest last. */
export const requestLog: UiReadonlySignal<readonly UiRequestEntry[]> = log;

export function clearRequestLog(): void {
  log.value = [];
}

const METHODS = ["list", "get", "create", "update", "remove", "startExport", "startImport", "job", "cancelJob", "startUpload", "putChunk", "uploadState", "completeUpload"] as const;

/** A short text for a call's arguments. */
function describe(method: string, args: unknown[]): string {
  const [first, second] = args;
  if (method === "list") {
    const q = JSON.stringify(second ?? {});
    return `${String(first)} ${q === "{}" ? "" : q.length > 160 ? `${q.slice(0, 159)}…` : q}`.trim();
  }
  if (method === "putChunk") return `${String(first)} #${String(second)}`;
  if (["get", "update", "remove"].includes(method)) return `${String(first)}/${String(second)}`;
  return typeof first === "object" ? JSON.stringify(first).slice(0, 80) : String(first ?? "");
}

export function recorded(adapter: UiAdapter, max = 200): UiAdapter {
  const out = {} as Record<string, unknown>;
  const a = adapter as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
  for (const method of METHODS) {
    const call = a[method];
    if (typeof call !== "function") continue;
    out[method] = (...args: unknown[]) => {
      const entry: UiRequestEntry = { id: next++, method, target: describe(method, args), started: performance.now(), outcome: "pending" };
      log.value = [...log.peek(), entry].slice(-max);
      const done = (outcome: UiRequestEntry["outcome"], detail?: string): void => {
        const ended = { ...entry, outcome, ms: Math.round(performance.now() - entry.started), ...(detail ? { detail } : {}) };
        log.value = log.peek().map((e) => (e.id === entry.id ? ended : e));
      };
      return call.apply(adapter, args).then(
        (v) => (done("ok", method === "list" ? `${(v as { items?: unknown[] }).items?.length ?? 0} rows` : undefined), v),
        (err: unknown) => {
          const name = (err as { name?: string })?.name;
          done(name === "AbortError" || /abort|replaced|gone/i.test(String((err as Error)?.message)) ? "cancelled" : "error", err instanceof Error ? err.message : String(err));
          throw err;
        },
      );
    };
  }
  return out as unknown as UiAdapter;
}
