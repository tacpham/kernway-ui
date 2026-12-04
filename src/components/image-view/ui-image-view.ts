/**
 * <ui-image-view src="…" alt="…">: a picture to look at closely (components.md 8.3). It is fitted in
 * its box; zoom with the buttons, a double click (at that point), a pinch, Ctrl/⌘ + the wheel, or the
 * keys + − 0 once focused; drag or the arrow keys move a zoomed picture. "Full screen" opens it in a
 * modal viewer (`openViewer`), which ui-gallery uses too: Escape closes it, and with several pictures
 * the arrow keys (unzoomed), PageUp/PageDown and Previous/Next go through them.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, localize, t } from "../../dom/i18n.ts";
import { clampZoom, fitted, NO_ZOOM, panBy, STEP, zoomAt, type UiZoom } from "./zoom.ts";
import { inlineKey } from "../../dom/direction.ts";

export interface UiImageItem {
  src: string;
  alt?: string;
  caption?: string;
  /** A smaller picture for thumbnails and slides; `src` is shown when zoomed. */
  thumb?: string;
}

export class UiImageView extends HTMLElement {
  static readonly observedAttributes = ["src", "alt"];
  #box: HTMLElement | null = null;
  #img!: HTMLImageElement;
  #label!: HTMLElement;
  #full!: HTMLButtonElement;
  #zoom: UiZoom = NO_ZOOM;
  #pointers = new Map<number, { x: number; y: number }>();

  get zoom(): UiZoom {
    return this.#zoom;
  }

  connectedCallback(): void {
    if (this.#box) return this.attributeChangedCallback();
    const locale = localeOf(this);
    this.classList.add("ui-image-view");
    this.#img = el("img", { class: "ui-image-view__img", draggable: false, decoding: "async" });
    this.#img.addEventListener("load", () => this.#apply(NO_ZOOM));
    this.#box = el("div", { class: "ui-image-view__box", tabIndex: 0 }, this.#img);
    this.#box.setAttribute("role", "img");
    const button = (key: string, text: string, run: () => void): HTMLButtonElement => {
      const b = el("button", { class: "ui-button", type: "button", "data-ui-quiet": "", "data-ui-size": "small" }, text);
      localize(b, `ui.imageView.${key}`, "aria-label", this);
      b.title = b.getAttribute("aria-label")!;
      b.addEventListener("click", run);
      return b;
    };
    this.#label = button("reset", "100%", () => this.#apply(NO_ZOOM));
    this.#full = button("full", "⛶", () => openViewer(this, [{ src: this.getAttribute("src") ?? "", alt: this.getAttribute("alt") ?? "" }], 0));
    this.#full.hidden = this.hasAttribute("data-ui-in-viewer");
    const bar = el("div", { class: "ui-image-view__bar" }, button("out", "−", () => this.zoomBy(1 / STEP)), this.#label, button("in", "+", () => this.zoomBy(STEP)), this.#full);
    this.append(this.#box, bar);
    this.#events(this.#box);
    this.attributeChangedCallback();
    new ResizeObserver(() => this.#apply(this.#zoom)).observe(this.#box);
  }

  attributeChangedCallback(): void {
    if (!this.#box) return;
    const src = this.getAttribute("src") ?? "";
    if (this.#img.getAttribute("src") !== src) this.#img.src = src;
    // The box is the image to assistive tech (role img, named by alt); the <img> in it is not read twice.
    this.#img.alt = "";
    this.#box.setAttribute("aria-label", this.getAttribute("alt") ?? "");
    this.#apply(NO_ZOOM);
  }

  /** The box and the picture's fitted size, in pixels. */
  #sizes(): [number, number, number, number] {
    const box = this.#box!;
    const w = box.clientWidth;
    const h = box.clientHeight;
    const f = this.#img.naturalWidth ? fitted(w, h, this.#img.naturalWidth, this.#img.naturalHeight) : { w, h };
    return [w, h, f.w, f.h];
  }

  /** Zoom by `factor` at a point in box pixels from its centre (default: the centre). */
  zoomBy(factor: number, px = 0, py = 0): void {
    this.#apply(zoomAt(this.#zoom, factor, px, py, ...this.#sizes()));
  }

  #apply(z: UiZoom): void {
    if (!this.#box) return;
    const [w, h, fw, fh] = this.#sizes();
    this.#zoom = clampZoom(z, w, h, fw, fh);
    const { scale, x, y } = this.#zoom;
    Object.assign(this.#img.style, { width: `${fw}px`, height: `${fh}px`, transform: `translate(${x}px, ${y}px) scale(${scale})` });
    const pct = new Intl.NumberFormat(localeOf(this), { style: "percent" }).format(scale);
    this.#label.textContent = pct;
    this.#box.dataset["uiZoomed"] = String(scale > 1);
    this.#box.setAttribute("aria-description", t(localeOf(this), "ui.imageView.zoomed", { zoom: pct }));
    this.dispatchEvent(new CustomEvent("ui-zoom", { detail: this.#zoom }));
  }

  #events(box: HTMLElement): void {
    const at = (e: { clientX: number; clientY: number }): [number, number] => {
      const r = box.getBoundingClientRect();
      return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2];
    };
    box.addEventListener("dblclick", (e) => this.zoomBy(this.#zoom.scale > 1 ? 0 : STEP * STEP, ...at(e)));
    box.addEventListener("wheel", (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      this.zoomBy(Math.exp(-e.deltaY / 200), ...at(e));
    }, { passive: false });
    box.addEventListener("keydown", (e) => {
      const pan = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
      if (e.key === "+" || e.key === "=") this.zoomBy(STEP);
      else if (e.key === "-") this.zoomBy(1 / STEP);
      else if (e.key === "0") this.#apply(NO_ZOOM);
      else if (pan && this.#zoom.scale > 1) this.#apply(panBy(this.#zoom, pan[0]!, pan[1]!, ...this.#sizes()));
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    // One pointer pans a zoomed picture; two pinch.
    box.addEventListener("pointerdown", (e) => {
      box.setPointerCapture(e.pointerId);
      this.#pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    box.addEventListener("pointermove", (e) => {
      const last = this.#pointers.get(e.pointerId);
      if (!last) return;
      const now = { x: e.clientX, y: e.clientY };
      if (this.#pointers.size === 2) {
        const other = [...this.#pointers.entries()].find(([id]) => id !== e.pointerId)![1];
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        const after = Math.hypot(now.x - other.x, now.y - other.y);
        if (before > 0) this.zoomBy(after / before, ...at({ clientX: (now.x + other.x) / 2, clientY: (now.y + other.y) / 2 }));
      } else if (this.#zoom.scale > 1) {
        this.#apply(panBy(this.#zoom, now.x - last.x, now.y - last.y, ...this.#sizes()));
      }
      this.#pointers.set(e.pointerId, now);
    });
    const up = (e: PointerEvent): void => void this.#pointers.delete(e.pointerId);
    box.addEventListener("pointerup", up);
    box.addEventListener("pointercancel", up);
  }
}

if (!customElements.get("ui-image-view")) customElements.define("ui-image-view", UiImageView);

/**
 * A modal viewer over the page for `items`, starting at `index`; `onShow` hears each picture shown.
 * Focus goes back to where it was when it closes.
 */
export function openViewer(host: Element, items: readonly UiImageItem[], index: number, onShow?: (index: number) => void): HTMLDialogElement {
  const locale = localeOf(host);
  const back = document.activeElement as HTMLElement | null;
  const dialog = el("dialog", { class: "ui-image-view__dialog" });
  dialog.setAttribute("aria-roledescription", t(locale, "ui.imageView.viewer"));
  const view = new UiImageView();
  view.setAttribute("data-ui-in-viewer", "");
  const count = el("span", { class: "ui-image-view__count" });
  count.setAttribute("aria-live", "polite");
  const caption = el("p", { class: "ui-image-view__caption" });
  let at = index;
  const show = (i: number): void => {
    at = (i + items.length) % items.length;
    const item = items[at]!;
    view.setAttribute("src", item.src);
    view.setAttribute("alt", item.alt ?? "");
    caption.textContent = item.caption ?? "";
    caption.hidden = !item.caption;
    count.textContent = items.length > 1 ? t(locale, "ui.imageView.count", { n: at + 1, total: items.length }) : "";
    dialog.setAttribute("aria-label", item.alt || count.textContent);
    onShow?.(at);
  };
  const button = (key: string, text: string, run: () => void): HTMLButtonElement => {
    const b = el("button", { class: "ui-button ui-image-view__nav", type: "button", "data-ui-quiet": "" }, text);
    b.setAttribute("aria-label", t(locale, `ui.imageView.${key}`));
    b.addEventListener("click", run);
    return b;
  };
  const prev = button("prev", "‹", () => show(at - 1));
  const next = button("next", "›", () => show(at + 1));
  prev.hidden = next.hidden = items.length < 2;
  const close = button("close", "×", () => dialog.close());
  dialog.append(el("div", { class: "ui-image-view__top" }, count, close), el("div", { class: "ui-image-view__stage" }, prev, view, next), caption);
  dialog.addEventListener("keydown", (e) => {
    if (items.length < 2) return;
    const key = inlineKey(e.key, dialog);
    const step = key === "PageUp" || key === "ArrowLeft" ? -1 : key === "PageDown" || key === "ArrowRight" ? 1 : 0;
    // Arrows move a zoomed picture (the view stops them); here they go through the pictures.
    if (!step) return;
    e.preventDefault();
    show(at + step);
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    back?.focus();
  });
  (host.closest("dialog") ?? document.body).append(dialog);
  show(index);
  dialog.showModal();
  view.querySelector<HTMLElement>(".ui-image-view__box")?.focus();
  return dialog;
}
