// ui-qrcode and ui-barcode: what they draw is read back by the browser's own detector
// (BarcodeDetector) when it has one: QR codes small and large (version bits), Unicode text,
// Code 128 switching code sets, EAN-13 with its check digit; bad values say why.
import "../../src/components/qrcode/ui-qrcode.ts";
import "../../src/components/barcode/ui-barcode.ts";

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string; format: string }[]>;
}
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

/** The element's SVG drawn on a canvas, `scale` px per unit, with a white margin. */
async function canvasOf(el: HTMLElement, scale: number): Promise<HTMLCanvasElement> {
  const svg = el.querySelector("svg")!;
  const [, , w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
  const text = new XMLSerializer().serializeToString(svg).replace("<svg", `<svg width="${w! * scale}" height="${h! * scale}"`);
  // Classes carry the colours in the page; outside it the drawing needs them inline.
  const inline = text.replace(/class="ui-(qrcode|barcode)__paper"/g, 'fill="#fff"').replace(/class="ui-(qrcode|barcode)__(ink|text)"/g, 'fill="#000"');
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(inline)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = w! * scale + 40;
  c.height = h! * scale + 40;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 20, 20);
  return c;
}

const make = (tag: string, attrs: Record<string, string>): HTMLElement => {
  const e = document.createElement(tag);
  e.setAttribute("lang", "en-US");
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  document.getElementById("stage")?.append(e);
  return e;
};

export const codeTests: [string, () => Promise<void>][] = [
  [
    "ui-qrcode / ui-barcode: drawn as named images, read back by the browser's detector, bad values explained",
    async () => {
      const made: HTMLElement[] = [];
      try {
        const qrText = "https://example.com/orders/42?name=Zoë&note=ünïcode";
        const longText = "Line items: " + Array.from({ length: 30 }, (_, i) => `item-${i}`).join(",");
        const qr = make("ui-qrcode", { value: qrText, label: "Order 42" });
        const big = make("ui-qrcode", { value: longText, level: "H" });
        const b128 = make("ui-barcode", { value: "AB1234567CD" });
        const ean = make("ui-barcode", { value: "400638133393", format: "ean13" });
        made.push(qr, big, b128, ean);
        const svg = qr.querySelector("svg")!;
        if (svg.getAttribute("role") !== "img" || svg.getAttribute("aria-label") !== "Order 42") throw new Error("qr name");
        if (ean.querySelector("svg")?.getAttribute("aria-label") !== "Barcode: 4006381333931") throw new Error("ean name with its check digit");
        if (Number(big.querySelector("svg")!.getAttribute("viewBox")!.split(" ")[2]) - 8 < 45) throw new Error("long text should need version 7 or more");
        // Bad values.
        const bad = make("ui-barcode", { value: "4006381333932", format: "ean13" });
        const tab = make("ui-barcode", { value: "a\tb" });
        made.push(bad, tab);
        if (bad.textContent !== "Not a valid EAN-13 number." || !tab.textContent?.startsWith("A barcode takes")) throw new Error("bad value messages");
        const D = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
        const formats = D ? await D.getSupportedFormats() : [];
        if (!D || !formats.includes("qr_code")) {
          console.info("codes: this browser has no BarcodeDetector; drawings not read back");
          return;
        }
        const read = async (el: HTMLElement, format: string, scale: number): Promise<string> => {
          const found = await new D({ formats: [format] }).detect(await canvasOf(el, scale));
          return found[0]?.rawValue ?? "(nothing read)";
        };
        const got = [await read(qr, "qr_code", 6), await read(big, "qr_code", 5)];
        if (got[0] !== qrText || got[1] !== longText) throw new Error(`qr read back: ${JSON.stringify(got)}`);
        if (formats.includes("code_128")) {
          const t = await read(b128, "code_128", 3);
          if (t !== "AB1234567CD") throw new Error(`code 128 read back: ${t}`);
        }
        if (formats.includes("ean_13")) {
          const t = await read(ean, "ean_13", 3);
          if (t !== "4006381333931") throw new Error(`ean-13 read back: ${t}`);
        }
        console.info(`codes: read back ${["qr_code", "code_128", "ean_13"].filter((f) => formats.includes(f)).join(", ")}`);
      } finally {
        for (const e of made) e.remove();
      }
    },
  ],
];
