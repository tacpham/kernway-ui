/**
 * Percentages as people read them: the value is the percent number (12.5 means 12.5 %), shown with
 * the locale's percent pattern ("12.5%" en, "12,5 %" de). DOM-free.
 */
import type { UiSchema } from "../../schema/types.ts";

/** Decimals for a percent field: `x-ui-options.fractionDigits`, else 2 at most. */
export function percentDigits(schema: UiSchema | undefined): number {
  const d = (schema?.["x-ui-options"] as { fractionDigits?: number } | undefined)?.fractionDigits;
  return typeof d === "number" ? d : 2;
}

/** Never hides digits the value has: 7.25 with 1 digit shows "7.25%", so what is seen is what is stored. */
export function formatPercent(value: number, locale: string, digits: number): string {
  const own = /\.(\d+)$/.exec(String(value))?.[1]?.length ?? 0;
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: Math.min(20, Math.max(digits, own)) }).format(value / 100);
}
