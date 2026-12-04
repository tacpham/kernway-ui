import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { contrast, hexToRgb, mapToSrgb, oklchToRgb, rgbToHex, rgbToOklch } from "../../src/theme/color.ts";
import { chartColor, roleColor, UI_CONTRAST, UI_SEEDS, UI_THEMES, type UiSeeds } from "../../src/theme/palette.ts";
import { themeCss } from "../../tools/build-themes.ts";

test("colour maths: hex <-> OKLCH round-trips; known values", () => {
  for (const hex of ["#000000", "#ffffff", "#0b57d0", "#da1e28", "#f1c21b", "#198038", "#7f7f7f"]) {
    assert.equal(rgbToHex(oklchToRgb(rgbToOklch(hexToRgb(hex)))), hex);
  }
  const white = rgbToOklch(hexToRgb("#ffffff"));
  assert.ok(Math.abs(white.l - 1) < 1e-4 && white.c < 1e-4);
  assert.ok(Math.abs(contrast(hexToRgb("#000000"), hexToRgb("#ffffff")) - 21) < 1e-9);
  assert.equal(Math.round(contrast(hexToRgb("#767676"), hexToRgb("#ffffff")) * 100) / 100, 4.54);
  // an out-of-gamut colour maps to one in gamut with the same lightness, less chroma
  const mapped = rgbToOklch(mapToSrgb({ l: 0.9, c: 0.3, h: 260 }));
  assert.ok(Math.abs(mapped.l - 0.9) < 0.02 && mapped.c < 0.3);
});

/** Seeds of every hue at three chromas, plus the defaults. */
function seedSet(): string[] {
  const out = [UI_SEEDS.primary, UI_SEEDS.danger, UI_SEEDS.success, UI_SEEDS.warning, "#0f766e", "#7c3aed", "#ea580c", "#000000", "#ffffff"];
  for (let h = 0; h < 360; h += 20) for (const c of [0.06, 0.14, 0.3]) out.push(rgbToHex(mapToSrgb({ l: 0.6, c, h })));
  return out;
}

test("every required pair reaches its contrast for seeds of every hue, in every theme and pack, clipped or mapped", () => {
  const failures: string[] = [];
  let checked = 0;
  for (const primary of seedSet()) {
    const seeds: UiSeeds = { ...UI_SEEDS, primary };
    for (const theme of UI_THEMES) {
      for (const neutralChroma of [0, 0.012]) {
        for (const gamut of ["clip", "map"] as const) {
          for (const [fg, bg, min] of UI_CONTRAST) {
            const ratio = contrast(roleColor(fg, theme, seeds, neutralChroma, gamut), roleColor(bg, theme, seeds, neutralChroma, gamut));
            checked++;
            if (ratio < min) failures.push(`${theme} ${primary} n${neutralChroma} ${gamut}: ${fg} on ${bg} = ${ratio.toFixed(2)} < ${min}`);
          }
        }
      }
    }
  }
  assert.ok(checked > 10_000);
  assert.deepEqual([...new Set(failures)].slice(0, 15), []);
});

test("the other seeds (danger, success, warning) of every hue also hold", () => {
  const failures: string[] = [];
  for (const s of seedSet()) {
    const seeds: UiSeeds = { primary: UI_SEEDS.primary, danger: s, success: s, warning: s };
    for (const theme of UI_THEMES) {
      for (const gamut of ["clip", "map"] as const) {
        for (const [fg, bg, min] of UI_CONTRAST) {
          const ratio = contrast(roleColor(fg, theme, seeds, 0.012, gamut), roleColor(bg, theme, seeds, 0.012, gamut));
          if (ratio < min) failures.push(`${theme} ${s} ${gamut}: ${fg} on ${bg} = ${ratio.toFixed(2)} < ${min}`);
        }
      }
    }
  }
  assert.deepEqual([...new Set(failures)].slice(0, 15), []);
});

test("chart colours reach 3:1 on every surface, for seeds of every hue, in every theme", () => {
  const failures: string[] = [];
  for (const primary of seedSet()) {
    const seeds: UiSeeds = { ...UI_SEEDS, primary };
    for (const theme of UI_THEMES) {
      for (const gamut of ["clip", "map"] as const) {
        for (let n = 1; n <= 12; n++) {
          for (const bg of ["surface", "surface-raised"]) {
            const ratio = contrast(chartColor(n, theme, seeds, gamut), roleColor(bg, theme, seeds, 0.012, gamut));
            if (ratio < 3) failures.push(`${theme} ${primary} ${gamut}: chart-${n} on ${bg} = ${ratio.toFixed(2)}`);
          }
        }
      }
    }
  }
  assert.deepEqual([...new Set(failures)].slice(0, 15), []);
});

test("color.css is generated from the palette and current", () => {
  assert.equal(readFileSync(join(import.meta.dirname, "../../src/styles/themes/color.css"), "utf8"), themeCss());
});
