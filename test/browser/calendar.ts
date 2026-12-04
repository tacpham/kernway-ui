// ui-calendar: a date and a range on the page, the keyboard of the WAI-ARIA date grid, blocked days,
// min, maxSpanDays, week numbers, the value stored as ui-date / ui-date-range store it.
import "../../src/components/calendar/ui-calendar.ts";
import "../../src/components/form/ui-form.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};
const key = (target: Element, k: string, extra: KeyboardEventInit = {}): void =>
  void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...extra }));

export const calendarTests: [string, () => Promise<void>][] = [
  [
    "ui-calendar: one day by keyboard and click, blocked days and min, months move with the keyboard day, a range with maxSpanDays",
    async () => {
      const form = new UiFormElement();
      form.lang = "en-GB";
      form.registry = { dates: { holidays: (d: string) => d === "2027-03-17" } };
      form.schema = {
        type: "object",
        properties: {
          day: { title: "Day", type: "string", format: "date", widget: "calendar", "x-ui-disabledDates": "holidays", "x-ui-options": { weekNumbers: true, min: "2027-03-03" } },
          stay: { title: "Stay", type: "object", widget: "calendar", "x-ui-range": { maxSpanDays: 5 }, "x-ui-options": { months: 2 } },
        },
      } as UiSchema;
      form.value = { day: "2027-03-10", stay: { from: "2027-03-29", to: "2027-04-02" } };
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      try {
        await until(() => form.querySelectorAll("ui-calendar [role=grid]").length === 3, "three months");
        const [day, stay] = [...form.querySelectorAll("ui-calendar")];
        const cell = (c: Element, d: string): HTMLElement => c.querySelector<HTMLElement>(`[data-ui-day="${d}"]:not([data-ui-outside])`)!;
        const focusDay = (): string | undefined => (document.activeElement as HTMLElement | null)?.dataset["uiDay"];
        // en-GB weeks start on Monday; the first row is ISO week 9 (Mar 1 is a Monday).
        const heads = [...day!.querySelectorAll("thead th")].map((t) => t.textContent);
        if (heads[1] !== "Mon" || day!.querySelector("tbody th")!.textContent !== "9") throw new Error(`weeks: ${heads} ${day!.querySelector("tbody th")!.textContent}`);
        const chosen = cell(day!, "2027-03-10");
        if (chosen.getAttribute("aria-selected") !== "true" || chosen.tabIndex !== 0) throw new Error("the value is chosen and the tab stop");
        if (!/March 10, 2027|10 March 2027/.test(chosen.getAttribute("aria-label")!)) throw new Error(`named in full: ${chosen.getAttribute("aria-label")}`);
        if (cell(day!, "2027-03-17").getAttribute("aria-disabled") !== "true" || cell(day!, "2027-03-02").getAttribute("aria-disabled") !== "true") throw new Error("blocked and before min");
        chosen.focus();
        key(chosen, "ArrowDown");
        if (focusDay() !== "2027-03-17") throw new Error(`a week down: ${focusDay()}`);
        key(document.activeElement!, "Enter");
        if (value("day") !== "2027-03-10") throw new Error("a blocked day is not chosen");
        key(document.activeElement!, "ArrowRight");
        key(document.activeElement!, " ");
        await until(() => value("day") === "2027-03-18", "Space chooses");
        key(document.activeElement!, "PageDown");
        await until(() => focusDay() === "2027-04-18" && day!.querySelector(".ui-calendar__title")!.textContent === "April 2027", "a month on");
        key(document.activeElement!, "Home");
        if (focusDay() !== "2027-04-12") throw new Error(`Home is Monday: ${focusDay()}`);
        cell(day!, "2027-04-20").click();
        await until(() => value("day") === "2027-04-20", "a click chooses");
        day!.querySelector<HTMLButtonElement>("[data-ui-dir=prev]")!.click();
        if (day!.querySelector(".ui-calendar__title")!.textContent !== "March 2027") throw new Error("the previous month");
        // A range: shown with its ends, then a new one by two clicks, at most 5 days long.
        const states = (from: string, n: number): string => Array.from({ length: n }, (_, i) => cell(stay!, new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10)).dataset["uiRange"] ?? "-").join();
        if (states("2027-03-28", 6) !== "-,start,inside,inside,end,-") throw new Error(`the range: ${states("2027-03-28", 6)}`);
        cell(stay!, "2027-04-10").click();
        if (cell(stay!, "2027-04-16").getAttribute("aria-disabled") !== "true" || cell(stay!, "2027-04-14").getAttribute("aria-disabled") === "true") throw new Error("maxSpanDays from the first day");
        if (JSON.stringify(value("stay")) !== '{"from":"2027-03-29","to":"2027-04-02"}') throw new Error("not committed yet");
        cell(stay!, "2027-04-07").click();
        await until(() => JSON.stringify(value("stay")) === '{"from":"2027-04-07","to":"2027-04-11"}', `either order, stored half-open: ${JSON.stringify(value("stay"))}`);
      } finally {
        form.remove();
      }
    },
  ],
];
