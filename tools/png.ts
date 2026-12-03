// PNG in and out, with node:zlib only (dev-test.md: screenshot comparison without a library).
// Reads 8-bit, non-interlaced images (grey, grey+alpha, RGB, RGBA: what browsers capture) into RGBA;
// writes RGBA.
import { deflateSync, inflateSync } from "node:zlib";

export interface UiImage {
  width: number;
  height: number;
  /** RGBA, 4 bytes a pixel, rows top to bottom. */
  data: Uint8Array;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u32 = (b: Uint8Array, at: number): number => (((b[at] as number) << 24) | ((b[at + 1] as number) << 16) | ((b[at + 2] as number) << 8) | (b[at + 3] as number)) >>> 0;

export function decodePng(bytes: Uint8Array): UiImage {
  if (!SIGNATURE.every((v, i) => bytes[i] === v)) throw new Error("png: not a PNG file");
  let at = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Uint8Array[] = [];
  while (at < bytes.length) {
    const length = u32(bytes, at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      width = u32(body, 0);
      height = u32(body, 4);
      const depth = body[8];
      const color = body[9] as number;
      if (depth !== 8) throw new Error(`png: bit depth ${String(depth)} is not read (8 only)`);
      if (body[12] !== 0) throw new Error("png: interlaced images are not read");
      channels = CHANNELS[color] ?? 0;
      if (!channels) throw new Error(`png: colour type ${color} is not read`);
    } else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    at += 12 + length;
  }
  const joined = new Uint8Array(idat.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of idat) {
    joined.set(c, o);
    o += c.length;
  }
  const raw = inflateSync(joined);
  const stride = width * channels;
  const rows = new Uint8Array(stride * height);
  // One loop per filter type, so the per-byte work has no branches (pictures run to millions of pixels).
  const r = rows as unknown as number[];
  const s = raw as unknown as number[];
  for (let y = 0; y < height; y++) {
    const filter = s[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    const up = dst - stride;
    if (filter === 0 || (filter === 2 && y === 0)) rows.set(raw.subarray(src, src + stride), dst);
    else if (filter === 1) {
      for (let x = 0; x < stride; x++) r[dst + x] = (s[src + x]! + (x >= channels ? r[dst + x - channels]! : 0)) & 255;
    } else if (filter === 2) {
      for (let x = 0; x < stride; x++) r[dst + x] = (s[src + x]! + r[up + x]!) & 255;
    } else if (filter === 3) {
      for (let x = 0; x < stride; x++) r[dst + x] = (s[src + x]! + (((x >= channels ? r[dst + x - channels]! : 0) + (y > 0 ? r[up + x]! : 0)) >> 1)) & 255;
    } else if (filter === 4) {
      for (let x = 0; x < stride; x++) {
        const a = x >= channels ? r[dst + x - channels]! : 0;
        const b = y > 0 ? r[up + x]! : 0;
        const c = x >= channels && y > 0 ? r[up + x - channels]! : 0;
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        r[dst + x] = (s[src + x]! + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    } else throw new Error(`png: unknown row filter ${String(filter)}`);
  }
  if (channels === 4) return { width, height, data: rows };
  const data = new Uint8Array(width * height * 4);
  const d = data as unknown as number[];
  for (let i = 0, j = 0, o = 0; i < width * height; i++, j += channels, o += 4) {
    const g = r[j]!;
    if (channels <= 2) {
      d[o] = g;
      d[o + 1] = g;
      d[o + 2] = g;
      d[o + 3] = channels === 2 ? r[j + 1]! : 255;
    } else {
      d[o] = g;
      d[o + 1] = r[j + 1]!;
      d[o + 2] = r[j + 2]!;
      d[o + 3] = 255;
    }
  }
  return { width, height, data };
}

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

export function encodePng(img: UiImage): Uint8Array {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, img.width);
  view.setUint32(4, img.height);
  header.set([8, 6, 0, 0, 0], 8);
  const stride = img.width * 4;
  const raw = new Uint8Array((stride + 1) * img.height);
  for (let y = 0; y < img.height; y++) raw.set(img.data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const parts = [new Uint8Array(SIGNATURE), chunk("IHDR", header), chunk("IDAT", deflateSync(raw, { level: 6 })), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export interface UiImageDiff {
  /** Pixels whose colour moved more than the tolerance on any channel. */
  differing: number;
  /** differing / all pixels (1 when the sizes differ). */
  ratio: number;
  sameSize: boolean;
  /** The new image greyed, with the differing pixels in red (null when the sizes differ). */
  marked: UiImage | null;
}

/** Compares two images; `tolerance` (0–255) absorbs anti-aliasing noise. */
export function compareImages(before: UiImage, after: UiImage, tolerance = 16): UiImageDiff {
  if (before.width !== after.width || before.height !== after.height) return { differing: after.width * after.height, ratio: 1, sameSize: false, marked: null };
  const n = after.width * after.height;
  const marked = new Uint8Array(n * 4);
  let differing = 0;
  for (let i = 0; i < n * 4; i += 4) {
    let off = false;
    for (let k = 0; k < 4; k++) if (Math.abs((before.data[i + k] as number) - (after.data[i + k] as number)) > tolerance) off = true;
    if (off) {
      differing++;
      marked.set([255, 0, 0, 255], i);
    } else {
      const g = 200 + (((after.data[i] as number) + (after.data[i + 1] as number) + (after.data[i + 2] as number)) / 3 / 255) * 55;
      marked.set([g, g, g, 255], i);
    }
  }
  return { differing, ratio: n ? differing / n : 0, sameSize: true, marked: { width: after.width, height: after.height, data: marked } };
}
