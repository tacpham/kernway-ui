// ui-calendar: a date and a range on the page, the keyboard of the WAI-ARIA date grid, blocked days,
// min, maxSpanDays, week numbers, the value stored as ui-date / ui-date-range store it.
import "../../src/components/calendar/ui-calendar.ts";
import "../../src/components/period/ui-period.ts";
import "../../src/components/duration/ui-duration.ts";
import "../../src/components/timezone/ui-timezone.ts";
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
  [
    "ui-month/quarter/year/week: a popover grid by keyboard, pages turn at the edges, min/max, a range of months stored half-open",
    async () => {
      const form = new UiFormElement();
      form.lang = "en-GB";
      form.schema = {
        type: "object",
        properties: {
          month: { title: "Month", type: "string", widget: "month", "x-ui-options": { max: "2027-04" } },
          year: { title: "Year", type: "string", widget: "year" },
          week: { title: "Week", type: "string", widget: "week" },
          span: { title: "Span", type: "object", widget: "quarter", "x-ui-range": {} },
        },
      } as UiSchema;
      form.value = { month: "2027-03", year: "2027", week: "2026-W53" };
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      const trig = (tag: string): HTMLElement => form.querySelector<HTMLElement>(`${tag} [role=combobox]`)!;
      const pop = (tag: string): HTMLElement => form.querySelector<HTMLElement>(`${tag} [popover]`)!;
      const act = (): string | undefined => (document.activeElement as HTMLElement | null)?.dataset["uiPeriod"];
      try {
        await until(() => !!trig("ui-month") && trig("ui-month").textContent === "March 2027", `the month: ${trig("ui-month")?.textContent}`);
        if (trig("ui-week").textContent !== "W53 2026") throw new Error(`the week: ${trig("ui-week").textContent}`);
        // Months: a year of 4×3, the value chosen, May and later past max.
        key(trig("ui-month"), "ArrowDown");
        await until(() => pop("ui-month").matches(":popover-open") && act() === "2027-03", "open on the value");
        await until(() => trig("ui-month").getAttribute("aria-expanded") === "true", "expanded");
        const cell = (tag: string, c: string): HTMLElement => pop(tag).querySelector<HTMLElement>(`[data-ui-period="${c}"]`)!;
        if (cell("ui-month", "2027-03").getAttribute("aria-selected") !== "true" || cell("ui-month", "2027-05").getAttribute("aria-disabled") !== "true") throw new Error("chosen and disabled");
        key(document.activeElement!, "ArrowUp");
        if (act() !== "2026-12") throw new Error(`up from the first row turns the page: ${act()}`);
        key(document.activeElement!, "PageDown");
        if (act() !== "2027-12") throw new Error(`PageDown keeps the place: ${act()}`);
        key(document.activeElement!, "Home");
        key(document.activeElement!, "ArrowLeft");
        key(document.activeElement!, "Enter");
        if (value("month") !== "2027-03") throw new Error("a month past max is not chosen");
        key(document.activeElement!, "ArrowUp");
        key(document.activeElement!, " ");
        if (act() !== "2027-06" || value("month") !== "2027-03") throw new Error(`June is past max too: ${act()} ${value("month")}`);
        cell("ui-month", "2027-02").click();
        await until(() => value("month") === "2027-02" && !pop("ui-month").matches(":popover-open"), "a click chooses and closes");
        // Years: 12 a page.
        trig("ui-year").click();
        await until(() => pop("ui-year").querySelectorAll("[data-ui-period]").length === 12, "12 years");
        key(document.activeElement!, "ArrowRight");
        key(document.activeElement!, "Enter");
        await until(() => value("year") === "2028", "the next year");
        // Weeks: the weeks of the Thursday's month; Down past the last turns to the next month.
        trig("ui-week").click();
        await until(() => act() === "2026-W53", "W53");
        key(document.activeElement!, "ArrowDown");
        key(document.activeElement!, "Enter");
        await until(() => value("week") === "2027-W01", `the next week: ${value("week")}`);
        // A range of quarters: two choices in either order.
        trig("ui-quarter").click();
        await until(() => pop("ui-quarter").matches(":popover-open"), "quarters");
        const q = (c: string): HTMLElement => pop("ui-quarter").querySelector<HTMLElement>(`[data-ui-period="${c}"]`)!;
        const y = q("2026-Q1") ? "2026" : "2027";
        q(`${y}-Q3`).click();
        if (value("span") !== undefined || !pop("ui-quarter").matches(":popover-open")) throw new Error("the first choice starts the range");
        q(`${y}-Q2`).click();
        await until(() => JSON.stringify(value("span")) === JSON.stringify({ from: `${y}-04-01`, to: `${y}-10-01` }), `half-open: ${JSON.stringify(value("span"))}`);
        if (trig("ui-quarter").textContent !== `Q2 ${y} – Q3 ${y}`) throw new Error(`the range shown: ${trig("ui-quarter").textContent}`);
      } finally {
        form.remove();
      }
    },
  ],
  [
    "ui-duration and ui-timezone: parts typed and carried over, ISO or a count of the unit; zones with their offset, the value's own spelling",
    async () => {
      const form = new UiFormElement();
      form.lang = "en-US";
      form.schema = {
        type: "object",
        properties: {
          estimate: { title: "Estimate", type: "string", format: "duration" },
          leave: { title: "Leave", type: "integer", widget: "duration", "x-ui-options": { parts: ["day", "hour"], unit: "hour" } },
          zone: { title: "Zone", type: "string", widget: "timezone" },
          office: { title: "Office", type: "string", widget: "timezone", "x-ui-options": { zones: ["Europe/Berlin", "Asia/Tokyo", "UTC"] } },
        },
      } as UiSchema;
      form.value = { estimate: "PT2H30M", leave: 30, zone: "Asia/Ho_Chi_Minh" };
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      const type = (input: HTMLInputElement, text: string): void => {
        input.focus();
        input.value = text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      try {
        await until(() => form.querySelectorAll("ui-duration input").length === 4, "the parts");
        const [h, m, d, dh] = [...form.querySelectorAll<HTMLInputElement>("ui-duration input")];
        if (h!.value !== "2" || m!.value !== "30" || d!.value !== "1" || dh!.value !== "6") throw new Error(`shown: ${h!.value} ${m!.value} ${d!.value} ${dh!.value}`);
        if (h!.getAttribute("aria-label") !== "hours" || h!.getAttribute("role") !== "spinbutton") throw new Error(`named by unit: ${h!.getAttribute("aria-label")}`);
        type(m!, "90");
        if (value("estimate") !== "PT3H30M") throw new Error(`stored while typing: ${value("estimate")}`);
        if ((m!.value as string) !== "90") throw new Error("the typed part stays while typing");
        type(h!, "0");
        await until(() => value("estimate") === "PT1H30M", "PT1H30M");
        h!.blur();
        // A background tab gets no focus events: say focus left the group.
        h!.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
        await until(() => h!.value === "1" && m!.value === "30", `carried over on leaving: ${h!.value} ${m!.value}`);
        dh!.focus();
        key(dh!, "ArrowUp");
        if (value("leave") !== 31) throw new Error(`a step up, in hours: ${value("leave")}`);
        type(d!, "");
        type(dh!, "");
        if (value("leave") !== undefined) throw new Error("all empty is no value");
        // Zones: the value's own spelling with its offset; a short list in order of offset.
        const zone = form.querySelectorAll<HTMLElement>("ui-timezone [role=combobox]");
        await until(() => zone[0]!.textContent === "(UTC+07:00) Asia/Ho Chi Minh", `the zone: ${zone[0]!.textContent}`);
        zone[1]!.click();
        const list = form.querySelectorAll("ui-timezone")[1]!;
        await until(() => list.querySelectorAll("[role=option]").length >= 3, "the office zones");
        const labels = [...list.querySelectorAll("[role=option]")].map((o) => o.textContent).filter((t) => t!.startsWith("(UTC"));
        if (labels.length !== 3 || !labels[0]!.startsWith("(UTC+00:00) UTC") || !labels[2]!.startsWith("(UTC+09:00) Asia/Tokyo")) throw new Error(`in order of offset: ${labels}`);
        ([...list.querySelectorAll<HTMLElement>("[role=option]")].find((o) => o.textContent!.includes("Tokyo")))!.click();
        await until(() => value("office") === "Asia/Tokyo", "a zone chosen");
      } finally {
        form.remove();
      }
    },
  ],
];
