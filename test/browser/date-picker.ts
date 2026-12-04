// The drawn date picker: a day typed in the person's order or chosen in the months of a popover;
// ui-datetime with a typed time; ui-date-range choosing two days; the app-wide data-ui-picker.
import "../../src/components/date/ui-date.ts";
import "../../src/components/date-range/ui-date-range.ts";
import "../../src/components/form/ui-form.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};
const key = (target: Element, k: string, extra: KeyboardEventInit = {}): void =>
  void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...extra }));
const type = (input: HTMLInputElement, text: string): void => {
  input.focus();
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
const check = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

export const datePickerTests: [string, () => Promise<void>][] = [
  [
    "date picker: typed in the locale's order, chosen in the popover by keyboard, a time typed, a range of two days",
    async () => {
      const form = new UiFormElement();
      form.lang = "en-GB";
      form.setAttribute("data-ui-picker", "calendar");
      form.schema = {
        type: "object",
        properties: {
          day: { title: "Day", type: "string", format: "date", "x-ui-options": { min: "2027-03-03" } },
          at: { title: "At", type: "string", format: "date-time", widget: "datetime", "x-ui-timezone": "UTC" },
          stay: { title: "Stay", type: "object", widget: "date-range", "x-ui-range": {} },
          native: { title: "Native", type: "string", format: "date", "x-ui-options": { picker: "native" } },
        },
      } as UiSchema;
      form.value = { day: "2027-03-10" };
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      try {
        await until(() => form.querySelectorAll(".ui-date__open").length === 3, "three picker buttons");
        const day = form.querySelector<HTMLElement>("ui-date:not(:last-of-type), ui-date")!;
        const box = day.querySelector<HTMLInputElement>(".ui-date__input")!;
        check(box.type === "text" && box.value === "10/03/2027" && box.placeholder === "dd/mm/yyyy", `shown in en-GB order: ${box.value} ${box.placeholder}`);
        check(form.querySelector<HTMLInputElement>('ui-date [id$="-input"][type="date"]') !== null, "picker: native keeps the browser's control");
        // Typed: read in the locale's order with any marks.
        type(box, "5.4.2027");
        check(value("day") === "2027-04-05", `typed: ${String(value("day"))}`);
        // The popover: opens on ↓, the keyboard day is the value, → and Enter choose, focus comes back.
        key(box, "ArrowDown");
        const popup = day.querySelector<HTMLElement>(".ui-date__popup")!;
        check(popup.matches(":popover-open"), "↓ opens the months");
        check((document.activeElement as HTMLElement).dataset["uiDay"] === "2027-04-05", `keyboard day: ${(document.activeElement as HTMLElement).dataset["uiDay"]}`);
        key(document.activeElement!, "ArrowRight");
        key(document.activeElement!, "Enter");
        check(value("day") === "2027-04-06" && !popup.matches(":popover-open") && document.activeElement === box, `chosen: ${String(value("day"))}`);
        check(box.value === "06/04/2027", `shown: ${box.value}`);
        // A day before min cannot be chosen.
        day.querySelector<HTMLButtonElement>(".ui-date__open")!.click();
        check(popup.querySelector('[data-ui-day="2027-03-01"]')?.getAttribute("aria-disabled") === "true" || popup.querySelector('[data-ui-day="2027-03-01"]') === null, "min");
        key(document.activeElement!, "Escape");
        check(!popup.matches(":popover-open"), "Escape closes");
        // ui-datetime: day and time typed apart, stored as UTC.
        const at = form.querySelector("ui-datetime")!;
        const [atDay, atTime] = [...at.querySelectorAll<HTMLInputElement>(".ui-date__input")];
        type(atDay!, "01/02/2027");
        type(atTime!, "930");
        atTime!.dispatchEvent(new Event("change", { bubbles: true }));
        check(value("at") === "2027-02-01T09:30:00.000Z", `datetime: ${String(value("at"))}`);
        // ui-date-range: two days in the popover, either order.
        const stay = form.querySelector("ui-date-range")!;
        stay.querySelector<HTMLButtonElement>(".ui-date__open")!.click();
        const sheet = stay.querySelector<HTMLElement>(".ui-date__popup")!;
        const first = sheet.querySelector<HTMLElement>("[data-ui-day][tabindex='0']")!.dataset["uiDay"]!;
        sheet.querySelector<HTMLElement>(`[data-ui-day="${first}"]:not([data-ui-outside])`)!.click();
        const later = [...sheet.querySelectorAll<HTMLElement>("[data-ui-day]:not([data-ui-outside])")].map((x) => x.dataset["uiDay"]!).filter((d) => d > first)[2]!;
        sheet.querySelector<HTMLElement>(`[data-ui-day="${later}"]:not([data-ui-outside])`)!.click();
        const ends = [...stay.querySelectorAll<HTMLInputElement>(".ui-date-range__input")].map((i) => i.value);
        check(!!(value("stay") as { from?: string } | undefined)?.from && ends[0] !== "" && ends[1] !== "" && !sheet.matches(":popover-open"), `range: ${JSON.stringify(value("stay"))} ${ends}`);
      } finally {
        form.remove();
      }
    },
  ],
];
