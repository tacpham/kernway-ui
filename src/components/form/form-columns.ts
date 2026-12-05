/**
 * `x-ui-layout.cols` (architecture.md 8.5): how many columns a form's fields take by the room the
 * form has, in place of the default (1, 2 from 40rem, 3 from 72rem).
 *
 *   "x-ui-layout": { "cols": { "xs": 1, "md": 2, "xl": 4 } }   // from each width up
 *   "x-ui-layout": { "cols": 4 }                                // the default steps, up to 4 (90rem)
 *
 * Widths (of the form, in rem): xs 0, sm 30, md 40, lg 56, xl 72, xxl 90. A field that spans the
 * row (long text, groups, lists) still does.
 */
export const UI_FORM_STEPS = { xs: 0, sm: 30, md: 40, lg: 56, xl: 72, xxl: 90 } as const;
export type UiFormStep = keyof typeof UI_FORM_STEPS;
export type UiFormCols = number | Partial<Record<UiFormStep, number>>;

/** The default steps: 1, 2 from md, 3 from xl, 4 from xxl. */
const DEFAULT: [number, number][] = [[0, 1], [40, 2], [72, 3], [90, 4]];

/** The columns for a form `rem` wide. */
export function columnsAt(cols: UiFormCols, rem: number): number {
  if (typeof cols === "number") {
    let n = 1;
    for (const [w, c] of DEFAULT) if (rem >= w) n = c;
    return Math.max(1, Math.min(cols, n));
  }
  let n = 1;
  const steps = Object.entries(cols).filter(([k]) => k in UI_FORM_STEPS).sort(([a], [b]) => UI_FORM_STEPS[a as UiFormStep] - UI_FORM_STEPS[b as UiFormStep]);
  for (const [k, c] of steps) if (rem >= UI_FORM_STEPS[k as UiFormStep] && typeof c === "number" && c >= 1) n = Math.floor(c);
  return n;
}

/** Follows the width of `measure` (the form, or its fields beside an aside): `--ui-form-cols` and `data-ui-cols` on `form`. Returns the stop. */
export function followColumns(form: HTMLElement, cols: UiFormCols, measure: HTMLElement = form): () => void {
  const observer = new ResizeObserver(([entry]) => {
    const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const n = columnsAt(cols, (entry?.contentRect.width ?? measure.clientWidth) / root);
    form.style.setProperty("--ui-form-cols", String(n));
    form.dataset["uiCols"] = String(n);
  });
  observer.observe(measure);
  return () => {
    observer.disconnect();
    form.style.removeProperty("--ui-form-cols");
    delete form.dataset["uiCols"];
  };
}
