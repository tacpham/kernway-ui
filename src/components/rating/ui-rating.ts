/**
 * <ui-rating path="/score">: stars (components.md 9.5). The stars are one WAI-ARIA slider, so it is
 * one tab stop read as "3.5 of 5 stars": the arrows step it (by half a star with
 * `x-ui-options.half`), Home / End go to none / all, a digit sets it. A pointer shows what a click
 * would give (the left half of a star is a half); clicking the value it has clears it unless the field
 * is required. Out of `maximum` stars (default 5).
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";

export class UiRating extends UiFieldElement {
  #stars!: HTMLElement;
  #locked = false;

  protected get control(): HTMLElement {
    return this.#stars;
  }

  get #max(): number {
    return this.field?.schema?.maximum ?? 5;
  }

  get #step(): number {
    return (this.field?.schema?.["x-ui-options"] as { half?: boolean } | undefined)?.half ? 0.5 : 1;
  }

  protected build(): void {
    this.#stars = el("div", { class: "ui-rating__stars", tabIndex: 0 });
    this.#stars.setAttribute("role", "slider");
    this.#stars.setAttribute("aria-labelledby", this.labelEl.id);
    this.#stars.setAttribute("aria-valuemin", "0");
    this.labelEl.addEventListener("click", () => this.#stars.focus());
    this.#stars.addEventListener("keydown", (e) => {
      if (this.#locked) return;
      const now = this.#value();
      const step = this.#step;
      const keys: Record<string, number> = { ArrowRight: now + step, ArrowUp: now + step, ArrowLeft: now - step, ArrowDown: now - step, Home: 0, End: this.#max, PageUp: now + 1, PageDown: now - 1 };
      // In right-to-left text the stars run the other way.
      if (getComputedStyle(this).direction === "rtl") [keys["ArrowRight"], keys["ArrowLeft"]] = [keys["ArrowLeft"]!, keys["ArrowRight"]!];
      let to = keys[e.key];
      if (to === undefined && /^\d$/.test(e.key)) to = Number(e.key);
      if (to === undefined) return;
      e.preventDefault();
      this.#set(Math.min(this.#max, Math.max(0, to)));
    });
    this.#stars.addEventListener("pointermove", (e) => {
      if (!this.#locked && e.pointerType === "mouse") this.#paint(this.#at(e));
    });
    this.#stars.addEventListener("pointerleave", () => this.#paint(this.#value()));
    this.#stars.addEventListener("click", (e) => {
      if (this.#locked) return;
      const v = this.#at(e);
      this.#set(v === this.#value() && !this.field?.required.peek() ? 0 : v);
    });
    this.frame(this.#stars);
  }

  /** The rating a pointer at this point would give. */
  #at(e: MouseEvent): number {
    const star = (e.target as Element).closest<HTMLElement>(".ui-rating__star");
    if (!star) return this.#value();
    const n = Number(star.dataset["uiN"]);
    const r = star.getBoundingClientRect();
    const fromStart = getComputedStyle(this).direction === "rtl" ? r.right - e.clientX : e.clientX - r.left;
    return this.#step === 0.5 && fromStart < r.width / 2 ? n - 0.5 : n;
  }

  #value(): number {
    const v = this.field?.value.peek();
    return typeof v === "number" ? v : 0;
  }

  #set(v: number): void {
    this.commit(v === 0 ? undefined : v);
  }

  /** Each star filled 0, 50 or 100 %. */
  #paint(v: number): void {
    const max = this.#max;
    if (this.#stars.childElementCount !== max) {
      this.#stars.replaceChildren(...Array.from({ length: max }, (_, i) => el("span", { class: "ui-rating__star", "data-ui-n": String(i + 1) }, "★")));
    }
    [...this.#stars.children].forEach((s, i) => (s as HTMLElement).style.setProperty("--ui-rating-fill", `${Math.max(0, Math.min(1, v - i)) * 100}%`));
  }

  protected show(value: unknown): void {
    const v = typeof value === "number" ? value : 0;
    const max = this.#max;
    this.#paint(v);
    this.#stars.setAttribute("aria-valuemax", String(max));
    this.#stars.setAttribute("aria-valuenow", String(v));
    const n = new Intl.NumberFormat(this.locale).format(v);
    this.#stars.setAttribute("aria-valuetext", t(this.locale, "ui.rating.text", { n, max }));
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.#stars.setAttribute("aria-readonly", String(locked));
  }
}

if (!customElements.get("ui-rating")) customElements.define("ui-rating", UiRating);
