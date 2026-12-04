/**
 * <ui-signature path="/signature"> (components.md 8.5): a handwritten signature, kept as an SVG
 * image (`data:image/svg+xml,…`) in a string field.
 * - Drawn with a finger, pen or mouse on a light pad (dark ink on light in every theme, like paper);
 *   strokes are smoothed. "Clear" starts again.
 * - "Type instead" gives a text box: the typed name becomes the signature, drawn in a handwriting
 *   font, so the field works from the keyboard alone.
 * - A saved signature shows as it was; drawing again replaces it.
 * - `svg` gives the drawing as text, `png(scale)` as a PNG blob (to upload or print).
 * - `required`, read-only and disabled come from the schema like any field.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { H, signatureSvg, strokePath, W, type Point } from "./signature-model.ts";

const NS = "http://www.w3.org/2000/svg";
export class UiSignature extends UiFieldElement {
  #pad!: SVGSVGElement;
  #ink!: SVGPathElement;
  #saved!: SVGImageElement;
  #clear!: HTMLButtonElement;
  #mode!: HTMLButtonElement;
  #typed!: HTMLInputElement;
  #box!: HTMLElement;
  #strokes: Point[][] = [];
  #drawing: Point[] | null = null;
  #last: unknown = undefined;
  #locked = false;

  protected get control(): HTMLElement {
    return this.#box;
  }

  /** The signature as SVG text (empty when there is none). */
  get svg(): string {
    const v = this.field?.value.peek();
    return typeof v === "string" && v.startsWith("data:image/svg+xml,") ? decodeURIComponent(v.slice(19)) : "";
  }

  /** The signature as a PNG, `scale` pixels per unit, on white; null when there is none. */
  async png(scale = 2): Promise<Blob | null> {
    const v = this.field?.value.peek();
    if (typeof v !== "string" || !v) return null;
    const img = new Image();
    img.src = v;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = W * scale;
    c.height = H * scale;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return new Promise((ok) => c.toBlob(ok, "image/png"));
  }

  protected build(): void {
    const locale = this.locale;
    this.#pad = document.createElementNS(NS, "svg");
    this.#pad.setAttribute("viewBox", `0 0 ${W} ${H}`);
    this.#pad.setAttribute("class", "ui-signature__pad");
    this.#pad.setAttribute("role", "img");
    const line = document.createElementNS(NS, "line");
    line.setAttribute("class", "ui-signature__line");
    for (const [k, v] of Object.entries({ x1: 24, x2: W - 24, y1: H - 32, y2: H - 32 })) line.setAttribute(k, String(v));
    this.#saved = document.createElementNS(NS, "image");
    this.#saved.setAttribute("width", String(W));
    this.#saved.setAttribute("height", String(H));
    this.#ink = document.createElementNS(NS, "path");
    this.#ink.setAttribute("class", "ui-signature__ink");
    this.#pad.append(line, this.#saved, this.#ink);
    this.#pad.addEventListener("pointerdown", (e) => {
      if (this.#locked || e.button > 0) return;
      e.preventDefault();
      // Keeps the stroke when the pointer leaves the pad; a pointer that is gone cannot be held.
      try {
        this.#pad.setPointerCapture(e.pointerId);
      } catch {
        /* the stroke still draws */
      }
      if (this.#saved.getAttribute("href")) {
        // Drawing again replaces a saved signature.
        this.#saved.removeAttribute("href");
        this.#strokes = [];
      }
      this.#drawing = [this.#at(e)];
      this.#strokes.push(this.#drawing);
      this.#paint();
    });
    this.#pad.addEventListener("pointermove", (e) => {
      if (!this.#drawing) return;
      const all = e.getCoalescedEvents?.();
      for (const p of all?.length ? all : [e]) this.#drawing.push(this.#at(p));
      this.#paint();
    });
    const end = (): void => {
      if (!this.#drawing) return;
      this.#drawing = null;
      this.#save(signatureSvg(this.#strokes));
    };
    this.#pad.addEventListener("pointerup", end);
    this.#pad.addEventListener("pointercancel", end);

    this.#typed = el("input", { type: "text", class: "ui-control ui-signature__typed", id: `${this.id_}-typed`, hidden: true, autocomplete: "name" });
    this.#typed.setAttribute("aria-labelledby", this.labelEl.id);
    this.#typed.addEventListener("input", () => {
      const name = this.#typed.value.trim();
      this.#strokes = [];
      this.#saved.removeAttribute("href");
      this.#save(name ? signatureSvg([], name) : "");
      this.#show(name);
    });
    this.#clear = el("button", { type: "button", class: "ui-button", "data-ui-quiet": "" }, t(locale, "ui.signature.clear"));
    this.#clear.addEventListener("click", () => {
      this.#strokes = [];
      this.#typed.value = "";
      this.#saved.removeAttribute("href");
      this.#save("");
      this.#paint();
    });
    this.#mode = el("button", { type: "button", class: "ui-button", "data-ui-quiet": "" }, t(locale, "ui.signature.type"));
    this.#mode.setAttribute("aria-pressed", "false");
    this.#mode.addEventListener("click", () => {
      const typing = this.#typed.hidden;
      this.#typed.hidden = !typing;
      this.#mode.setAttribute("aria-pressed", String(typing));
      if (typing) this.#typed.focus();
    });
    const tools = el("div", { class: "ui-signature__tools" }, this.#mode, this.#clear);
    this.#box = el("div", { class: "ui-signature__box" }, this.#pad as unknown as HTMLElement, this.#typed, tools);
    this.#box.setAttribute("role", "group");
    this.#box.setAttribute("aria-labelledby", this.labelEl.id);
    this.labelEl.addEventListener("click", () => (this.#typed.hidden ? this.#mode.focus() : this.#typed.focus()));
    this.frame(this.#box);
  }

  /** A pointer's place in the pad's units. */
  #at(e: PointerEvent): Point {
    const r = this.#pad.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  }

  #paint(): void {
    this.#ink.setAttribute("d", this.#strokes.map(strokePath).join(""));
  }

  #show(typed: string): void {
    // A typed name shows on the pad as it will be kept.
    this.#saved.setAttribute("href", typed ? `data:image/svg+xml,${encodeURIComponent(signatureSvg([], typed))}` : "");
    if (!typed) this.#saved.removeAttribute("href");
    this.#paint();
  }

  #save(svg: string): void {
    const v = svg ? `data:image/svg+xml,${encodeURIComponent(svg)}` : undefined;
    this.#last = v;
    this.commit(v);
    this.#state(!!v);
  }

  #state(has: boolean): void {
    this.#pad.setAttribute("aria-label", t(this.locale, has ? "ui.signature.signed" : "ui.signature.empty"));
    this.#clear.disabled = this.#locked || !has;
  }

  protected show(value: unknown): void {
    if (value !== this.#last) {
      // A value from outside: shown as it is, strokes forgotten.
      this.#last = value;
      this.#strokes = [];
      this.#typed.value = "";
      if (typeof value === "string" && value) this.#saved.setAttribute("href", value);
      else this.#saved.removeAttribute("href");
      this.#paint();
    }
    this.#state(typeof value === "string" && !!value);
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.#pad.toggleAttribute("data-ui-locked", locked);
    this.#typed.readOnly = locked;
    this.#mode.disabled = locked;
    this.#clear.disabled = locked || !this.field?.value.peek();
  }
}

if (!customElements.get("ui-signature")) customElements.define("ui-signature", UiSignature);
