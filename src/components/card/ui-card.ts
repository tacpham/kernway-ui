/**
 * <ui-card heading="Customer">…</ui-card>: a group of content on a page (components.md 1.5).
 * Children with `data-ui-slot="actions"` go to the end of the header, `data-ui-slot="footer"`
 * below the body; the rest is the body. The heading is an h3 (`level` changes it).
 *
 * <ui-stat label="Revenue" value="48200" format="money" currency="EUR" previous="41000"
 *          period="vs last month"></ui-stat>: one key figure with its change.
 * - `format` number (default), money (with `currency`), percent (0.25 = 25 %); in the page's locale.
 * - With `previous`, the change shows as ▲/▼ and a percentage, read out as "up 17.6% vs last month".
 *   Up is good (success colour) unless `lower-is-better` is set (costs, wait times).
 */
import { el } from "../../dom/field-element.ts";
import { localeOf, t } from "../../dom/i18n.ts";
import { changeOf, formatFigure, type UiStatFormat } from "./stat-format.ts";

export class UiCard extends HTMLElement {
  static readonly observedAttributes = ["heading", "level"];
  #header: HTMLElement | null = null;

  connectedCallback(): void {
    if (this.#header) return this.attributeChangedCallback();
    this.classList.add("ui-card");
    const kids = [...this.children] as HTMLElement[];
    const actions = el("div", { class: "ui-card__actions" }, ...kids.filter((k) => k.dataset["uiSlot"] === "actions"));
    const footer = el("div", { class: "ui-card__footer" }, ...kids.filter((k) => k.dataset["uiSlot"] === "footer"));
    const body = el("div", { class: "ui-card__body" }, ...this.childNodes);
    this.#header = el("div", { class: "ui-card__header" }, el("h3"), actions);
    actions.hidden = actions.childElementCount === 0;
    footer.hidden = footer.childElementCount === 0;
    this.append(this.#header, body, footer);
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    if (!this.#header) return;
    const text = this.getAttribute("heading");
    const level = Math.min(6, Math.max(1, Number(this.getAttribute("level")) || 3));
    const h = el(`h${level}` as "h3", { class: "ui-card__heading" }, text ?? "");
    this.#header.firstElementChild?.replaceWith(h);
    this.#header.hidden = !text && (this.#header.lastElementChild as HTMLElement).hidden;
  }
}

export class UiStat extends HTMLElement {
  static readonly observedAttributes = ["label", "value", "previous", "format", "currency", "period", "lower-is-better"];
  #parts: { label: HTMLElement; value: HTMLElement; change: HTMLElement } | null = null;

  connectedCallback(): void {
    if (!this.#parts) {
      this.classList.add("ui-stat");
      this.#parts = { label: el("dt", { class: "ui-stat__label" }), value: el("dd", { class: "ui-stat__value" }), change: el("dd", { class: "ui-stat__change" }) };
      this.append(el("dl", { class: "ui-stat__list" }, this.#parts.label, this.#parts.value, this.#parts.change));
    }
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    const p = this.#parts;
    if (!p) return;
    const locale = localeOf(this);
    const f: UiStatFormat = { format: (this.getAttribute("format") as UiStatFormat["format"]) ?? "number" };
    const currency = this.getAttribute("currency");
    if (currency) f.currency = currency;
    const value = Number(this.getAttribute("value"));
    p.label.textContent = this.getAttribute("label") ?? "";
    p.value.textContent = this.getAttribute("value") === null || Number.isNaN(value) ? "—" : formatFigure(value, locale, f);
    const prev = this.getAttribute("previous");
    const change = prev === null ? null : changeOf(value, Number(prev));
    p.change.hidden = change === null;
    if (change === null) return;
    const dir = change > 0 ? "up" : change < 0 ? "down" : "flat";
    const good = dir === "flat" ? null : (dir === "up") !== this.hasAttribute("lower-is-better");
    p.change.dataset["uiTone"] = good === null ? "neutral" : good ? "success" : "danger";
    const amount = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1, signDisplay: "never" }).format(change);
    const period = this.getAttribute("period") ?? "";
    const mark = el("span", { class: "ui-stat__arrow" }, dir === "up" ? "▲" : dir === "down" ? "▼" : "■");
    mark.setAttribute("aria-hidden", "true");
    p.change.replaceChildren(mark, el("span", { class: "ui-visually-hidden" }, t(locale, `ui.stat.${dir}`) + " "), amount, period ? ` ${period}` : "");
  }
}

if (!customElements.get("ui-card")) customElements.define("ui-card", UiCard);
if (!customElements.get("ui-stat")) customElements.define("ui-stat", UiStat);
