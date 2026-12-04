/**
 * Renderers an app registers by name for ui-table's expanded rows (components.md 2.6):
 *
 *   registerRowRenderer("order-lines", (host, row, { data }) => { host.append(myLinesChart(row)); });
 *   // schema: "x-ui-table": { "expand": { "type": "order-lines" } }
 *
 * A renderer runs once per row, on its first expansion; what it puts in `host` is kept and shown
 * again when the row is opened later. It may be async (load, then draw).
 */
import type { UiDataClient } from "../../data/client.ts";
import type { UiRecord } from "../../data/types.ts";

export interface UiRowRenderContext {
  /** The table's data client, when it has one. */
  data: UiDataClient | null;
  locale: string;
}

export type UiRowRenderer = (host: HTMLElement, row: UiRecord, ctx: UiRowRenderContext) => void | Promise<void>;

const renderers = new Map<string, UiRowRenderer>();

export function registerRowRenderer(name: string, render: UiRowRenderer): void {
  renderers.set(name, render);
}

export function rowRenderer(name: string): UiRowRenderer | undefined {
  return renderers.get(name);
}
