/**
 * Real time (backend-contract.md 12, optional): changes made by others, as Server-Sent Events, fed
 * to a data client, which re-reads what they touch and tells the components listening.
 *
 *   const live = uiEvents(client, { url: "/api/ui-events", resources: ["orders", "customers"] });
 *   live.status.value;   // "connecting" | "open" | "lost"
 *   live.close();
 *
 * - The browser's EventSource reconnects by itself after a drop. Changes may have been missed while
 *   the line was down, so on reconnecting every resource listened to is read again.
 * - An event that is not a well-formed change is ignored (and reported once in the console).
 * - Events carry no data, only what changed; the data still comes through the usual reads.
 */
import { signal, type UiReadonlySignal } from "../core/signal.ts";
import type { UiChange, UiDataClient } from "./client.ts";

export type UiEventsStatus = "connecting" | "open" | "lost";

/** What uiEvents needs of an EventSource (the browser's, or a stand-in in tests). */
export interface UiEventSourceLike {
  addEventListener(type: string, listener: (e: MessageEvent) => void): void;
  close(): void;
  onopen: ((e: Event) => void) | null;
  onerror: ((e: Event) => void) | null;
}

export interface UiEventsOptions {
  /** The events endpoint (default "/ui-events"); `resources=` is added. */
  url?: string;
  resources: readonly string[];
  /** Makes the connection (default: `new EventSource(url, { withCredentials: true })`). */
  connect?: (url: string) => UiEventSourceLike;
}

export interface UiEvents {
  readonly status: UiReadonlySignal<UiEventsStatus>;
  close(): void;
}

/** A change event's data, checked; null when it is not one. */
export function parseChange(data: string): UiChange | null {
  let v: unknown;
  try {
    v = JSON.parse(data);
  } catch {
    return null;
  }
  const c = v as Partial<UiChange> | null;
  if (!c || typeof c.resource !== "string" || !["create", "update", "delete"].includes(c.op as string)) return null;
  if (typeof c.id !== "string" && typeof c.id !== "number") return null;
  return { resource: c.resource, op: c.op!, id: c.id, ...(typeof c.version === "number" ? { version: c.version } : {}) };
}

export function uiEvents(client: UiDataClient, opts: UiEventsOptions): UiEvents {
  const status = signal<UiEventsStatus>("connecting");
  const base = opts.url ?? "/ui-events";
  const url = `${base}${base.includes("?") ? "&" : "?"}resources=${opts.resources.map(encodeURIComponent).join(",")}`;
  const source = (opts.connect ?? ((u) => new EventSource(u, { withCredentials: true }) as unknown as UiEventSourceLike))(url);
  const listened = new Set(opts.resources);
  let dropped = false;
  let warned = false;
  source.onopen = () => {
    // Back after a drop: what changed meanwhile was not heard.
    if (dropped) for (const r of listened) client.invalidate(r);
    dropped = false;
    status.value = "open";
  };
  source.onerror = () => {
    dropped = true;
    status.value = "lost";
  };
  source.addEventListener("change", (e) => {
    const change = parseChange(String(e.data));
    if (!change) {
      if (!warned) console.warn(`UI1601: an event that is not a change was ignored: ${String(e.data).slice(0, 120)}`);
      warned = true;
      return;
    }
    if (listened.has(change.resource)) client.receive(change);
  });
  return {
    status,
    close: () => {
      source.close();
      status.value = "lost";
    },
  };
}
