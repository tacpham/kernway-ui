// ui-recurrence: a rule made through its controls, said in words; a rule made elsewhere kept until changed.
import "../../src/components/recurrence/ui-recurrence.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};
const pick = (s: HTMLSelectElement, v: string): void => {
  s.value = v;
  s.dispatchEvent(new Event("change", { bubbles: true }));
};
const type = (i: HTMLInputElement, v: string): void => {
  i.value = v;
  i.dispatchEvent(new Event("input", { bubbles: true }));
};

export const recurrenceTests: [string, () => Promise<void>][] = [
  [
    "ui-recurrence: weekly on toggled days every 2 weeks, 5 times; monthly on the last Friday until a date; none; a foreign rule kept until changed",
    async () => {
      const form = new UiFormElement();
      form.lang = "en-US";
      form.schema = { type: "object", properties: { repeat: { title: "Repeat", type: "string", widget: "recurrence" }, other: { title: "Other", type: "string", widget: "recurrence" } } } as UiSchema;
      form.value = { other: "FREQ=MONTHLY;BYDAY=MO,TU;BYMONTH=3,9" };
      document.getElementById("stage")!.append(form);
      const value = (k: string): unknown => (form.value as Record<string, unknown>)[k];
      try {
        await until(() => form.querySelectorAll("ui-recurrence select").length > 0, "the fields");
        const [rep, other] = [...form.querySelectorAll("ui-recurrence")] as [HTMLElement, HTMLElement];
        const said = (el: HTMLElement): string => el.querySelector(".ui-recurrence__said")!.textContent ?? "";
        // A rule made elsewhere: said in the note, details hidden, kept as it is.
        const note = other.querySelector<HTMLElement>(".ui-recurrence__note")!;
        if (note.hidden || !note.textContent!.startsWith("Set elsewhere: Every month on Monday and Tuesday in March and September") || !other.querySelector<HTMLElement>(".ui-recurrence__month")!.hidden) throw new Error(`foreign: ${note.textContent}`);
        if (value("other") !== "FREQ=MONTHLY;BYDAY=MO,TU;BYMONTH=3,9") throw new Error("kept");
        // Weekly: pick days, every 2, after 5.
        const freq = rep.querySelector<HTMLSelectElement>(".ui-recurrence__freq")!;
        if (rep.querySelector<HTMLElement>(".ui-recurrence__ends")!.hidden !== true) throw new Error("no rule: no end");
        pick(freq, "WEEKLY");
        const days = [...rep.querySelectorAll<HTMLButtonElement>(".ui-recurrence__day")];
        const pressed = (): string[] => days.filter((d) => d.getAttribute("aria-pressed") === "true").map((d) => d.dataset["uiDay"]!);
        // The last day on cannot be turned off.
        const only = days.find((d) => d.dataset["uiDay"] === pressed()[0])!;
        only.click();
        if (pressed().length !== 1) throw new Error("one day stays on");
        for (const d of days) if (["MO", "WE"].includes(d.dataset["uiDay"]!) !== (d.getAttribute("aria-pressed") === "true")) d.click();
        for (const d of days) if (!["MO", "WE"].includes(d.dataset["uiDay"]!) && d.getAttribute("aria-pressed") === "true") d.click();
        if (pressed().join() !== "MO,WE") throw new Error(`days: ${pressed().join()}`);
        type(rep.querySelector<HTMLInputElement>(".ui-recurrence__interval")!, "2");
        rep.querySelector<HTMLInputElement>('input[value="count"]')!.click();
        type(rep.querySelector<HTMLInputElement>(".ui-recurrence__count")!, "5");
        if (value("repeat") !== "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=5") throw new Error(`weekly: ${String(value("repeat"))}`);
        if (said(rep) !== "Every 2 weeks on Monday and Wednesday, 5 times") throw new Error(`said: ${said(rep)}`);
        if (rep.querySelector(".ui-recurrence__unit")!.textContent !== "weeks") throw new Error("unit");
        // Monthly on the last Friday, until a date.
        pick(freq, "MONTHLY");
        type(rep.querySelector<HTMLInputElement>(".ui-recurrence__interval")!, "1");
        rep.querySelector<HTMLInputElement>('input[value="weekday"]')!.click();
        const [, , nth, weekday] = [...rep.querySelectorAll<HTMLSelectElement>(".ui-recurrence__month select")] as HTMLSelectElement[];
        pick(nth!, "-1");
        pick(weekday!, "FR");
        rep.querySelector<HTMLInputElement>('input[value="until"]')!.click();
        type(rep.querySelector<HTMLInputElement>('input[type="date"]')!, "2027-03-31");
        if (value("repeat") !== "FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20270331") throw new Error(`monthly: ${String(value("repeat"))}`);
        if (said(rep) !== "Every month on the last Friday, until March 31, 2027") throw new Error(`said: ${said(rep)}`);
        // Changing the foreign one replaces it.
        pick(other.querySelector<HTMLSelectElement>(".ui-recurrence__freq")!, "DAILY");
        if (value("other") !== "FREQ=DAILY" || !note.hidden) throw new Error(`replaced: ${String(value("other"))}`);
        pick(freq, "");
        if (value("repeat") !== undefined) throw new Error("does not repeat: no value");
      } finally {
        form.remove();
      }
    },
  ],
];
