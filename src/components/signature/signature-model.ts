/** ui-signature's drawing, DOM-free: strokes → a smooth SVG path, the kept SVG document. */
const NS = "http://www.w3.org/2000/svg";
export const W = 400;
export const H = 150;
const INK = "#000";
export type Point = [number, number];

/** A smooth path through the points: quadratic curves between midpoints. */
export function strokePath(points: readonly Point[]): string {
  const r = (n: number): number => Math.round(n * 10) / 10;
  const [first] = points;
  if (!first) return "";
  if (points.length === 1) return `M${r(first[0])} ${r(first[1])}l0.1 0`;
  let d = `M${r(first[0])} ${r(first[1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]!;
    const [nx, ny] = points[i + 1]!;
    d += `Q${r(x)} ${r(y)} ${r((x + nx) / 2)} ${r((y + ny) / 2)}`;
  }
  const last = points.at(-1)!;
  return `${d}L${r(last[0])} ${r(last[1])}`;
}

/** The signature as an SVG document: strokes, or a typed name. */
export function signatureSvg(strokes: readonly (readonly Point[])[], typed = ""): string {
  const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const body = typed
    ? `<text x="${W / 2}" y="${H * 0.62}" text-anchor="middle" font-size="48" font-family="'Segoe Script','Bradley Hand','Brush Script MT',cursive" fill="${INK}">${esc(typed)}</text>`
    : `<path d="${strokes.map(strokePath).join("")}" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<svg xmlns="${NS}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${body}</svg>`;
}
