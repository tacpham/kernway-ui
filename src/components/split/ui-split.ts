/**
 * <ui-split label="Folders" at="30" min="15" max="70" vertical>: two panes, its first two children,
 * with a bar between them to resize (components.md 10.1). The bar is a WAI-ARIA window splitter
 * (`role="separator"`, focusable, aria-valuenow = the first pane's share in %): drag it (mouse,
 * pen or touch), or the arrows (Shift: by 10), Home / End to `min` / `max`, Enter to fold the first
 * pane away and back. `vertical` puts the panes one above the other (the element needs a height).
 * In a container narrower than 36rem side-by-side panes stack and the bar goes.
 * `ui-change` tells the new share when a move ends; `storage` keeps it in localStorage under that key.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export class UiSplit extends HTMLElement {
  static readonly observedAttributes = ["at", "min", "max", "vertical", "label"];
  #bar: HTMLElement | null = null;
  #at = 50;
  /** The share before Enter folded the first pane away. */
  #unfolded: number | null = null;

  /** The first pane's share, in % of the element. */
  get at(): number {
    return this.#at;
  }
  set at(v: number) {
    this.#set(v, false);
  }

  get #min(): number {
    return clamp(Number(this.getAttribute("min") ?? 10) || 0, 0, 100);
  }
  get #max(): number {
    return clamp(Number(this.getAttribute("max") ?? 90) || 100, this.#min, 100);
  }
  get #vertical(): boolean {
    return this.hasAttribute("vertical");
  }

  connectedCallback(): void {
    if (this.#bar) return;
    this.classList.add("ui-split");
    const [first, second] = [...this.children];
    const pane = (child: Element | undefined, which: string): HTMLElement => {
      const p = el("div", { class: `ui-split__pane ui-split__pane--${which}`, id: `${this.#id()}-${which}` });
      if (child) p.append(child);
      return p;
    };
    const start = pane(first, "start");
    const end = pane(second, "end");
    this.#bar = el("div", { class: "ui-split__bar", tabIndex: 0 });
    this.#bar.setAttribute("role", "separator");
    this.#bar.setAttribute("aria-controls", start.id);
    this.#bar.setAttribute("aria-valuemin", "0");
    this.#bar.setAttribute("aria-valuemax", "100");
    this.replaceChildren(el("div", { class: "ui-split__body" }, start, this.#bar, end));
    this.#events(this.#bar);
    const key = this.getAttribute("storage");
    const kept = key ? Number(localStorage.getItem(key)) : NaN;
    this.#at = clamp(Number.isFinite(kept) && kept > 0 ? kept : Number(this.getAttribute("at") ?? 50), this.#min, this.#max);
    this.attributeChangedCallback();
  }

  #id(): string {
    if (!this.id) this.id = `ui-split-${Math.random().toString(36).slice(2, 8)}`;
    return this.id;
  }

  attributeChangedCallback(name?: string): void {
    if (!this.#bar) return;
    if (name === "at") this.#at = clamp(Number(this.getAttribute("at")) || 50, this.#min, this.#max);
    const label = this.getAttribute("label");
    this.#bar.setAttribute("aria-label", label ? `${t(localeOf(this), "ui.split.resize")}: ${label}` : t(localeOf(this), "ui.split.resize"));
    this.#bar.setAttribute("aria-orientation", this.#vertical ? "horizontal" : "vertical");
    this.#set(this.#at, false);
  }

  #set(v: number, tell: boolean): void {
    // Folded (0) is allowed from the keyboard; otherwise the share stays within min…max.
    const to = v === 0 ? 0 : clamp(v, this.#min, this.#max);
    const changed = to !== this.#at;
    this.#at = Math.round(to * 10) / 10;
    this.style.setProperty("--ui-split-at", `${this.#at}%`);
    this.#bar?.setAttribute("aria-valuenow", String(Math.round(this.#at)));
    this.toggleAttribute("data-ui-folded", this.#at === 0);
    if (tell && changed) this.#tell();
  }

  #tell(): void {
    const key = this.getAttribute("storage");
    if (key) localStorage.setItem(key, String(this.#at));
    this.dispatchEvent(new CustomEvent("ui-change", { detail: { at: this.#at }, bubbles: true }));
  }

  #events(bar: HTMLElement): void {
    bar.addEventListener("keydown", (e) => {
      const rtl = !this.#vertical && getComputedStyle(this).direction === "rtl";
      const step = e.shiftKey ? 10 : 1;
      const less = this.#vertical ? "ArrowUp" : rtl ? "ArrowRight" : "ArrowLeft";
      const more = this.#vertical ? "ArrowDown" : rtl ? "ArrowLeft" : "ArrowRight";
      let to: number | undefined;
      if (e.key === less) to = Math.max(this.#min, this.#at - step);
      else if (e.key === more) to = this.#at + step;
      else if (e.key === "Home") to = this.#min;
      else if (e.key === "End") to = this.#max;
      else if (e.key === "Enter") {
        if (this.#at === 0) to = this.#unfolded ?? 50;
        else {
          this.#unfolded = this.#at;
          to = 0;
        }
      }
      if (to === undefined) return;
      e.preventDefault();
      this.#set(to, true);
    });
    let moving = false;
    bar.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      moving = true;
      bar.focus();
    });
    bar.addEventListener("pointermove", (e) => {
      if (!moving) return;
      const r = this.getBoundingClientRect();
      const rtl = !this.#vertical && getComputedStyle(this).direction === "rtl";
      const share = this.#vertical ? (e.clientY - r.top) / r.height : rtl ? (r.right - e.clientX) / r.width : (e.clientX - r.left) / r.width;
      this.#set(share * 100, false);
    });
    const end = (): void => {
      if (!moving) return;
      moving = false;
      this.#tell();
    };
    bar.addEventListener("pointerup", end);
    bar.addEventListener("pointercancel", end);
    bar.addEventListener("dblclick", () => this.#set(Number(this.getAttribute("at") ?? 50), true));
  }
}

if (!customElements.get("ui-split")) customElements.define("ui-split", UiSplit);
