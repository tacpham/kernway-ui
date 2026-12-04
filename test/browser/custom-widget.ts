// An app's own widget through kernway-ui/dom: a numeric keypad field, bound to the form like a
// built-in one (value, validation, readonly), named from the schema with "widget".
import { registerWidget, UiFieldElement, el } from "../../src/dom/index.ts";
import { mountScreen } from "../../src/testing/index.ts";

class KeypadField extends UiFieldElement {
  #out!: HTMLOutputElement;
  #pad!: HTMLElement;
  #text = "";
  protected get control(): HTMLElement {
    return this.#pad;
  }
  protected build(): void {
    this.#out = el("output", { class: "app-keypad__out" });
    this.#pad = el("div", { class: "app-keypad" }, this.#out);
    this.#pad.setAttribute("role", "group");
    for (const key of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "⌫"]) {
      const b = el("button", { type: "button" }, key);
      b.addEventListener("click", () => {
        this.#text = key === "⌫" ? this.#text.slice(0, -1) : this.#text + key;
        this.commit(this.#text === "" ? undefined : Number(this.#text));
      });
      this.#pad.append(b);
    }
    this.frame(this.#pad);
  }
  protected show(value: unknown): void {
    this.#text = typeof value === "number" ? String(value) : "";
    this.#out.value = this.#text;
  }
  protected lock(locked: boolean): void {
    for (const b of this.#pad.querySelectorAll("button")) b.disabled = locked;
  }
}
customElements.define("app-keypad", KeypadField);
registerWidget("keypad", "app-keypad");

const equal = (actual: unknown, expected: unknown, what: string): void => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
};

export const customWidgetTests: [string, () => Promise<void>][] = [
  [
    "an app widget (numeric keypad) binds to the form through kernway-ui/dom",
    async () => {
      const screen = await mountScreen({
        type: "object",
        required: ["quantity"],
        properties: { quantity: { type: "integer", minimum: 1, maximum: 99, title: "Quantity", widget: "keypad" } },
      }, { container: document.getElementById("stage") ?? document.body });
      try {
        const pad = screen.field("/quantity").element;
        equal(pad.tagName, "APP-KEYPAD", "the schema's widget picks the app's element");
        const press = (k: string) => [...pad.querySelectorAll("button")].find((b) => b.textContent === k)!.click();
        press("1");
        press("2");
        press("0");
        equal(screen.form.value.peek(), { quantity: 120 }, "keys commit a number");
        equal(await screen.submit(), false, "120 is over the maximum");
        screen.expectError("/quantity", "maximum");
        press("⌫");
        equal(await screen.submit(), true, "12 is fine");
        equal(pad.querySelector("output")?.value, "12", "the value shows");
      } finally {
        screen.unmount();
      }
    },
  ],
];
