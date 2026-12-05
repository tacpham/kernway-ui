// The drawn date picker: a day typed in the person's order or chosen in the months of a popover;
// ui-datetime with a typed time; ui-date-range choosing two days; the app-wide data-ui-picker.
import "../../src/components/date/ui-date.ts";
import "../../src/components/date-range/ui-date-range.ts";
import "../../src/components/form/ui-form.ts";
import "../../src/components/color/ui-color.ts";
import "../../src/components/money/ui-money.ts";
import "../../src/components/select/ui-select.ts";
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
    "a field with no path stands alone (a date on a toolbar): value in and out, ui-change for the person's changes only",
    async () => {
      const box = document.createElement("div");
      box.lang = "en-US";
      box.dataset["uiPicker"] = "drawn";
      box.innerHTML = `<ui-date label="Day"></ui-date><ui-number label="Count"></ui-number>`;
      document.getElementById("stage")?.append(box);
      try {
        const day = box.querySelector("ui-date") as HTMLElement & { value: unknown };
        const count = box.querySelector("ui-number") as HTMLElement & { value: unknown };
        const events: unknown[] = [];
        box.addEventListener("ui-change", (e) => events.push((e as CustomEvent<{ value: unknown }>).detail.value));
        day.value = "2027-03-05";
        count.value = 4;
        await new Promise((r) => setTimeout(r, 20));
        const input = day.querySelector<HTMLInputElement>(".ui-date__input")!;
        check(input.value === "03/05/2027", `shown: ${input.value}`);
        check(count.querySelector("input")!.value === "4", "number shown");
        check(events.length === 0, `no event for a value set in code: ${JSON.stringify(events)}`);
        check(day.querySelector("label")?.textContent?.trim() === "Day", "its label");
        type(input, "04/06/2027");
        input.dispatchEvent(new Event("change", { bubbles: true }));
        check(day.value === "2027-04-06", `read back: ${String(day.value)}`);
        check(events.at(-1) === "2027-04-06", `ui-change: ${JSON.stringify(events)}`);
        type(count.querySelector("input")!, "7");
        check(count.value === 7 && events.at(-1) === 7, `number: ${JSON.stringify(events)}`);
      } finally {
        box.remove();
      }
    },
  ],
  [
    "date picker footer: Clear and Today when asked (footer attribute, x-ui-options.footer), Clear not on a required field, Today not past max; none by default",
    async () => {
      const box = document.createElement("div");
      box.lang = "en-US";
      box.dataset["uiPicker"] = "drawn";
      box.innerHTML = `<ui-date label="Day" footer="clear today"></ui-date><ui-date label="Plain"></ui-date>`;
      document.getElementById("stage")?.append(box);
      const form = new UiFormElement();
      form.lang = "en-US";
      form.setAttribute("data-ui-picker", "drawn");
      form.schema = {
        type: "object",
        required: ["due"],
        properties: {
          due: { title: "Due", type: "string", format: "date", "x-ui-options": { footer: ["clear", "today"] } },
          past: { title: "Past", type: "string", format: "date", "x-ui-options": { footer: ["today"], max: "2000-01-01" } },
        },
      } as UiSchema;
      document.getElementById("stage")?.append(form);
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const open = async (field: Element): Promise<HTMLElement> => {
        field.querySelector<HTMLButtonElement>(".ui-date__open")!.click();
        const popup = field.querySelector<HTMLElement>(".ui-date__popup")!;
        await until(() => popup.matches(":popover-open"), "popup open");
        return popup.querySelector<HTMLElement>(".ui-calendar__footer")!;
      };
      try {
        const day = box.querySelector("ui-date") as HTMLElement & { value: unknown };
        const events: unknown[] = [];
        box.addEventListener("ui-change", (e) => events.push((e as CustomEvent<{ value: unknown }>).detail.value));
        let footer = await open(day);
        const acts = [...footer.querySelectorAll<HTMLButtonElement>("button")].map((b) => `${b.dataset["act"]}:${b.textContent}`);
        check(!footer.hidden && acts.join(",") === "clear:Clear,today:Today", `footer: ${acts.join(",")}`);
        footer.querySelector<HTMLButtonElement>("[data-act=today]")!.click();
        check(day.value === todayIso && events.at(-1) === todayIso, `today: ${String(day.value)} ${JSON.stringify(events)}`);
        check(!day.querySelector(".ui-date__popup")!.matches(":popover-open"), "closed after Today");
        footer = await open(day);
        footer.querySelector<HTMLButtonElement>("[data-act=clear]")!.click();
        check(day.value === undefined && events.at(-1) === undefined && events.length === 2 && day.querySelector<HTMLInputElement>(".ui-date__input")!.value === "", `clear: ${String(day.value)} ${JSON.stringify(events)}`);
        const plain = await open(box.querySelectorAll("ui-date")[1]!);
        check(plain.hidden === true, "no footer by default");
        await until(() => !!form.querySelector("ui-date"), "form drawn");
        const [due, past] = [...form.querySelectorAll("ui-date")];
        footer = await open(due!);
        check([...footer.querySelectorAll<HTMLButtonElement>("button")].map((b) => b.dataset["act"]).join(",") === "today", "no Clear on a required field");
        footer = await open(past!);
        check(footer.querySelector<HTMLButtonElement>("[data-act=today]")!.disabled, "Today past max is disabled");
      } finally {
        box.remove();
        form.remove();
      }
    },
  ],
  [
    "date picker: typed in the locale's order, chosen in the popover by keyboard, a time typed, a range of two days",
    async () => {
      const form = new UiFormElement();
      form.lang = "en-GB";
      form.setAttribute("data-ui-picker", "drawn");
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
        // Touch on a wide window: still by its field (touch only makes targets bigger).
        form.lang = "vi";
        form.setAttribute("data-ui-input", "touch");
        await new Promise((r) => setTimeout(r, 20));
        // The fields were drawn again in the new language: found again.
        const dayVi = form.querySelector<HTMLElement>("ui-date:not(:last-of-type), ui-date")!;
        const popupVi = dayVi.querySelector<HTMLElement>(".ui-date__popup")!;
        const openVi = dayVi.querySelector<HTMLButtonElement>(".ui-date__open")!;
        openVi.click();
        if (innerWidth >= 480) {
          const p = popupVi.getBoundingClientRect();
          const f = dayVi.querySelector(".ui-date__input")!.getBoundingClientRect();
          check(!popupVi.hasAttribute("data-ui-sheet") && p.width < innerWidth - 40 && Math.abs(p.left - f.left) < 2, `touch alone: anchored by the field (${Math.round(p.left)}/${Math.round(f.left)}, ${Math.round(p.width)} of ${innerWidth})`);
        }
        key(document.activeElement!, "Escape");
        // A width of the app's own: a sheet under it.
        form.setAttribute("data-ui-popup", String(innerWidth + 1));
        openVi.click();
        check(popupVi.hasAttribute("data-ui-sheet"), "a sheet under the app's width");
        key(document.activeElement!, "Escape");
        // A sheet asked for (data-ui-popup), in Vietnamese: its seven columns fill it, the day names short enough ("T2").
        form.setAttribute("data-ui-popup", "sheet");
        openVi.click();
        const names = [...popupVi.querySelectorAll("thead th")].map((th) => th.textContent);
        check(names.includes("T2") && names.includes("CN"), `day names: ${names.join(" ")}`);
        const sheetWidth = popupVi.querySelector(".ui-calendar__box")!.getBoundingClientRect().width;
        const grid = popupVi.querySelector(".ui-calendar__grid")!.getBoundingClientRect().width;
        check(popupVi.hasAttribute("data-ui-sheet") && grid >= sheetWidth - 1, `grid fills the sheet: ${grid} of ${sheetWidth}`);
        key(document.activeElement!, "Escape");
      } finally {
        form.remove();
      }
    },
  ],
  [
    "color picker: the drawn area and hue bar by keyboard, the swatch follows, Escape closes",
    async () => {
      const form = new UiFormElement();
      form.lang = "en-GB";
      form.schema = { type: "object", properties: { brand: { title: "Brand", type: "string", widget: "color", "x-ui-options": { picker: "drawn" } } } } as UiSchema;
      form.value = { brand: "#ff0000" };
      document.getElementById("stage")!.append(form);
      const value = (): unknown => (form.value as Record<string, unknown>)["brand"];
      try {
        await until(() => !!form.querySelector("button.ui-color__picker"), "the swatch is a button");
        const swatch = form.querySelector<HTMLButtonElement>("button.ui-color__picker")!;
        check(!form.querySelector('input[type="color"]'), "no system picker");
        swatch.click();
        const popup = form.querySelector<HTMLElement>(".ui-color__popup")!;
        const area = popup.querySelector<HTMLElement>(".ui-color__area")!;
        check(popup.matches(":popover-open") && document.activeElement === area, "opens on the area");
        key(area, "ArrowDown", { shiftKey: true });
        check(value() === "#e60000", `brightness down: ${String(value())}`);
        key(area, "Home");
        check(value() === "#e6e6e6", `no saturation: ${String(value())}`);
        key(area, "End");
        const hue = popup.querySelector<HTMLElement>(".ui-color__hue")!;
        for (let i = 0; i < 3; i++) key(hue, "ArrowRight", { shiftKey: true });
        check(value() === "#e67300" && hue.getAttribute("aria-valuenow") === "30", `hue 30: ${String(value())} ${hue.getAttribute("aria-valuenow")}`);
        check(/Saturation 100%, brightness 90%/.test(area.getAttribute("aria-valuetext") ?? ""), `read out: ${area.getAttribute("aria-valuetext")}`);
        key(hue, "Escape");
        check(!popup.matches(":popover-open") && document.activeElement === swatch, "Escape closes, focus back");
        check(form.querySelector<HTMLInputElement>(".ui-color__code")!.value === "#e67300", "the code follows");
      } finally {
        form.remove();
      }
    },
  ],
  [
    "number locale: money in en-US with its $ on a Vietnamese screen; dates stay Vietnamese; typed in en-US",
    async () => {
      const form = new UiFormElement();
      form.lang = "vi";
      form.setAttribute("data-ui-number-locale", "en-US");
      form.schema = {
        type: "object",
        properties: {
          price: { title: "Price", type: "number", widget: "money", "x-ui-options": { currency: "USD" } },
          day: { title: "Day", type: "string", format: "date", "x-ui-options": { picker: "drawn" } },
        },
      } as UiSchema;
      form.value = { price: 1234.5, day: "2027-03-10" };
      document.getElementById("stage")!.append(form);
      try {
        await until(() => !!form.querySelector(".ui-money__input") && !!form.querySelector(".ui-date__input"), "fields");
        const money = form.querySelector<HTMLInputElement>(".ui-money__input")!;
        check(money.value === "$1,234.50", `money: ${money.value}`);
        check(form.querySelector<HTMLInputElement>(".ui-date__input")!.value === "10/03/2027", "the date in vi order");
        money.focus();
        type(money, "12.75");
        money.blur();
        check((form.value as { price?: unknown }).price === 12.75 && money.value === "$12.75", `typed: ${String((form.value as { price?: unknown }).price)} ${money.value}`);
      } finally {
        form.remove();
      }
    },
  ],
  [
    "ui-select filterBy: enum options by another field's value; disabled while it is empty; a value not listed is cleared",
    async () => {
      const form = new UiFormElement();
      form.lang = "en";
      form.schema = {
        type: "object",
        properties: {
          kind: { title: "Kind", type: "string", widget: "select", enum: ["drink", "food"] },
          item: { title: "Item", type: "string", widget: "select", enum: ["latte", "tea", "cake"], "x-ui-options": { filterBy: { $field: "/kind", options: { drink: ["latte", "tea"], food: ["cake"] } } } },
        },
      } as UiSchema;
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      try {
        await until(() => form.querySelectorAll("ui-select").length === 2, "two selects");
        const item = form.querySelectorAll<HTMLElement>("ui-select")[1]!;
        const trigger = item.querySelector<HTMLElement>("[aria-haspopup]")!;
        check(trigger.getAttribute("aria-disabled") === "true" && /Choose Kind first/.test(trigger.textContent ?? ""), `blocked: ${trigger.textContent}`);
        form.value = { kind: "drink", item: "tea" };
        await until(() => trigger.getAttribute("aria-disabled") !== "true", "enabled");
        trigger.click();
        const shown = (): string[] => [...item.querySelectorAll("[role='option']")].map((o) => o.textContent ?? "").filter((x) => x !== "(none)");
        await until(() => shown().length > 0, "options");
        check(shown().join(",") === "latte,tea", `drink options: ${shown()}`);
        const list = item.querySelector<HTMLElement>("[popover]")!;
        key(document.activeElement!, "Escape");
        if (list.matches(":popover-open")) list.hidePopover();
        (form as unknown as { form: { field(p: string): { set(v: unknown): void } } }).form.field("/kind").set("food");
        await until(() => value("item") === undefined, "tea cleared under food");
        trigger.click();
        await until(() => shown().join(",") === "cake", "food options");
        key(document.activeElement!, "Escape");
      } finally {
        form.remove();
      }
    },
  ],
];
