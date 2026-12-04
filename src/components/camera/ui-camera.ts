/**
 * <ui-camera> (components.md 8.6): the device camera, to take a photo or to scan a code.
 *   <ui-camera mode="photo" facing="environment"></ui-camera>          → ui-capture { blob, type }
 *   <ui-camera mode="scan" formats="qr_code,ean_13,code_128"></ui-camera> → ui-scan { value, format }
 * - Nothing is asked of the browser until "Start camera" is pressed (the permission prompt follows
 *   a person's own action). The camera stops with "Stop", when the element leaves the page or the
 *   tab is hidden.
 * - "Switch camera" flips between the front and back camera (`facing`: user | environment).
 * - Photo: "Take photo" keeps the frame (JPEG, `quality`), shows it with "Retake".
 * - Scan: the browser's own BarcodeDetector reads the picture a few times a second; a code is
 *   announced and sent once (the same one again after 2 s). Where there is no detector, or no
 *   camera, "Type the code" lets the code be entered by hand and is sent the same way.
 * - Refusals and failures are said in words (access refused, no camera, not a secure page).
 * - `stream`: a MediaStream to use instead of asking for the camera (an app's own, or a test's).
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, localize, t } from "../../dom/i18n.ts";

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string; format: string }[]>;
}
type DetectorClass = new (o?: { formats: string[] }) => Detector;

const AGAIN_MS = 2000;
const EVERY_MS = 250;

export class UiCamera extends HTMLElement {
  static readonly observedAttributes = ["mode", "lang"];
  #video!: HTMLVideoElement;
  #shot!: HTMLImageElement;
  #status!: HTMLElement;
  #start!: HTMLButtonElement;
  #stop!: HTMLButtonElement;
  #flip!: HTMLButtonElement;
  #take!: HTMLButtonElement;
  #retake!: HTMLButtonElement;
  #manual!: HTMLFormElement;
  #stream: MediaStream | null = null;
  #given: MediaStream | null = null;
  #timer = 0;
  #last = { value: "", at: 0 };
  #built = false;
  #url = "";
  readonly #onHidden = (): void => {
    if (document.hidden && this.#stream) this.stop();
  };

  /** A stream to show instead of asking for the camera. */
  get stream(): MediaStream | null {
    return this.#stream;
  }
  set stream(s: MediaStream | null) {
    this.#given = s;
    if (this.#built && s) void this.start();
  }

  get #scan(): boolean {
    return this.getAttribute("mode") === "scan";
  }

  connectedCallback(): void {
    if (!this.#built) this.#build();
    document.addEventListener("visibilitychange", this.#onHidden);
    if (this.#given) void this.start();
  }

  disconnectedCallback(): void {
    document.removeEventListener("visibilitychange", this.#onHidden);
    this.stop();
  }

  attributeChangedCallback(): void {
    if (this.#built) this.#sync();
  }

  #build(): void {
    this.#built = true;
    const locale = localeOf(this);
    this.classList.add("ui-camera");
    this.#video = el("video", { class: "ui-camera__video", muted: true, playsInline: true, hidden: true });
    this.#video.setAttribute("aria-hidden", "true");
    this.#shot = el("img", { class: "ui-camera__shot", alt: t(locale, "ui.camera.photo"), hidden: true });
    const button = (key: string, run: () => void, primary = false): HTMLButtonElement => {
      const b = el("button", { type: "button", class: "ui-button", ...(primary ? { "data-ui-primary": "" } : {}) }, t(locale, key));
      b.addEventListener("click", run);
      return b;
    };
    this.#start = button("ui.camera.start", () => void this.start(), true);
    this.#take = button("ui.camera.take", () => void this.#capture(), true);
    this.#retake = button("ui.camera.retake", () => void this.start());
    this.#flip = button("ui.camera.switch", () => {
      this.setAttribute("facing", this.getAttribute("facing") === "user" ? "environment" : "user");
      this.stop();
      void this.start();
    });
    this.#stop = button("ui.camera.stop", () => this.stop());
    const input = el("input", { type: "text", class: "ui-control", id: `${this.id || "ui-camera"}-code`, autocomplete: "off" });
    const label = localize(el("label", { htmlFor: input.id }), "ui.camera.code", null, this);
    this.#manual = el("form", { class: "ui-camera__manual" }, label, input, localize(el("button", { type: "submit", class: "ui-button" }), "ui.camera.use", null, this));
    this.#manual.addEventListener("submit", (e) => {
      e.preventDefault();
      const value = input.value.trim();
      if (!value) return;
      input.value = "";
      this.#found(value, "manual");
    });
    this.#status = el("p", { class: "ui-camera__status" });
    this.#status.setAttribute("role", "status");
    const view = el("div", { class: "ui-camera__view" }, this.#video, this.#shot);
    const tools = el("div", { class: "ui-camera__tools" }, this.#start, this.#take, this.#retake, this.#flip, this.#stop);
    this.append(view, tools, this.#status, this.#manual);
    this.#sync();
  }

  /** Shows the buttons that fit the state. */
  #sync(): void {
    const on = !!this.#stream;
    const shot = !this.#shot.hidden;
    this.#start.hidden = on || shot;
    this.#stop.hidden = !on;
    this.#flip.hidden = !on || !!this.#given;
    this.#take.hidden = !on || this.#scan;
    this.#retake.hidden = !shot;
    this.#video.hidden = !on;
    this.#manual.hidden = !this.#scan;
    this.toggleAttribute("data-ui-live", on);
  }

  #say(key: string, vars: Record<string, string> = {}): void {
    this.#status.textContent = key ? t(localeOf(this), key, vars) : "";
  }

  /** Turns the camera on (asks for it, unless a stream was given). */
  async start(): Promise<void> {
    if (this.#stream) return;
    this.#again();
    let stream = this.#given;
    if (!stream) {
      if (!navigator.mediaDevices?.getUserMedia) return this.#say(window.isSecureContext ? "ui.camera.none" : "ui.camera.insecure");
      this.#say("ui.camera.asking");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: this.getAttribute("facing") ?? (this.#scan ? "environment" : "user") }, audio: false });
      } catch (e) {
        const name = (e as DOMException).name;
        return this.#say(name === "NotAllowedError" ? "ui.camera.refused" : name === "NotFoundError" || name === "OverconstrainedError" ? "ui.camera.none" : "ui.camera.failed");
      }
      if (!this.isConnected) return void stream.getTracks().forEach((tr) => tr.stop());
    }
    this.#stream = stream;
    this.#video.srcObject = stream;
    this.#sync();
    try {
      await this.#video.play();
    } catch {
      /* muted inline video plays; a refusal shows a still picture */
    }
    this.#say(this.#scan ? "ui.camera.scanning" : "ui.camera.ready");
    if (this.#scan) this.#watch();
  }

  /** Turns the camera off. */
  stop(): void {
    clearTimeout(this.#timer);
    if (!this.#stream) return;
    // A stream that was given is the giver's to stop.
    if (this.#stream !== this.#given) this.#stream.getTracks().forEach((tr) => tr.stop());
    this.#stream = null;
    this.#video.srcObject = null;
    this.#say("ui.camera.stopped");
    this.#sync();
  }

  /** Reads codes from the picture a few times a second. */
  #watch(): void {
    const D = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
    if (!D) return this.#say("ui.camera.noDetector");
    const formats = this.getAttribute("formats")?.split(",").map((f) => f.trim()).filter(Boolean);
    let detector: Detector;
    try {
      detector = new D(formats?.length ? { formats } : undefined);
    } catch {
      return this.#say("ui.camera.noDetector");
    }
    const tick = async (): Promise<void> => {
      if (!this.#stream) return;
      if (this.#video.readyState >= 2) {
        try {
          const [code] = await detector.detect(this.#video);
          if (code && this.#stream) this.#found(code.rawValue, code.format);
        } catch {
          /* a frame that cannot be read: the next one */
        }
      }
      if (this.#stream) this.#timer = window.setTimeout(() => void tick(), EVERY_MS);
    };
    void tick();
  }

  #found(value: string, format: string): void {
    const now = performance.now();
    if (value === this.#last.value && now - this.#last.at < AGAIN_MS) return;
    this.#last = { value, at: now };
    this.#say("ui.camera.found", { value });
    this.dispatchEvent(new CustomEvent("ui-scan", { bubbles: true, detail: { value, format } }));
  }

  /** Keeps the frame shown now as a photo. */
  async #capture(): Promise<void> {
    const v = this.#video;
    if (!this.#stream || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    const quality = Number(this.getAttribute("quality") ?? 0.9);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", quality));
    if (!blob) return this.#say("ui.camera.failed");
    this.stop();
    URL.revokeObjectURL(this.#url);
    this.#url = URL.createObjectURL(blob);
    this.#shot.src = this.#url;
    this.#shot.hidden = false;
    this.#sync();
    this.#say("ui.camera.taken");
    this.#retake.focus();
    this.dispatchEvent(new CustomEvent("ui-capture", { bubbles: true, detail: { blob, type: blob.type } }));
  }

  /** Drops the photo shown. */
  #again(): void {
    if (this.#shot.hidden) return;
    this.#shot.hidden = true;
    this.#shot.removeAttribute("src");
    URL.revokeObjectURL(this.#url);
    this.#url = "";
    this.#sync();
  }
}

if (!customElements.get("ui-camera")) customElements.define("ui-camera", UiCamera);
