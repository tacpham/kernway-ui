// ui-camera with a given stream (a canvas showing a QR code), so no permission is asked: scan mode
// reads the code once (ui-scan) and says it, a typed code is sent the same way, photo mode keeps a
// JPEG (ui-capture) and shows it with Retake, Stop leaves a given stream running.
import "../../src/components/camera/ui-camera.ts";
import type { UiCamera } from "../../src/components/camera/ui-camera.ts";
import { encodeQr } from "../../src/components/qrcode/qr-encode.ts";

const until = async (ok: () => boolean, what: string, ms = 4000): Promise<void> => {
  for (const end = performance.now() + ms; !ok(); await new Promise((r) => setTimeout(r, 30))) if (performance.now() > end) throw new Error(`timed out: ${what}`);
};

/** A canvas stream showing the QR code of `text`, redrawn so frames keep coming. */
function qrStream(text: string): { stream: MediaStream; stop(): void } {
  const code = encodeQr(text, "M");
  const unit = 8;
  const c = document.createElement("canvas");
  c.width = c.height = (code.size + 8) * unit;
  const g = c.getContext("2d")!;
  const draw = (): void => {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#000";
    code.modules.forEach((row, y) => row.forEach((dark, x) => dark && g.fillRect((x + 4) * unit, (y + 4) * unit, unit, unit)));
  };
  draw();
  const stream = c.captureStream(15);
  const timer = setInterval(draw, 60);
  return { stream, stop: () => (clearInterval(timer), stream.getTracks().forEach((tr) => tr.stop())) };
}

export const cameraTests: [string, () => Promise<void>][] = [
  [
    "ui-camera: scans a code from a given stream, typed codes, photo with retake, stop keeps a given stream",
    async () => {
      const src = qrStream("ORD-0042");
      const cam = document.createElement("ui-camera") as UiCamera;
      cam.setAttribute("lang", "en-US");
      cam.setAttribute("mode", "scan");
      const scans: { value: string; format: string }[] = [];
      cam.addEventListener("ui-scan", (e) => scans.push((e as CustomEvent).detail));
      document.getElementById("stage")?.append(cam);
      const status = (): string => cam.querySelector(".ui-camera__status")?.textContent ?? "";
      const visible = (): string[] => [...cam.querySelectorAll<HTMLButtonElement>(".ui-camera__tools button")].filter((b) => !b.hidden).map((b) => b.textContent ?? "");
      try {
        if (JSON.stringify(visible()) !== '["Start camera"]' || cam.querySelector("video")?.hidden !== true) throw new Error(`before: ${visible()}`);
        cam.stream = src.stream;
        await until(() => cam.hasAttribute("data-ui-live"), "live");
        if (JSON.stringify(visible()) !== '["Stop camera"]') throw new Error(`live scan buttons: ${visible()}`);
        const detector = "BarcodeDetector" in window;
        if (detector) {
          await until(() => scans.length > 0, "a scan");
          await new Promise((r) => setTimeout(r, 600));
          if (scans.length !== 1 || scans[0]!.value !== "ORD-0042" || scans[0]!.format !== "qr_code" || status() !== "Read: ORD-0042") throw new Error(`scans: ${JSON.stringify(scans)} / ${status()}`);
        } else if (!status().startsWith("This browser cannot read codes")) throw new Error(status());
        // A typed code.
        const input = cam.querySelector<HTMLInputElement>(".ui-camera__manual input")!;
        if (cam.querySelector("label")?.htmlFor !== input.id) throw new Error("manual label");
        input.value = " 4006381333931 ";
        cam.querySelector<HTMLFormElement>(".ui-camera__manual")!.requestSubmit();
        if (scans.at(-1)?.value !== "4006381333931" || scans.at(-1)?.format !== "manual") throw new Error("typed code");
        // Stop: the given stream is the giver's.
        cam.querySelector<HTMLButtonElement>(".ui-camera__tools button:not([hidden])")!.click();
        if (cam.hasAttribute("data-ui-live") || src.stream.getVideoTracks()[0]!.readyState !== "live" || status() !== "Camera off.") throw new Error("stop");
        // Photo mode.
        cam.setAttribute("mode", "photo");
        const shots: Blob[] = [];
        cam.addEventListener("ui-capture", (e) => shots.push((e as CustomEvent<{ blob: Blob }>).detail.blob));
        await cam.start();
        await until(() => (cam.querySelector("video")?.videoWidth ?? 0) > 0, "video size");
        if (JSON.stringify(visible()) !== '["Take photo","Stop camera"]' || !cam.querySelector(".ui-camera__manual")!.hasAttribute("hidden")) throw new Error(`photo buttons: ${visible()}`);
        [...cam.querySelectorAll<HTMLButtonElement>(".ui-camera__tools button")].find((b) => b.textContent === "Take photo")!.click();
        await until(() => shots.length === 1, "photo");
        const img = cam.querySelector<HTMLImageElement>(".ui-camera__shot")!;
        if (shots[0]!.type !== "image/jpeg" || img.hidden || !img.src.startsWith("blob:") || img.alt !== "The photo taken" || JSON.stringify(visible()) !== '["Retake"]') throw new Error(`photo: ${visible()}`);
        if (document.activeElement?.textContent !== "Retake") throw new Error("focus on retake");
        (document.activeElement as HTMLButtonElement).click();
        await until(() => cam.hasAttribute("data-ui-live") && img.hidden === true, "retake");
      } finally {
        cam.remove();
        src.stop();
      }
      if (cam.hasAttribute("data-ui-live")) throw new Error("removed: camera still on");
    },
  ],
];
