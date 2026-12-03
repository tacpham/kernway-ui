// Figures for ui-stat (DOM-free, so tests and the server can use them).

export interface UiStatFormat {
  format?: "number" | "money" | "percent";
  currency?: string;
}

/** A figure in `locale`, compact past a million (4.2M) so a tile stays one line. */
export function formatFigure(value: number, locale: string, f: UiStatFormat = {}): string {
  const big = Math.abs(value) >= 1_000_000;
  const opts: Intl.NumberFormatOptions =
    f.format === "money" && f.currency
      ? { style: "currency", currency: f.currency, ...(big ? { notation: "compact", maximumFractionDigits: 1 } : {}) }
      : f.format === "percent"
        ? { style: "percent", maximumFractionDigits: 1 }
        : big
          ? { notation: "compact", maximumFractionDigits: 1 }
          : { maximumFractionDigits: 2 };
  return new Intl.NumberFormat(locale, opts).format(value);
}

/** The change from `previous` to `value` as a share (0.176); null when there is no base to compare. */
export function changeOf(value: number, previous: number): number | null {
  if (!Number.isFinite(value) || !Number.isFinite(previous) || previous === 0) return null;
  return (value - previous) / Math.abs(previous);
}
