/**
 * Money as people read and type it in their locale: "1.234.567,5" (vi), "1,234,567.5" (en).
 * DOM-free, shared by <ui-money> and the table's cells.
 */
import type { UiSchema } from "../../schema/types.ts";
import { parseNumber } from "../number/parse-number.ts";

interface MoneyOptions {
  currency?: string;
  fractionDigits?: number;
}

/** Decimals for a money field: `x-ui-options.fractionDigits`, else the currency's, else 2. */
export function moneyDigits(schema: UiSchema | undefined): number {
  const o = (schema?.["x-ui-options"] ?? {}) as MoneyOptions;
  if (typeof o.fractionDigits === "number") return o.fractionDigits;
  if (o.currency) {
    try {
      return new Intl.NumberFormat("en", { style: "currency", currency: o.currency }).resolvedOptions().maximumFractionDigits ?? 2;
    } catch {
      return 2;
    }
  }
  return 2;
}

/** The currency of a money field (`x-ui-options.currency`), when it is a valid ISO 4217 code. */
export function moneyCurrency(schema: UiSchema | undefined): string | undefined {
  const c = (schema?.["x-ui-options"] as MoneyOptions | undefined)?.currency;
  if (!c) return undefined;
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: c });
    return c;
  } catch {
    return undefined;
  }
}

/** An amount in `locale`; with a currency, with its symbol where the locale puts it ("$12.50", "12,50 €"). */
export function formatMoney(value: number, locale: string, digits: number, currency?: string): string {
  const style: Intl.NumberFormatOptions = currency ? { style: "currency", currency, currencyDisplay: "narrowSymbol" } : {};
  return new Intl.NumberFormat(locale, { ...style, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

/** The group and decimal marks of `locale`. */
function marks(locale: string): { group: string; decimal: string } {
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  return { group: parts.find((p) => p.type === "group")?.value ?? ",", decimal: parts.find((p) => p.type === "decimal")?.value ?? "." };
}

/**
 * Text typed in `locale` → a number; empty → undefined; anything else stays text so the validator
 * reports it. Group marks are dropped ("1.234.567" in vi is 1234567); a plain "." or "," with
 * no group mark around it reads as the decimal point, so "12.5" works in any locale.
 */
export function parseMoney(text: string, locale: string): number | string | undefined {
  const s = text.trim().replace(/[\s  ]/g, "");
  if (s === "") return undefined;
  const { group, decimal } = marks(locale);
  const groups = s.split(group).length - 1;
  const decimals = s.split(decimal).length - 1;
  let plain = s;
  if (groups > 0 && (decimals > 0 || groups > 1 || /\d{3}$/.test(s.split(group).pop() ?? ""))) {
    plain = s.split(group).join("").replace(decimal, ".");
  } else if (decimals === 1) plain = s.replace(decimal, ".");
  const n = parseNumber(plain);
  return typeof n === "number" ? n : text;
}
