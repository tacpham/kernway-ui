import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { compareImages, crc32, decodePng, encodePng, type UiImage } from "../../tools/png.ts";

const image = (w: number, h: number, at: (x: number, y: number) => [number, number, number, number]): UiImage => {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(at(x, y), (y * w + x) * 4);
  return { width: w, height: h, data };
};

test("png: crc32 of a known string", () => {
  assert.equal(crc32(new TextEncoder().encode("IEND")), 0xae426082);
});

test("png: what it writes it reads back", () => {
  const img = image(7, 5, (x, y) => [x * 30, y * 50, (x + y) * 10, 255 - x]);
  const back = decodePng(encodePng(img));
  assert.equal(back.width, 7);
  assert.equal(back.height, 5);
  assert.deepEqual([...back.data], [...img.data]);
});

test("png: reads RGB rows with every filter type", () => {
  // 3x5 RGB, one row per filter (0 none, 1 sub, 2 up, 3 average, 4 Paeth), written by hand.
  const w = 3;
  const h = 5;
  const pixels = image(w, h, (x, y) => [10 * x + y, 20 + y * 3, 200 - x * 7, 255]);
  const rgb = (x: number, y: number, k: number): number => (x < 0 || y < 0 ? 0 : (pixels.data[(y * w + x) * 4 + k] as number));
  const raw: number[] = [];
  for (let y = 0; y < h; y++) {
    raw.push(y);
    for (let x = 0; x < w; x++) {
      for (let k = 0; k < 3; k++) {
        const v = rgb(x, y, k);
        const a = rgb(x - 1, y, k);
        const b = rgb(x, y - 1, k);
        const c = rgb(x - 1, y - 1, k);
        const p = a + b - c;
        const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
        const pred = [0, a, b, (a + b) >> 1, paeth][y] as number;
        raw.push((v - pred) & 0xff);
      }
    }
  }
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, w);
  new DataView(header.buffer).setUint32(4, h);
  header.set([8, 2, 0, 0, 0], 8);
  const chunk = (type: string, body: Uint8Array): number[] => {
    const head = [...new TextEncoder().encode(type), ...body];
    const len = body.length;
    const crc = crc32(new Uint8Array(head));
    return [len >>> 24, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...head, crc >>> 24, (crc >>> 16) & 255, (crc >>> 8) & 255, crc & 255];
  };
  const file = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...chunk("IHDR", header), ...chunk("IDAT", deflateSync(new Uint8Array(raw))), ...chunk("IEND", new Uint8Array(0))]);
  assert.deepEqual([...decodePng(file).data], [...pixels.data]);
});

test("png: compare counts the pixels that moved past the tolerance and marks them", () => {
  const a = image(4, 4, () => [100, 100, 100, 255]);
  const b = image(4, 4, (x, y) => (x === 1 && y === 2 ? [180, 100, 100, 255] : x === 3 ? [110, 100, 100, 255] : [100, 100, 100, 255]));
  const d = compareImages(a, b);
  assert.equal(d.differing, 1);
  assert.equal(d.ratio, 1 / 16);
  assert.deepEqual([...(d.marked?.data.subarray((2 * 4 + 1) * 4, (2 * 4 + 1) * 4 + 4) ?? [])], [255, 0, 0, 255]);
  const other = compareImages(a, image(5, 4, () => [0, 0, 0, 255]));
  assert.equal(other.sameSize, false);
  assert.equal(other.ratio, 1);
  assert.throws(() => decodePng(new Uint8Array([1, 2, 3])), /not a PNG/);
});

test("visual: pictures are found in a run's steps and named after them", async () => {
  const { collectShots, shotName } = await import("../../tools/visual.ts");
  assert.equal(shotName("shot form crisp high-contrast 375"), "form-crisp-high-contrast-375");
  const png = encodePng(image(1, 1, () => [1, 2, 3, 255]));
  let b64 = "";
  for (const b of png) b64 += String.fromCharCode(b);
  const run = { steps: [{ name: "open" }, { name: "loop", steps: [{ name: "shot table soft dark 1440", saved: { shot: { png_base64: btoa(b64) } } }, { name: "tool reins_screenshot", saved: { s: { png_base64: btoa(b64) } } }] }] };
  const shots = collectShots(run);
  assert.deepEqual(shots.map((s) => s.name), ["table-soft-dark-1440", "shot-0002"]);
  assert.deepEqual([...shots[0]!.png], [...png]);
});
