/**
 * <ui-diff only-changed previous-label="Yours" current-label="Latest">: two versions of a record side by
 * side (components.md 14.5), field by field: set `previous`, `current` and, for field names, `schema`.
 * Changed, added and removed fields are marked (and said: a hidden word in each row); long texts show
 * the words that changed (`<del>`, `<ins>`, each with a hidden "removed:"/"added:"). With
 * `only-changed`, unchanged fields are left out. Used for history, audit and the 409 "your version /
 * latest version" choice.
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { parsePointer } from "../../schema/pointer.ts";
import type { UiSchema } from "../../schema/types.ts";
import { diffRecords, diffText, type UiFieldChange } from "./diff.ts";

export class UiDiff extends HTMLElement {
  static readonly observedAttributes = ["only-changed", "previous-label", "current-label", "label", "lang"];
  #before: unknown = {};
  #after: unknown = {};
  #schema: UiSchema | null = null;

  /** The earlier version (`before`/`after` are DOM methods already). */
  get previous(): unknown {
    return this.#before;
  }
  set previous(v: unknown) {
    this.#before = v;
    this.#render();
  }
  /** The later version. */
  get current(): unknown {
    return this.#after;
  }
  set current(v: unknown) {
    this.#after = v;
    this.#render();
  }
  /** Field names come from its titles. */
  get schema(): UiSchema | null {
    return this.#schema;
  }
  set schema(s: UiSchema | null) {
    this.#schema = s;
    this.#render();
  }

  /** The changes shown (unchanged ones too, unless `only-changed`). */
  get changes(): UiFieldChange[] {
    return diffRecords(this.#before, this.#after);
  }

  connectedCallback(): void {
    this.#render();
  }

  attributeChangedCallback(): void {
    this.#render();
  }

  /** "Lines › 2 › Quantity" from the schema's titles. */
  #name(path: string): string {
    const parts: string[] = [];
    let s: UiSchema | undefined = this.#schema ?? undefined;
    for (const token of parsePointer(path)) {
      if (/^\d+$/.test(token) && (s?.type === "array" || s?.items || !s)) {
        parts.push(String(Number(token) + 1));
        s = s?.items as UiSchema | undefined;
        continue;
      }
      const next = s?.properties?.[token] as UiSchema | undefined;
      parts.push(next?.title ?? token);
      s = next;
    }
    return parts.join(" › ") || "—";
  }

  #value(v: unknown): string {
    const locale = localeOf(this);
    if (v === undefined || v === null || v === "") return "—";
    if (typeof v === "boolean") return t(locale, v ? "ui.diff.yes" : "ui.diff.no");
    if (typeof v === "number") return new Intl.NumberFormat(locale).format(v);
    if (typeof v === "string") return v;
    return Array.isArray(v) && v.every((x) => typeof x !== "object") ? v.join(", ") : JSON.stringify(v);
  }

  /** A cell's content: long texts by words, the side's own parts marked. */
  #cell(c: UiFieldChange, side: "before" | "after"): (Node | string)[] {
    const locale = localeOf(this);
    const v = c[side];
    if (c.kind === "changed" && typeof c.before === "string" && typeof c.after === "string" && (c.before.length > 24 || c.after.length > 24 || /\s/.test(c.before + c.after))) {
      const keep = side === "before" ? "-" : "+";
      return diffText(c.before, c.after)
        .filter((p) => p.op === "=" || p.op === keep)
        .map((p) => (p.op === "=" ? p.text : el(p.op === "-" ? "del" : "ins", {}, el("span", { class: "ui-visually-hidden" }, `${t(locale, p.op === "-" ? "ui.diff.removedText" : "ui.diff.addedText")} `), p.text)));
    }
    return [this.#value(v)];
  }

  #render(): void {
    if (!this.isConnected) return;
    const locale = localeOf(this);
    const only = this.hasAttribute("only-changed");
    const all = this.changes;
    const shown = only ? all.filter((c) => c.kind !== "same") : all;
    const changed = all.filter((c) => c.kind !== "same").length;
    const earlier = this.getAttribute("previous-label") ?? t(locale, "ui.diff.before");
    const later = this.getAttribute("current-label") ?? t(locale, "ui.diff.after");
    const head = el("tr", {}, ...[t(locale, "ui.diff.field"), earlier, later].map((h) => {
      const th = el("th", {}, h);
      th.scope = "col";
      return th;
    }));
    const rows = shown.map((c) => {
      const name = el("th", {}, this.#name(c.path));
      name.scope = "row";
      if (c.kind !== "same") name.append(el("span", { class: "ui-diff__kind" }, t(locale, `ui.diff.${c.kind}`)));
      const tr = el("tr", { "data-ui-change": c.kind }, name, el("td", { class: "ui-diff__before", "data-ui-label": earlier }, ...this.#cell(c, "before")), el("td", { class: "ui-diff__after", "data-ui-label": later }, ...this.#cell(c, "after")));
      return tr;
    });
    const caption = el("caption", {}, this.getAttribute("label") ?? t(locale, "ui.diff.label"), " ", el("span", { class: "ui-diff__count" }, t(locale, "ui.diff.count", { n: changed })));
    const table = el("table", { class: "ui-diff__table" }, caption, el("thead", {}, head), el("tbody", {}, ...rows));
    if (!shown.length) table.tBodies[0]!.append(el("tr", {}, el("td", { colSpan: 3, class: "ui-diff__none" }, t(locale, "ui.diff.none"))));
    this.replaceChildren(el("div", { class: "ui-diff__scroll" }, table));
  }
}

if (!customElements.get("ui-diff")) customElements.define("ui-diff", UiDiff);
