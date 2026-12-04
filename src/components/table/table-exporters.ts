/**
 * Export formats an app adds to ui-table's export menu (components.md 2.7), by name:
 *
 *   registerExporter("xml", {
 *     label: "XML", extension: "xml", type: "application/xml",
 *     write: (rows, columns) => toMyXml(rows, columns),
 *   });
 *
 * The menu lists them after the built-in formats (a table's `formats` can still pick). `write` gets
 * the chosen rows and the columns shown, in order, and returns the file: text, bytes or a Blob.
 * Above the client limit the name goes to the server's export job as its `format`.
 */
import type { UiRecord } from "../../data/types.ts";
import type { UiResolvedColumn } from "./table-model.ts";

export interface UiExporter {
  /** The menu text: an i18n key, or the text itself. */
  label: string;
  extension: string;
  /** The file's MIME type. */
  type: string;
  write(rows: readonly UiRecord[], columns: readonly UiResolvedColumn[], ctx: { locale: string }): string | Uint8Array | Blob | Promise<string | Uint8Array | Blob>;
}

const exporters = new Map<string, UiExporter>();

export function registerExporter(name: string, exporter: UiExporter): void {
  exporters.set(name, exporter);
}

/** The registered exporters, in the order they were added. */
export function registeredExporters(): [string, UiExporter][] {
  return [...exporters];
}
