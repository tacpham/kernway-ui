/**
 * <ui-tour label="Getting started" storage-key="orders-tour" autostart> (components.md 16): a
 * guide through a screen, one step at a time. Each step points at a part of the page:
 *   tour.steps = [{ target: "#new-order", title: "New orders", text: "Start an order here." }, …];
 * - The part is lit (the rest of the page dimmed) and scrolled into view; the step's card sits next
 *   to it (in the middle of the window for a step with no `target`). A target not on the page is
 *   skipped.
 * - The card is a non-modal dialog named by the step's title and described by its text, with
 *   "Step 2 of 5", Back, Next (Done on the last) and Skip; focus moves to it and goes back where it
 *   was when the tour ends; Escape ends it. The page stays usable.
 * - `start(index)`, `end()`, `next()`, `back()`; events `ui-tour-step` { index, step } and
 *   `ui-tour-end` { completed, index }.
 * - `storage-key`: the tour is remembered as seen (localStorage) once finished or skipped;
 *   `autostart` then starts it on connect only for people who have not seen it.
 */
import { el, uid } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { placeBeside } from "../../dom/popup.ts";

export interface UiTourStep {
  /** A CSS selector or an element; none: the card in the middle of the window. */
  target?: string | Element;
  title: string;
  text: string;
}

export class UiTour extends HTMLElement {
  static readonly observedAttributes = ["label", "lang"];
  #steps: UiTourStep[] = [];
  #index = -1;
  #back: Element | null = null;
  #card!: HTMLElement;
  #spot!: HTMLElement;
  #title!: HTMLElement;
  #text!: HTMLElement;
  #count!: HTMLElement;
  #prev!: HTMLButtonElement;
  #next!: HTMLButtonElement;
  #skip!: HTMLButtonElement;
  #built = false;
  readonly #id = uid("ui-tour");
  readonly #place = (): void => this.#position();
  readonly #onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && this.#index >= 0) {
      e.preventDefault();
      this.end();
    }
  };

  get steps(): UiTourStep[] {
    return this.#steps;
  }
  set steps(list: UiTourStep[]) {
    this.#steps = [...list];
  }

  /** The step shown, -1 when the tour is not running. */
  get index(): number {
    return this.#index;
  }

  /** Whether the tour was finished or skipped before (with `storage-key`). */
  get seen(): boolean {
    const key = this.getAttribute("storage-key");
    try {
      return !!key && localStorage.getItem(`ui-tour:${key}`) === "seen";
    } catch {
      return false;
    }
  }

  connectedCallback(): void {
    if (!this.#built) this.#build();
    if (this.hasAttribute("autostart") && !this.seen) queueMicrotask(() => this.isConnected && this.#index < 0 && this.start());
  }

  disconnectedCallback(): void {
    if (this.#index >= 0) this.#stop();
  }

  #build(): void {
    this.#built = true;
    this.classList.add("ui-tour");
    this.#spot = el("div", { class: "ui-tour__spot" });
    this.#spot.setAttribute("popover", "manual");
    this.#spot.setAttribute("aria-hidden", "true");
    this.#title = el("h2", { class: "ui-tour__title", id: `${this.#id}-title`, tabIndex: -1 });
    this.#text = el("p", { class: "ui-tour__text", id: `${this.#id}-text` });
    this.#count = el("p", { class: "ui-tour__count" });
    this.#prev = el("button", { type: "button", class: "ui-button" });
    this.#next = el("button", { type: "button", class: "ui-button", "data-ui-primary": "" });
    this.#skip = el("button", { type: "button", class: "ui-button ui-tour__skip", "data-ui-quiet": "" });
    this.#prev.addEventListener("click", () => this.back());
    this.#next.addEventListener("click", () => this.next());
    this.#skip.addEventListener("click", () => this.end());
    this.#card = el("div", { class: "ui-tour__card ui-surface" }, this.#count, this.#title, this.#text, el("div", { class: "ui-tour__actions" }, this.#skip, this.#prev, this.#next));
    this.#card.setAttribute("popover", "manual");
    this.#card.setAttribute("role", "dialog");
    this.#card.setAttribute("aria-labelledby", this.#title.id);
    this.#card.setAttribute("aria-describedby", this.#text.id);
    this.append(this.#spot, this.#card);
  }

  #target(step: UiTourStep | undefined): Element | null {
    if (!step?.target) return null;
    const found = typeof step.target === "string" ? document.querySelector(step.target) : step.target;
    return found?.isConnected ? found : null;
  }

  /** Whether step `i` can be shown: no target, or its target is on the page. */
  #usable(i: number): boolean {
    const step = this.#steps[i];
    return !!step && (!step.target || this.#target(step) !== null);
  }

  start(index = 0): void {
    if (!this.#built) this.#build();
    if (!this.#steps.length) return;
    if (this.#index < 0) {
      this.#back = document.activeElement;
      addEventListener("scroll", this.#place, true);
      addEventListener("resize", this.#place);
      document.addEventListener("keydown", this.#onKey);
      this.#card.showPopover();
      this.setAttribute("data-ui-open", "");
    }
    this.#go(index, 1);
  }

  next(): void {
    if (this.#index < 0) return;
    if (!this.#go(this.#index + 1, 1)) this.#finish(true);
  }

  back(): void {
    if (this.#index > 0) this.#go(this.#index - 1, -1);
  }

  /** Ends the tour (skipped when not on its last step). */
  end(): void {
    if (this.#index >= 0) this.#finish(false);
  }

  /** Shows the first usable step from `i` in direction `dir`; false when there is none. */
  #go(i: number, dir: 1 | -1): boolean {
    let at = i;
    while (at >= 0 && at < this.#steps.length && !this.#usable(at)) at += dir;
    if (at < 0 || at >= this.#steps.length) {
      if (this.#index < 0) this.#finish(false);
      return false;
    }
    this.#index = at;
    this.#show();
    return true;
  }

  #show(): void {
    const locale = localeOf(this);
    const step = this.#steps[this.#index]!;
    const last = !this.#steps.some((_, j) => j > this.#index && this.#usable(j));
    this.#title.textContent = step.title;
    this.#text.textContent = step.text;
    const name = this.getAttribute("label");
    const count = t(locale, "ui.tour.count", { n: this.#index + 1, count: this.#steps.length });
    this.#count.textContent = name ? `${name} · ${count}` : count;
    this.#prev.textContent = t(locale, "ui.tour.back");
    this.#prev.hidden = this.#index === 0 || !this.#steps.some((_, j) => j < this.#index && this.#usable(j));
    this.#next.textContent = t(locale, last ? "ui.tour.done" : "ui.tour.next");
    this.#skip.textContent = t(locale, "ui.tour.skip");
    this.#skip.hidden = last;
    const target = this.#target(step);
    if (target) {
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ block: "center", inline: "nearest", behavior: still ? "instant" : "smooth" });
      if (!this.#spot.matches(":popover-open")) this.#spot.showPopover();
      // The card above the spot in the top layer.
      this.#card.hidePopover();
      this.#card.showPopover();
    } else if (this.#spot.matches(":popover-open")) this.#spot.hidePopover();
    this.#card.toggleAttribute("data-ui-center", !target);
    this.#position();
    this.#title.focus();
    this.dispatchEvent(new CustomEvent("ui-tour-step", { detail: { index: this.#index, step }, bubbles: true }));
  }

  #position(): void {
    if (this.#index < 0) return;
    const target = this.#target(this.#steps[this.#index]);
    const s = this.#card.style;
    if (!target) {
      s.removeProperty("left");
      s.removeProperty("top");
      return;
    }
    const r = target.getBoundingClientRect();
    const sp = this.#spot.style;
    sp.left = `${r.left}px`;
    sp.top = `${r.top}px`;
    sp.width = `${r.width}px`;
    sp.height = `${r.height}px`;
    placeBeside(this.#card, this.#spot, 12);
  }

  #finish(completed: boolean): void {
    const index = this.#index;
    this.#stop();
    const key = this.getAttribute("storage-key");
    try {
      if (key) localStorage.setItem(`ui-tour:${key}`, "seen");
    } catch {
      // Private browsing: the tour will be offered again.
    }
    if (this.#back instanceof HTMLElement && this.#back.isConnected) this.#back.focus();
    this.#back = null;
    this.dispatchEvent(new CustomEvent("ui-tour-end", { detail: { completed, index }, bubbles: true }));
  }

  #stop(): void {
    this.#index = -1;
    removeEventListener("scroll", this.#place, true);
    removeEventListener("resize", this.#place);
    document.removeEventListener("keydown", this.#onKey);
    if (this.#card.matches(":popover-open")) this.#card.hidePopover();
    if (this.#spot.matches(":popover-open")) this.#spot.hidePopover();
    this.removeAttribute("data-ui-open");
  }
}

if (!customElements.get("ui-tour")) customElements.define("ui-tour", UiTour);
