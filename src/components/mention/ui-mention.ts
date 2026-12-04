/**
 * <ui-mention path="/comment"> (components.md 9.7): several lines of text where typing `@` (or
 * another trigger) suggests people or records to mention.
 *   { "type": "string", "widget": "mention", "x-ui-options": { "mentions": [
 *       { "trigger": "@", "resource": "users", "labelField": "name" },
 *       { "trigger": "#", "items": [{ "id": "42", "label": "ORD-0042" }] } ] } }
 * - The value keeps each mention as `@[Label](id)`; the box shows `@Label` (mention-model.ts).
 *   `mentionsOf(value)` lists them, to notify people or link records.
 * - Suggestions come from `items` (matched in the browser, accents ignored) or a `resource` (asked
 *   with `q` after a short pause, the earlier request cancelled).
 * - The text box keeps the focus: arrows move through the suggestions (aria-activedescendant),
 *   Enter or Tab takes the one marked, Escape closes the list. A mention edited away is plain text.
 */
import type { UiReadonlySignal, UiCleanup } from "../../core/signal.ts";
import type { UiDataClient, UiOption } from "../../data/client.ts";
import { consume } from "../../dom/context.ts";
import { el, uid, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { placeBelow } from "../../dom/popup.ts";
import { matchSuggestions, splitMatch } from "../autocomplete/suggest.ts";
import { decodeMentions, encodeMentions, mentionQuery, type UiMention } from "./mention-model.ts";

interface UiMentionSource {
  trigger: string;
  items?: UiOption[];
  resource?: string;
  labelField?: string;
}

export class UiMentionField extends UiFieldElement {
  #area!: HTMLTextAreaElement;
  #popup!: HTMLElement;
  #list!: HTMLElement;
  #status!: HTMLElement;
  #listId = uid("ui-mention-list");
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #stopData: UiCleanup = () => {};
  #known: UiMention[] = [];
  #items: UiOption[] = [];
  #query: { trigger: string; at: number; q: string } | null = null;
  #active = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #load: AbortController | null = null;
  #last: unknown = undefined;

  protected get control(): HTMLElement {
    return this.#area;
  }

  get #sources(): UiMentionSource[] {
    const spec = this.field?.schema?.["x-ui-options"] as { mentions?: UiMentionSource[] } | undefined;
    return spec?.mentions?.length ? spec.mentions : [{ trigger: "@" }];
  }

  protected build(): void {
    this.#area = el("textarea", { class: "ui-control ui-mention__input", id: `${this.id_}-input`, rows: 3 });
    (this.labelEl as HTMLLabelElement).htmlFor = this.#area.id;
    this.#area.setAttribute("aria-autocomplete", "list");
    this.#area.setAttribute("aria-controls", this.#listId);
    this.#list = el("ul", { class: "ui-suggest__list", id: this.#listId });
    this.#list.setAttribute("role", "listbox");
    this.#list.setAttribute("aria-label", t(this.locale, "ui.mention.list"));
    this.#popup = el("div", { class: "ui-surface ui-suggest" }, this.#list);
    this.#popup.setAttribute("popover", "manual");
    this.#status = el("p", { class: "ui-visually-hidden" });
    this.#status.setAttribute("aria-live", "polite");
    this.#area.addEventListener("input", () => {
      this.#save();
      this.#ask();
    });
    this.#area.addEventListener("keydown", (e) => this.#key(e));
    this.#area.addEventListener("blur", () => this.#close());
    this.#area.addEventListener("click", () => this.#ask());
    this.#list.addEventListener("pointerdown", (e) => e.preventDefault());
    this.#list.addEventListener("click", (e) => {
      const li = (e.target as Element).closest<HTMLElement>("[role=option]");
      if (li) this.#choose(Number(li.dataset["index"]));
    });
    this.frame(this.#area);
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

  #save(): void {
    const text = this.#area.value;
    const v = text === "" ? undefined : encodeMentions(text, this.#known);
    this.#last = v;
    this.commit(v);
  }

  protected show(value: unknown): void {
    if (value === this.#last && value !== undefined) return;
    this.#last = value;
    const { text, mentions } = decodeMentions(typeof value === "string" ? value : "");
    this.#known = mentions;
    if (this.#area.value !== text) this.#area.value = text;
  }

  protected lock(locked: boolean): void {
    this.#area.readOnly = locked;
    if (locked) this.#close();
  }

  get #open(): boolean {
    return this.#popup.matches(":popover-open");
  }

  /** Suggestions for the mention being typed, if one is. */
  #ask(): void {
    clearTimeout(this.#timer);
    const sources = this.#sources;
    const query = this.#area.readOnly ? null : mentionQuery(this.#area.value, this.#area.selectionStart, sources.map((s) => s.trigger));
    this.#query = query;
    if (!query) return this.#close();
    const source = sources.find((s) => s.trigger === query.trigger)!;
    if (source.items) {
      const labels = matchSuggestions(source.items.map((o) => o.label), query.q, 8);
      this.#items = labels.map((l) => source.items!.find((o) => o.label === l)!);
      return this.#draw();
    }
    const data = this.#data?.peek();
    if (!source.resource || !data) return this.#close();
    this.#timer = setTimeout(() => void this.#fetch(data, source, query.q), 200);
  }

  async #fetch(data: UiDataClient, source: UiMentionSource, q: string): Promise<void> {
    this.#load?.abort(new Error("replaced by a newer search"));
    const load = (this.#load = new AbortController());
    try {
      const got = await data.options(source.resource!, { q, limit: 8, signal: load.signal, ...(source.labelField ? { labelField: source.labelField } : {}) });
      if (load.signal.aborted) return;
      this.#items = got;
    } catch {
      if (load.signal.aborted) return;
      this.#items = [];
    }
    this.#draw();
  }

  #draw(): void {
    const q = this.#query?.q ?? "";
    this.#active = 0;
    this.#list.replaceChildren(
      ...this.#items.map((o, i) => {
        const label = el("span");
        for (const part of splitMatch(o.label, q)) label.append(part.match ? el("mark", { class: "ui-suggest__match" }, part.text) : part.text);
        const li = el("li", { class: "ui-list-item ui-mention__option", id: `${this.#listId}-${i}` }, label);
        li.setAttribute("role", "option");
        li.dataset["index"] = String(i);
        return li;
      }),
    );
    if (!this.#items.length || document.activeElement !== this.#area) return this.#close();
    if (!this.#open) this.#popup.showPopover();
    placeBelow(this.#popup, this.#area);
    this.#status.textContent = t(this.locale, "ui.autocomplete.count", { count: this.#items.length });
    this.#activate(0);
  }

  #close(): void {
    if (this.#open) this.#popup.hidePopover();
    this.#area.removeAttribute("aria-activedescendant");
    this.#status.textContent = "";
  }

  #activate(i: number): void {
    const items = this.#list.querySelectorAll<HTMLElement>("[role=option]");
    this.#active = (i + items.length) % Math.max(1, items.length);
    items.forEach((li, j) => {
      li.toggleAttribute("data-ui-active", j === this.#active);
      li.setAttribute("aria-selected", String(j === this.#active));
    });
    const li = items[this.#active];
    if (li) {
      this.#area.setAttribute("aria-activedescendant", li.id);
      li.scrollIntoView({ block: "nearest" });
    }
  }

  /** Puts the suggestion in place of what was typed after the trigger. */
  #choose(i: number): void {
    const o = this.#items[i];
    const q = this.#query;
    if (!o || !q) return;
    const text = this.#area.value;
    const insert = `${q.trigger}${o.label} `;
    const end = q.at + 1 + q.q.length;
    this.#area.value = text.slice(0, q.at) + insert + text.slice(end);
    const caret = q.at + insert.length;
    this.#area.setSelectionRange(caret, caret);
    this.#known.push({ trigger: q.trigger, id: String(o.id), label: o.label });
    this.#save();
    this.#close();
    this.#status.textContent = t(this.locale, "ui.mention.added", { label: o.label });
  }

  #key(e: KeyboardEvent): void {
    if (!this.#open) return;
    const n = this.#items.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      this.#activate(this.#active + (e.key === "ArrowDown" ? 1 : -1 + n));
    } else if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
      e.preventDefault();
      this.#choose(this.#active);
    } else if (e.key === "Escape") {
      e.preventDefault();
      this.#close();
    }
  }
}

if (!customElements.get("ui-mention")) customElements.define("ui-mention", UiMentionField);
