/**
 * <ui-badge tone="success">Paid</ui-badge>, <ui-tag>Wholesale</ui-tag>: short labels
 * (components.md 1.5). A badge states a status and is filled with its tone's container colour; a tag
 * names a category and is outlined. Tones: neutral (default), primary, success, warning, danger.
 *
 * The look is the class `.ui-badge` / `.ui-tag` with `data-ui-tone`, so code that draws many of them
 * (a table column with `"widget": "badge"`) uses a plain span: `badge(text, tone)`. The colour is
 * never the only signal: the text says the status.
 */
import { labelText } from "../../dom/i18n.ts";
import { el, UiFieldElement } from "../../dom/field-element.ts";

export const UI_TONES = ["neutral", "primary", "success", "warning", "danger"] as const;
export type UiTone = (typeof UI_TONES)[number];

const toneOf = (v: string | null): UiTone => ((UI_TONES as readonly string[]).includes(v ?? "") ? (v as UiTone) : "neutral");

/** A badge as a span (for tables and lists that draw many). */
export function badge(text: string, tone: string | undefined, kind: "badge" | "tag" = "badge"): HTMLSpanElement {
  return el("span", { class: `ui-${kind}`, "data-ui-tone": toneOf(tone ?? null) }, text);
}

/**
 * The tone of `value` from a schema's `x-ui-options.tones` (`{ "paid": "success" }`); neutral when
 * none is given.
 */
export function toneFor(options: unknown, value: unknown): UiTone {
  const tones = (options as { tones?: Record<string, string> } | undefined)?.tones;
  return toneOf(tones?.[String(value)] ?? null);
}

class UiLabelElement extends HTMLElement {
  static readonly observedAttributes = ["tone"];
  protected readonly kind: "badge" | "tag" = "badge";

  connectedCallback(): void {
    this.classList.add(`ui-${this.kind}`);
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    this.dataset["uiTone"] = toneOf(this.getAttribute("tone"));
  }
}

export class UiBadge extends UiLabelElement {}

export class UiTag extends UiLabelElement {
  protected override readonly kind = "tag";
}

if (!customElements.get("ui-badge")) customElements.define("ui-badge", UiBadge);
if (!customElements.get("ui-tag")) customElements.define("ui-tag", UiTag);

/**
 * <ui-badge-field path="/status">: the form widget for `"widget": "badge"`, so a schema whose table
 * shows a status as a badge can be used by a form too: the value is shown, labelled and toned, and
 * not edited here (a status usually changes through an action).
 */
export class UiBadgeField extends UiFieldElement {
  protected out!: HTMLElement;

  protected get control(): HTMLElement {
    return this.out;
  }

  protected build(): void {
    this.out = el("span", { class: "ui-badge", id: `${this.id_}-value` });
    this.out.setAttribute("aria-labelledby", `${this.labelEl.id} ${this.out.id}`);
    this.out.setAttribute("role", "status");
    this.frame(el("div", { class: "ui-badge-field__value" }, this.out));
  }

  protected show(value: unknown): void {
    const s = this.field?.schema;
    const labels = (s?.["x-ui-options"] as { labels?: Record<string, string> } | undefined)?.labels ?? {};
    const empty = value === undefined || value === null || value === "";
    this.out.hidden = empty;
    this.out.textContent = empty ? "" : labelText(this.locale, labels, value);
    this.out.dataset["uiTone"] = toneFor(s?.["x-ui-options"], value);
  }

  protected lock(): void {}
}

if (!customElements.get("ui-badge-field")) customElements.define("ui-badge-field", UiBadgeField);
