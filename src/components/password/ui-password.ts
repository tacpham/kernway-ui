/**
 * <ui-password path="/password">: a password with a show/hide toggle (components.md 1.1).
 * The toggle is a button with aria-pressed and a fixed name ("Show password"), so a screen reader
 * says whether the text is shown. While shown, spell check and auto-capitalisation stay off, so the
 * password is not sent to a spelling service or changed by the keyboard.
 *
 * `"x-ui-options": { "strength": true }` marks a new password: the browser offers to generate one
 * (autocomplete new-password) and a meter rates it while typing (password-strength.ts), counting
 * the form's other text values (name, email) against it. The rating is advice, not a rule.
 */
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { passwordStrength, UI_STRENGTH_LEVELS } from "./password-strength.ts";

interface UiPasswordOptions {
  strength?: boolean;
}

export class UiPassword extends UiFieldElement {
  protected input!: HTMLInputElement;
  protected box!: HTMLElement;
  protected toggle!: HTMLButtonElement;
  protected meter!: HTMLElement;
  protected rating!: HTMLElement;

  protected get control(): HTMLElement {
    return this.input;
  }

  protected build(): void {
    this.input = el("input", { class: "ui-password__input", id: `${this.id_}-input`, type: "password", autocomplete: "current-password", spellcheck: false, autocapitalize: "none" });
    (this.labelEl as HTMLLabelElement).htmlFor = this.input.id;
    this.toggle = el("button", { type: "button", class: "ui-button ui-password__toggle", "data-ui-quiet": "", "data-ui-size": "small" });
    this.toggle.setAttribute("aria-pressed", "false");
    this.toggle.setAttribute("aria-controls", this.input.id);
    this.toggle.addEventListener("click", () => this.#reveal(this.input.type === "password"));
    this.box = el("div", { class: "ui-control ui-password__box" }, this.input, this.toggle);
    this.box.addEventListener("click", (e) => {
      if (e.target === this.box) this.input.focus();
    });
    this.meter = el("div", { class: "ui-password__meter", hidden: true }, ...Array.from({ length: 4 }, () => el("span")));
    this.meter.setAttribute("aria-hidden", "true");
    this.rating = el("p", { class: "ui-password__rating", hidden: true });
    this.rating.setAttribute("aria-live", "polite");
    this.input.addEventListener("input", () => {
      this.commit(this.input.value === "" ? undefined : this.input.value);
      this.#rate();
    });
    this.append(this.labelEl, this.box, this.meter, this.rating, this.hintEl, this.errorEl);
    this.#texts();
  }

  #options(): UiPasswordOptions {
    return (this.field?.schema?.["x-ui-options"] as UiPasswordOptions | undefined) ?? {};
  }

  #texts(): void {
    const label = t(this.locale, "ui.password.show");
    this.toggle.setAttribute("aria-label", label);
    this.toggle.textContent = t(this.locale, "ui.password.showShort");
  }

  #reveal(on: boolean): void {
    this.input.type = on ? "text" : "password";
    this.toggle.setAttribute("aria-pressed", String(on));
  }

  /** The form's other string values: a password made of them is weak. */
  #personal(): string[] {
    const root = this.form?.value.peek();
    const found: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === "string") found.push(v);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(root);
    return found.filter((s) => s !== this.input.value);
  }

  #rate(): void {
    const on = this.#options().strength === true;
    const empty = this.input.value === "";
    this.meter.hidden = !on || empty;
    this.rating.hidden = !on || empty;
    if (!on || empty) {
      this.rating.textContent = "";
      return;
    }
    const score = passwordStrength(this.input.value, this.#personal());
    this.meter.dataset["uiScore"] = String(score);
    const level = t(this.locale, `ui.password.${UI_STRENGTH_LEVELS[score]}`);
    const text = t(this.locale, "ui.password.strength", { level });
    if (this.rating.textContent !== text) this.rating.textContent = text;
  }

  protected show(value: unknown): void {
    const strength = this.#options().strength === true;
    this.input.autocomplete = strength ? "new-password" : "current-password";
    const text = typeof value === "string" ? value : "";
    if (this.input.value !== text) {
      this.input.value = text;
      // A value set from outside (reset, load) is hidden again.
      if (text === "") this.#reveal(false);
    }
    this.#texts();
    this.#rate();
  }

  protected lock(locked: boolean): void {
    this.input.readOnly = locked;
  }
}

if (!customElements.get("ui-password")) customElements.define("ui-password", UiPassword);
