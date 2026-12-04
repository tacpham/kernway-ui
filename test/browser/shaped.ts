// ui-mask, ui-phone, ui-otp: typing, pasting and deleting through the real inputs.
import "../../src/components/mask/ui-mask.ts";
import "../../src/components/phone/ui-phone.ts";
import "../../src/components/otp/ui-otp.ts";
import "../../src/components/form/ui-form.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const text = (i: HTMLInputElement): string => i.value;
const caret = (i: HTMLInputElement): number | null => i.selectionStart;
const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};

/** Types as a browser would: the new text and caret, then beforeinput/input. */
function type(input: HTMLInputElement, text: string, caret = text.length, inputType = "insertText"): void {
  input.focus();
  input.dispatchEvent(new InputEvent("beforeinput", { inputType, bubbles: true, cancelable: true }));
  input.value = text;
  input.setSelectionRange(caret, caret);
  input.dispatchEvent(new InputEvent("input", { inputType, bubbles: true }));
}

export const shapedTests: [string, () => Promise<void>][] = [
  [
    "ui-mask, ui-phone, ui-otp: literals as one types, backspace over a literal, paste; E.164 and the country from +44; a pasted code and ui-complete",
    async () => {
      const form = new UiFormElement();
      form.lang = "en-US";
      form.schema = {
        type: "object",
        properties: {
          date: { title: "Date", type: "string", widget: "mask", "x-ui-options": { mask: "99/99/9999" } },
          plate: { title: "Plate", type: "string", widget: "mask", "x-ui-options": { mask: "AA-999", store: "masked" } },
          phone: { title: "Phone", type: "string", widget: "phone", "x-ui-options": { country: "VN" } },
          code: { title: "Code", type: "string", widget: "otp", maxLength: 6 },
        },
      } as UiSchema;
      form.value = {};
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      try {
        await until(() => form.querySelectorAll("input").length >= 4 && !!form.querySelector<HTMLInputElement>("ui-mask input")?.placeholder, "the fields");
        const [date, plate] = [...form.querySelectorAll<HTMLInputElement>("ui-mask input")] as [HTMLInputElement, HTMLInputElement];
        if (date.placeholder !== "__/__/____" || date.inputMode !== "numeric") throw new Error(`placeholder: ${date.placeholder} ${date.inputMode}`);
        type(date, "1");
        type(date, "12");
        if (text(date) !== "12/" || caret(date) !== 3) throw new Error(`a literal as one types: ${date.value} @${date.selectionStart}`);
        type(date, "12/0");
        type(date, "12/03");
        type(date, "12/0", 4, "deleteContentBackward");
        if ((date.value as string) !== "12/0" || value("date") !== "120") throw new Error(`backspace a digit: ${date.value} ${value("date")}`);
        // Backspace right after the "/": the digit before it goes (the "/" shows again after a full group).
        type(date, "120", 2, "deleteContentBackward");
        if (text(date) !== "10/" || value("date") !== "10" || caret(date) !== 1) throw new Error(`backspace over the literal: ${date.value} ${value("date")} @${date.selectionStart}`);
        type(date, "31.12.2026 and more");
        if (text(date) !== "31/12/2026" || value("date") !== "31122026") throw new Error(`a paste: ${date.value} ${value("date")}`);
        type(plate, "ab1x23");
        if (plate.value !== "AB-123" || value("plate") !== "AB-123") throw new Error(`upper case, masked store: ${plate.value} ${value("plate")}`);
        // Phone: the country from the locale option, the trunk 0 dropped, +44 switches.
        const country = form.querySelector<HTMLSelectElement>("ui-phone select")!;
        const number = form.querySelector<HTMLInputElement>("ui-phone input")!;
        if (country.value !== "VN") throw new Error(`the field's country: ${country.value}`);
        type(number, "090 123 4567");
        if (value("phone") !== "+84901234567") throw new Error(`E.164: ${value("phone")}`);
        type(number, "+44 20 7946 0958");
        if ((country.value as string) !== "GB" || value("phone") !== "+442079460958") throw new Error(`switched: ${country.value} ${value("phone")}`);
        number.blur();
        number.dispatchEvent(new FocusEvent("blur"));
        if (number.value !== "207 946 0958") throw new Error(`grouped on leaving: ${number.value}`);
        country.value = "IE";
        country.dispatchEvent(new Event("change"));
        if (value("phone") !== "+3532079460958") throw new Error(`another country keeps the number: ${value("phone")}`);
        // OTP: one input, the boxes follow; a paste with spaces; ui-complete.
        const otp = form.querySelector<HTMLInputElement>("ui-otp input")!;
        if (otp.autocomplete !== "one-time-code" || form.querySelectorAll(".ui-otp__box").length !== 6) throw new Error("one-time-code, 6 boxes");
        let done = "";
        form.addEventListener("ui-complete", (e) => (done = (e as CustomEvent<{ code: string }>).detail.code));
        type(otp, "12");
        if (form.querySelectorAll(".ui-otp__box")[1]!.textContent !== "2" || done) throw new Error("the boxes follow");
        type(otp, "123 456 789");
        if (otp.value !== "123456" || value("code") !== "123456" || done !== "123456") throw new Error(`a paste: ${otp.value} ${done}`);
      } finally {
        form.remove();
      }
    },
  ],
];
