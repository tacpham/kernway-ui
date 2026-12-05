/**
 * <ui-autocomplete path="/city">: free text with suggestions while typing (components.md 1.1).
 * The value is the text itself, typed or picked; a suggestion only saves typing. That is the
 * difference from ui-select, whose value must be one of its options.
 *
 * Suggestions come from the schema:
 *   - `x-ui-options.suggestions`: a fixed list, matched in the browser (suggest.ts: case and
 *     accents ignored, matches at the start first), or
 *   - `x-ui-options: { resource, filter, labelField }`: asked from the server with `q` after a pause
 *     (250 ms, `debounce`), the request before cancelled; `{ "$field": … }` in `filter` reads other
 *     fields, like ui-select (components.md 3.1).
 *
 * WAI-ARIA combobox with a list: focus stays in the input, arrows move through the suggestions
 * (aria-activedescendant), Enter takes the one marked, Escape closes the list, then clears the text.
 * Nothing is marked until an arrow is pressed, so Enter never replaces what was typed by surprise.
 */
import { signal, type UiCleanup, type UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import { consume } from "../../dom/context.ts";
import { el, uid, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { placeBelow } from "../../dom/popup.ts";
import { resolveFilter, type UiOptionsSpec } from "../select/ui-select.ts";
import { matchSuggestions, splitMatch } from "./suggest.ts";

interface UiAutocompleteSpec extends UiOptionsSpec {
  suggestions?: string[];
  debounce?: number;
  /** How many suggestions to show (8). */
  limit?: number;
  /** Characters typed before the server is asked (1). */
  minChars?: number;
}

export class UiAutocomplete extends UiFieldElement {
  protected input!: HTMLInputElement;
  #popup!: HTMLElement;
  #list!: HTMLElement;
  #status!: HTMLElement;
  #listId = uid("ui-autocomplete-list");
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #stopData: UiCleanup = () => {};
  #items = signal<string[]>([]);
  #loading = false;
  #active = -1;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #load: AbortController | null = null;

  protected get control(): HTMLElement {
    return this.input;
  }

  get #spec(): UiAutocompleteSpec {
    return (this.field?.schema?.["x-ui-options"] as UiAutocompleteSpec | undefined) ?? {};
  }

  protected build(): void {
    this.input = el("input", { class: "ui-control ui-autocomplete__input", id: `${this.id_}-input`, type: "text", autocomplete: "off" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.setAttribute("role", "combobox");
    this.input.setAttribute("aria-autocomplete", "list");
    this.input.setAttribute("aria-expanded", "false");
    this.input.setAttribute("aria-controls", this.#listId);
    this.#list = el("ul", { class: "ui-suggest__list ui-autocomplete__list", id: this.#listId });
    this.#list.setAttribute("role", "listbox");
    this.#list.setAttribute("aria-labelledby", this.labelEl.id);
    this.#popup = el("div", { class: "ui-surface ui-suggest ui-autocomplete__popup" }, this.#list);
    this.#popup.setAttribute("popover", "manual");
    this.#status = el("p", { class: "ui-visually-hidden" });
    this.#status.setAttribute("aria-live", "polite");

    this.input.addEventListener("input", () => {
      this.commit(this.input.value === "" ? undefined : this.input.value);
      this.#active = -1;
      this.#ask();
    });
    this.input.addEventListener("keydown", (e) => this.#key(e));
    this.input.addEventListener("blur", () => this.#close());
    // Keep focus in the input while a suggestion is pressed.
    this.#list.addEventListener("pointerdown", (e) => e.preventDefault());
    this.#list.addEventListener("click", (e) => {
      const li = (e.target as Element).closest<HTMLElement>("[role=option]");
      if (li) this.#choose(Number(li.dataset["index"]));
    });
    this.frame(this.input);
    this.append(this.#popup, this.#status);
  }

  override connectedCallback(): void {
    this.#stopData = consume<UiDataClient>(this, "data", (d) => (this.#data = d));
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stopData();
    clearTimeout(this.#timer);
    this.#load?.abort();
  }

  protected show(value: unknown): void {
    const text = value === undefined || value === null ? "" : String(value);
    if (this.input.value !== text) this.input.value = text;
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
    if (locked) this.#close();
  }

  get #open(): boolean {
    return this.#popup.matches(":popover-open");
  }

  /** Suggestions for the text now in the box: at once from a fixed list, after a pause from the server. */
  #ask(): void {
    clearTimeout(this.#timer);
    if (this.input.readOnly) return;
    const spec = this.#spec;
    const q = this.input.value;
    if (spec.suggestions) {
      this.#items.value = matchSuggestions(spec.suggestions, q, spec.limit ?? 8);
      this.#draw();
      return;
    }
    const data = this.#data?.peek();
    if (!spec.resource || !data) return;
    if (q.trim().length < (spec.minChars ?? 1)) {
      this.#load?.abort();
      this.#items.value = [];
      this.#loading = false;
      this.#draw();
      return;
    }
    this.#timer = setTimeout(() => void this.#fetch(data, spec, q.trim()), spec.debounce ?? 250);
  }

  async #fetch(data: UiDataClient, spec: UiAutocompleteSpec, q: string): Promise<void> {
    this.#load?.abort(new Error("replaced by a newer search"));
    const load = (this.#load = new AbortController());
    this.#loading = true;
    this.#draw();
    try {
      const filter = resolveFilter(spec.filter, this.form?.value.peek());
      const opts = await data.options(spec.resource as string, { q, filter, limit: spec.limit ?? 8, signal: load.signal, ...(spec.labelField ? { labelField: spec.labelField } : {}), ...(spec.sort ? { sort: spec.sort } : {}) });
      if (load.signal.aborted) return;
      this.#items.value = matchSuggestions(opts.map((o) => o.label), "", spec.limit ?? 8);
    } catch {
      if (load.signal.aborted) return;
      this.#items.value = [];
    }
    this.#loading = false;
    this.#draw();
  }

  #draw(): void {
    const items = this.#items.peek();
    const q = this.input.value;
    this.#list.replaceChildren();
    this.#list.setAttribute("aria-busy", String(this.#loading));
    items.forEach((text, i) => {
      // One span: the list item is a flex row, whose gap would split the word at the match.
      const label = el("span");
      for (const part of splitMatch(text, q)) label.append(part.match ? el("mark", { class: "ui-suggest__match ui-autocomplete__match" }, part.text) : part.text);
      const li = el("li", { class: "ui-list-item ui-autocomplete__option", id: `${this.#listId}-${i}` }, label);
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === this.#active));
      li.dataset["index"] = String(i);
      this.#list.append(li);
    });
    if (this.#loading && items.length === 0) this.#list.append(el("li", { class: "ui-autocomplete__message" }, t(this.locale, "ui.select.loading")));
    const show = items.length > 0 || this.#loading;
    if (show && document.activeElement === this.input) this.#show();
    else this.#close();
    if (!this.#loading) {
      const text = items.length > 0 && this.#open ? t(this.locale, "ui.autocomplete.count", { count: items.length }) : "";
      if (this.#status.textContent !== text) this.#status.textContent = text;
    }
    this.#activate(this.#active);
  }

  #show(): void {
    if (!this.#open) this.#popup.showPopover();
    this.input.setAttribute("aria-expanded", "true");
    placeBelow(this.#popup, this.input);
  }

  #close(): void {
    if (this.#open) this.#popup.hidePopover();
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
    this.#active = -1;
    this.#status.textContent = "";
  }

  #activate(i: number): void {
    const items = this.#list.querySelectorAll<HTMLElement>("[role=option]");
    this.#active = i < 0 || i >= items.length ? -1 : i;
    items.forEach((li, j) => {
      const on = j === this.#active;
      li.toggleAttribute("data-ui-active", on);
      li.setAttribute("aria-selected", String(on));
    });
    const li = items[this.#active];
    if (li) {
      this.input.setAttribute("aria-activedescendant", li.id);
      li.scrollIntoView({ block: "nearest" });
    } else this.input.removeAttribute("aria-activedescendant");
  }

  #choose(i: number): void {
    const text = this.#items.peek()[i];
    if (text === undefined) return;
    this.input.value = text;
    this.commit(text);
    this.#close();
  }

  #key(e: KeyboardEvent): void {
    const count = this.#items.peek().length;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        e.preventDefault();
        if (!this.#open) {
          this.#ask();
          if (e.altKey) return;
        }
        if (count === 0) return;
        const step = e.key === "ArrowDown" ? 1 : -1;
        // Past either end goes back to the text itself (nothing marked).
        const next = this.#active + step;
        this.#activate(next < -1 ? count - 1 : next >= count ? -1 : next);
        break;
      }
      case "Enter":
        if (this.#open && this.#active >= 0) {
          e.preventDefault();
          this.#choose(this.#active);
        }
        break;
      case "Escape":
        if (this.#open) {
          e.preventDefault();
          this.#close();
        } else if (this.input.value !== "" && !this.input.readOnly) {
          e.preventDefault();
          this.input.value = "";
          this.commit(undefined);
        }
        break;
      case "Tab":
        this.#close();
        break;
    }
  }
}

if (!customElements.get("ui-autocomplete")) customElements.define("ui-autocomplete", UiAutocomplete);
