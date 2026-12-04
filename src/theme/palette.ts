/**
 * Colour roles of every theme, derived from seeds (architecture.md 7.10). The single source for
 * src/styles/themes/color.css (tools/build-themes.ts writes it) and for the contrast tests.
 * - A role is a seed at a fixed OKLCH lightness, its chroma capped: the browser computes it with
 *   `oklch(from <seed> <l> min(c, <cap>) h)`, so an app changes one seed and contrast still holds.
 * - Neutral roles take the primary seed's hue with the style pack's `--ui-neutral-chroma` cap
 *   (0 in crisp: pure grays; a little in soft: grays tinted with the brand hue).
 * - High contrast uses fixed seeds (yellow on black), not the app's brand colour.
 */
import { mapToSrgb, clipToSrgb, hexToRgb, rgbToOklch, type Rgb } from "./color.ts";

export const UI_THEMES = ["light", "dark", "high-contrast"] as const;
export type UiThemeName = (typeof UI_THEMES)[number];
export type UiSeedName = "primary" | "danger" | "success" | "warning" | "neutral";

/** Defaults an app overrides with --ui-seed, --ui-seed-danger, --ui-seed-success, --ui-seed-warning. */
export const UI_SEEDS: Record<Exclude<UiSeedName, "neutral">, string> = {
  primary: "#0b57d0",
  danger: "#da1e28",
  success: "#198038",
  warning: "#f1c21b",
};

/** Seeds a theme uses instead of the app's: high contrast is yellow on black whatever the brand. */
export const UI_FIXED_SEEDS: Partial<Record<UiThemeName, Partial<Record<UiSeedName, string>>>> = {
  "high-contrast": { primary: "#ffff00", neutral: "#000000" },
};

/** [lightness, chroma cap]; a neutral role's cap is the pack's --ui-neutral-chroma (null here). */
type Tone = readonly [number, number | null];
export interface UiRole { seed: UiSeedName; tones: Record<UiThemeName, Tone> }

const accent = (seed: UiSeedName, hc: number): Record<string, UiRole> => ({
  [seed === "primary" ? "color-primary" : `color-${seed}`]: { seed, tones: { light: [0.5, 0.22], dark: [0.8, 0.16], "high-contrast": [hc, 0.25] } },
  [`color-on-${seed}`]: { seed, tones: { light: [1, 0], dark: [0.2, 0.06], "high-contrast": [0, 0] } },
  [`color-${seed}-container`]: { seed, tones: { light: [0.94, 0.05], dark: [0.32, 0.09], "high-contrast": [0, 0] } },
  [`color-on-${seed}-container`]: { seed, tones: { light: [0.3, 0.14], dark: [0.92, 0.05], "high-contrast": [1, 0] } },
});
const neutral = (light: number, dark: number, hc: number): UiRole => ({ seed: "neutral", tones: { light: [light, null], dark: [dark, null], "high-contrast": [hc, null] } });

/** Role name (without --ui-) -> how it is derived. */
export const UI_ROLES: Record<string, UiRole> = {
  ...accent("primary", 0.97),
  ...accent("danger", 0.78),
  ...accent("success", 0.82),
  ...accent("warning", 0.9),
  surface: neutral(1, 0.18, 0),
  "surface-sunken": neutral(0.97, 0.14, 0),
  "surface-raised": neutral(1, 0.24, 0),
  "surface-header": neutral(0.93, 0.26, 0),
  text: neutral(0.22, 0.94, 1),
  "text-muted": neutral(0.48, 0.76, 1),
  border: neutral(0.62, 0.58, 1),
  "border-subtle": neutral(0.9, 0.32, 1),
};

/** Pairs that must reach a WCAG contrast in every theme: [foreground, background, minimum]. */
export const UI_CONTRAST: readonly (readonly [string, string, number])[] = [
  ...["surface", "surface-sunken", "surface-raised", "surface-header"].flatMap((bg) => [
    ["text", bg, 4.5] as const,
    ["text-muted", bg, 4.5] as const,
  ]),
  ["border", "surface", 3],
  ["border", "surface-sunken", 3],
  ["color-primary", "surface-sunken", 3],
  ...(["primary", "danger", "success", "warning"] as const).flatMap((s) => {
    const base = s === "primary" ? "color-primary" : `color-${s}`;
    return [
      [base, "surface", 4.5] as const,
      [`color-on-${s}`, base, 4.5] as const,
      [`color-on-${s}-container`, `color-${s}-container`, 4.5] as const,
      ["text", `color-${s}-container`, 4.5] as const,
    ];
  }),
];

/**
 * Chart series colours --ui-chart-1…12 (architecture.md 7.3): the primary seed's hue turned by the
 * golden angle each time (neighbours far apart on the wheel, the first the brand's own), at one
 * lightness and chroma per theme, so every series reads on the surface (WCAG 3:1 for graphics).
 */
export const UI_CHART = {
  hues: Array.from({ length: 12 }, (_, i) => Math.round((i * 137.5) % 360 * 10) / 10),
  tones: { light: [0.55, 0.15], dark: [0.76, 0.13], "high-contrast": [0.86, 0.17] } as Record<UiThemeName, readonly [number, number]>,
};

export interface UiSeeds { primary: string; danger: string; success: string; warning: string }

/** The sRGB colour of chart series `n` (1…12). */
export function chartColor(n: number, theme: UiThemeName, seeds: UiSeeds, gamut: "clip" | "map" = "map"): Rgb {
  const hex = UI_FIXED_SEEDS[theme]?.primary ?? seeds.primary;
  const seed = rgbToOklch(hexToRgb(hex));
  const [l, c] = UI_CHART.tones[theme];
  const h = ((Number.isNaN(seed.h) ? 0 : seed.h) + UI_CHART.hues[n - 1]!) % 360;
  return gamut === "clip" ? clipToSrgb({ l, c, h }) : mapToSrgb({ l, c, h });
}

/** The sRGB colour a role shows, as a browser that `clip`s or `map`s out-of-gamut colours would. */
export function roleColor(role: string, theme: UiThemeName, seeds: UiSeeds, neutralChroma: number, gamut: "clip" | "map" = "map"): Rgb {
  const r = UI_ROLES[role];
  if (!r) throw new Error(`no role ${role}`);
  const fixed = UI_FIXED_SEEDS[theme] ?? {};
  const hex = fixed[r.seed] ?? (r.seed === "neutral" ? seeds.primary : seeds[r.seed]);
  const seed = rgbToOklch(hexToRgb(hex));
  const [l, cap] = r.tones[theme];
  const c = { l, c: Math.min(seed.c, cap ?? neutralChroma), h: seed.h };
  return gamut === "clip" ? clipToSrgb(c) : mapToSrgb(c);
}
