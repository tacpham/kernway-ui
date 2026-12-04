/**
 * <ui-gallery label="Photos">: pictures one at a time (components.md 8.3), from `images`
 * (`UiImageItem[]`) or the `<img>` children it starts with. A WAI-ARIA carousel: the slides scroll
 * sideways and snap (a swipe on touch), Previous / Next and the thumbnails below move between them,
 * as do the arrow keys, Home and End inside it; each slide is "2 of 5". Activating a slide opens the
 * full-screen viewer (ui-image-view) there; closing it comes back to the picture last seen.
 * `ratio` sets the slides' shape ("4/3" by default). `ui-change` tells the index shown.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, localize, t } from "../../dom/i18n.ts";
import { openViewer, type UiImageItem } from "./ui-image-view.ts";

export class UiGallery extends HTMLElement {
  static readonly observedAttributes = ["label", "ratio"];
  #items: UiImageItem[] = [];
  #index = 0;
  #track: HTMLUListElement | null = null;
  #thumbs!: HTMLElement;
  #prev!: HTMLButtonElement;
  #next!: HTMLButtonElement;
  #seen: IntersectionObserver | null = null;

  get images(): UiImageItem[] {
    return this.#items;
  }
  set images(items: UiImageItem[]) {
    this.#items = [...items];
    this.#index = Math.min(this.#index, Math.max(0, items.length - 1));
    if (this.#track) this.#draw();
  }

  /** The picture shown. */
  get index(): number {
    return this.#index;
  }
  set index(i: number) {
    this.show(i, "instant");
  }

  connectedCallback(): void {
    if (this.#track) return;
    if (!this.#items.length) {
      this.#items = [...this.querySelectorAll("img")].map((img) => ({ src: img.dataset["src"] ?? img.src, thumb: img.src, alt: img.alt, ...(img.title ? { caption: img.title } : {}) }));
      this.replaceChildren();
    }
    const locale = localeOf(this);
    this.classList.add("ui-gallery");
    this.setAttribute("role", "region");
    this.setAttribute("aria-roledescription", t(locale, "ui.gallery.carousel"));
    this.#track = el("ul", { class: "ui-gallery__track" });
    this.#track.setAttribute("aria-live", "polite");
    const button = (key: string, text: string, step: number): HTMLButtonElement => {
      const b = el("button", { class: "ui-button ui-gallery__nav", type: "button", "data-ui-nav": key }, text);
      localize(b, `ui.gallery.${key}`, "aria-label", this);
      b.addEventListener("click", () => this.show(this.#index + step));
      return b;
    };
    this.#prev = button("prev", "‹", -1);
    this.#next = button("next", "›", 1);
    this.#thumbs = el("div", { class: "ui-gallery__thumbs" });
    this.append(el("div", { class: "ui-gallery__stage" }, this.#prev, this.#track, this.#next), this.#thumbs);
    this.addEventListener("keydown", (e) => {
      if ((e.target as Element).closest("dialog")) return;
      const to = { ArrowLeft: this.#index - 1, ArrowRight: this.#index + 1, Home: 0, End: this.#items.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      this.show(to);
      // Keep focus on what moved: a thumbnail follows the picture.
      if ((e.target as Element).closest(".ui-gallery__thumbs")) this.#thumbs.children[this.#index]?.querySelector("button")?.focus();
    });
    // The slide mostly in view is the one shown (after a swipe or a scroll).
    this.#seen = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) this.#mark(Number((e.target as HTMLElement).dataset["uiIndex"]));
    }, { root: this.#track, threshold: 0.6 });
    this.attributeChangedCallback();
    this.#draw();
  }

  disconnectedCallback(): void {
    this.#seen?.disconnect();
    this.#seen = null;
    this.#track = null;
  }

  attributeChangedCallback(): void {
    if (!this.#track) return;
    this.setAttribute("aria-label", this.getAttribute("label") ?? t(localeOf(this), "ui.gallery.label"));
    const ratio = this.getAttribute("ratio");
    if (ratio) this.style.setProperty("--ui-gallery-ratio", ratio);
    else this.style.removeProperty("--ui-gallery-ratio");
  }

  #draw(): void {
    const locale = localeOf(this);
    const total = this.#items.length;
    this.#seen?.disconnect();
    const slides = this.#items.map((item, i) => {
      const img = el("img", { class: "ui-gallery__img", src: item.thumb ?? item.src, alt: item.alt ?? "", loading: i === this.#index ? "eager" : "lazy", decoding: "async", draggable: false });
      const open = el("button", { class: "ui-gallery__open", type: "button" }, img);
      open.setAttribute("aria-label", `${item.alt ?? ""} — ${t(locale, "ui.gallery.open")}`.replace(/^ — /, ""));
      open.addEventListener("click", () => {
        const viewer = openViewer(this, this.#items, i, (at) => this.show(at, "instant"));
        // Back on the picture last seen (the one opened may now be another slide).
        viewer.addEventListener("close", () => this.#track?.children[this.#index]?.querySelector("button")?.focus());
      });
      const li = el("li", { class: "ui-gallery__slide", "data-ui-index": String(i) }, open);
      if (item.caption) li.append(el("p", { class: "ui-gallery__caption" }, item.caption));
      li.setAttribute("role", "group");
      li.setAttribute("aria-roledescription", t(locale, "ui.gallery.slide"));
      li.setAttribute("aria-label", t(locale, "ui.gallery.count", { n: i + 1, total }));
      this.#seen?.observe(li);
      return li;
    });
    this.#track!.replaceChildren(...slides);
    const thumbs = this.#items.map((item, i) => {
      const b = el("button", { class: "ui-gallery__thumb", type: "button" }, el("img", { src: item.thumb ?? item.src, alt: "", loading: "lazy", decoding: "async" }));
      b.setAttribute("aria-label", t(locale, "ui.gallery.show", { n: i + 1 }) + (item.alt ? `: ${item.alt}` : ""));
      b.addEventListener("click", () => this.show(i));
      return el("span", { class: "ui-gallery__thumb-cell" }, b);
    });
    this.#thumbs.replaceChildren(...thumbs);
    this.#thumbs.hidden = this.#prev.hidden = this.#next.hidden = total < 2;
    this.show(this.#index, "instant");
  }

  /** Shows picture `i` (kept in range), scrolling to it. */
  show(i: number, behavior: ScrollBehavior = "smooth"): void {
    if (!this.#track || !this.#items.length) return;
    const to = Math.min(this.#items.length - 1, Math.max(0, i));
    const slide = this.#track.children[to] as HTMLElement | undefined;
    // Only the track scrolls (scrollIntoView would scroll the page too). scrollBy by the distance on
    // screen works the same in right-to-left pages, whose scroll positions count the other way.
    if (slide) {
      const track = this.#track.getBoundingClientRect();
      const box = slide.getBoundingClientRect();
      const rtl = getComputedStyle(this.#track).direction === "rtl";
      this.#track.scrollBy({ left: rtl ? box.right - track.right : box.left - track.left, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : behavior });
    }
    this.#mark(to);
  }

  #mark(i: number): void {
    const changed = i !== this.#index;
    this.#index = i;
    [...this.#thumbs.querySelectorAll("button")].forEach((b, n) => {
      if (n === i) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
    [...this.#track!.children].forEach((s, n) => s.toggleAttribute("inert", n !== i));
    this.#prev.disabled = i === 0;
    this.#next.disabled = i === this.#items.length - 1;
    if (changed) this.dispatchEvent(new CustomEvent("ui-change", { detail: { index: i }, bubbles: true }));
  }
}

if (!customElements.get("ui-gallery")) customElements.define("ui-gallery", UiGallery);
