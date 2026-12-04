/**
 * <ui-phone path="/mobile">: a phone number (components.md 9.2) as a country and the number typed the
 * way people there write it; stored as E.164 ("+84901234567"), which a schema `pattern`
 * (`^\+[1-9]\d{6,14}$`) checks on both sides. The country starts as `x-ui-options.country`, else the
 * page locale's region; typing or pasting an international number ("+44…", "0044…") picks its
 * country. The number is grouped to read when focus leaves it; `x-ui-options.countries` limits the
 * list.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { codeOf, COUNTRIES, flagOf, groupNational, nationalDigits, parsePhone, toE164 } from "./phone-model.ts";

export class UiPhone extends UiFieldElement {
  protected input!: HTMLInputElement;
  #country!: HTMLSelectElement;
  #group!: HTMLElement;
  #listed = "";
  /** The country chosen (by the person or by a number), null until then. */
  #picked: string | null = null;

  protected get control(): HTMLElement {
    return this.input;
  }

  get #opts(): { country?: string; countries?: string[] } {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as { country?: string; countries?: string[] };
  }

  /** The country an empty field starts with. */
  #home(): string {
    const want = this.#opts.country;
    if (want && codeOf(want)) return want;
    try {
      const region = new Intl.Locale(this.locale).maximize().region;
      if (region && codeOf(region)) return region;
    } catch {
      // An odd locale: fall through.
    }
    return "US";
  }

  protected build(): void {
    this.#country = el("select", { class: "ui-control ui-phone__country" });
    this.#country.addEventListener("change", () => {
      this.#picked = this.#country.value;
      this.#commit();
    });
    this.input = el("input", { class: "ui-control ui-phone__number", id: `${this.id_}-input`, type: "tel", autocomplete: "tel-national", inputMode: "tel" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.input.addEventListener("input", () => {
      // An international number picks its country; the rest stays as typed.
      const intl = parsePhone(this.input.value, this.#country.value);
      if (intl && this.#has(intl.iso)) {
        this.#country.value = this.#picked = intl.iso;
        this.input.value = intl.national;
      }
      this.#commit();
    });
    this.input.addEventListener("blur", () => {
      const n = nationalDigits(this.#country.value, this.input.value);
      if (n) this.input.value = groupNational(this.#country.value, n);
    });
    this.#group = el("div", { class: "ui-phone__parts" }, this.#country, this.input);
    this.#group.setAttribute("role", "group");
    this.#group.setAttribute("aria-labelledby", this.labelEl.id);
    this.frame(this.#group);
  }

  #has(iso: string): boolean {
    return [...this.#country.options].some((o) => o.value === iso);
  }

  #commit(): void {
    this.commit(toE164(this.#country.value, this.input.value) || undefined);
  }

  /** The country list, in the page's language, by name. */
  #list(): void {
    const locale = this.locale;
    const only = this.#opts.countries;
    const key = `${locale}|${only?.join() ?? ""}`;
    if (key === this.#listed) return;
    this.#listed = key;
    const names = new Intl.DisplayNames([locale], { type: "region" });
    const rows = COUNTRIES.filter((c) => !only || only.includes(c.iso))
      .map((c) => ({ ...c, name: names.of(c.iso) ?? c.iso }))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
    this.#country.replaceChildren(...rows.map((c) => el("option", { value: c.iso }, `${flagOf(c.iso)} ${c.name} +${c.code}`)));
    this.#country.setAttribute("aria-label", t(locale, "ui.phone.country"));
  }

  protected show(value: unknown): void {
    this.#list();
    const current = this.#picked ?? this.#home();
    const parsed = typeof value === "string" ? parsePhone(value, current) : null;
    const iso = parsed && this.#has(parsed.iso) ? parsed.iso : current;
    if (this.#has(iso)) this.#country.value = iso;
    // While typing, the number stays as typed.
    if (document.activeElement === this.input) return;
    const text = parsed ? groupNational(parsed.iso, parsed.national) : "";
    if (this.input.value !== text) this.input.value = text;
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
    this.#country.disabled = locked;
  }
}

if (!customElements.get("ui-phone")) customElements.define("ui-phone", UiPhone);
