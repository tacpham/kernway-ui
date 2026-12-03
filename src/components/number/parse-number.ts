/** Text → number for number widgets; empty is "no value"; text that is not a number stays text. */
export function parseNumber(text: string): number | string | undefined {
  const s = text.trim().replace(/\s/g, "").replace(",", ".");
  if (s === "") return undefined;
  const n = Number(s);
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) && Number.isFinite(n) ? n : text;
}
