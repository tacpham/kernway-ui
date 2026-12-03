/**
 * <ui-search path="/q">: a search box (components.md 1.2). The value follows what is typed after a
 * pause (300 ms, `x-ui-options.debounce`), so whatever depends on it (`$field` filters, a table's
 * query) asks the server once per pause, not per key. Enter or the clear button apply at once.
 * Each new search sends `ui-search` { q, signal }: `signal` aborts when the next one starts, so a
 * listener's fetch for an old query is cancelled.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";

export class UiSearch extends UiFieldElement {
  protected input!: HTMLInputElement;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #controller: AbortController | null = null;
  #last: string | undefined;

  protected get control(): HTMLElement {
    return this.input;
  }

  protected build(): void {
    this.input = el("input", { class: "ui-control ui-search__input", id: `${this.id_}-input`, type: "search", autocomplete: "off", enterKeyHint: "search" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.addEventListener("input", () => {
      clearTimeout(this.#timer);
      // The native clear button (or select-all + delete) empties the box: no reason to wait.
      if (this.input.value === "") return this.#apply();
      const wait = (this.field?.schema?.["x-ui-options"] as { debounce?: number } | undefined)?.debounce ?? 300;
      this.#timer = setTimeout(() => this.#apply(), wait);
    });
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        clearTimeout(this.#timer);
        this.#apply();
      }
    });
    this.frame(this.input);
  }

  #apply(): void {
    const q = this.input.value.trim();
    if (q === this.#last) return;
    this.#last = q;
    this.#controller?.abort(new Error("replaced by a newer search"));
    const controller = (this.#controller = new AbortController());
    this.commit(q || undefined);
    this.dispatchEvent(new CustomEvent("ui-search", { bubbles: true, detail: { q, signal: controller.signal } }));
  }

  override disconnectedCallback(): void {
    clearTimeout(this.#timer);
    this.#controller?.abort();
    super.disconnectedCallback();
  }

  protected show(value: unknown): void {
    const text = typeof value === "string" ? value : "";
    if (text === this.input.value.trim()) return;
    if (this.#timer === undefined || document.activeElement !== this.input) {
      this.input.value = text;
      this.#last = text;
    }
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
  }
}

if (!customElements.get("ui-search")) customElements.define("ui-search", UiSearch);
