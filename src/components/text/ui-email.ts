/**
 * <ui-email path="/email">, <ui-url path="/site">: one line of text for an address (components.md
 * 1.1). The phone keyboard shows "@" or "/", the browser offers saved addresses, spell check and
 * auto-capitalisation stay off, and spaces around the value are dropped (a pasted " a@b.co ").
 * The format check is the schema's `format` (email, uri), run by the validator like any rule.
 */
import { UiText } from "./ui-text.ts";

export class UiEmail extends UiText {
  protected override inputType(): string {
    return "email";
  }
  protected override build(): void {
    super.build();
    this.input.autocomplete = "email";
    this.input.spellcheck = false;
    this.input.autocapitalize = "none";
  }
  protected override commit(value: unknown): void {
    super.commit(typeof value === "string" ? value.trim() || undefined : value);
  }
}

export class UiUrl extends UiEmail {
  protected override inputType(): string {
    return "url";
  }
  protected override build(): void {
    super.build();
    this.input.setAttribute("autocomplete", "url");
  }
}

if (!customElements.get("ui-email")) customElements.define("ui-email", UiEmail);
if (!customElements.get("ui-url")) customElements.define("ui-url", UiUrl);
