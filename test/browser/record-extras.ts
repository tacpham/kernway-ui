// A record's side column (x-ui-layout.aside) with ui-photo and ui-week-hours; titles written as the
// app's text keys; a record's own action, confirmed, sent as ui-record-action, its result shown once.
import "../../src/components/page/ui-record.ts";
import "../../src/components/photo/ui-photo.ts";
import "../../src/components/week-hours/ui-week-hours.ts";
import { uiReveal } from "../../src/components/confirm/ui-confirm.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { addMessages } from "../../src/dom/i18n.ts";
import type { UiSchema } from "../../src/schema/types.ts";

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 120; i++) {
    if (ok()) return;
    await tick(25);
  }
  throw new Error(`timed out: ${what}`);
};
const check = (ok: boolean, what: string): void => {
  if (!ok) throw new Error(what);
};

export const recordExtrasTests: [string, () => Promise<void>][] = [
  [
    "ui-record extras: aside, ui-photo, ui-week-hours, text-key titles, a record action, uiReveal",
    async () => {
      addMessages("en", { "test.staff.name": "Full name", "test.staff.hours": "Working hours", "test.staff.newPassword": "Get new password" });
      const business = [1, 2, 3, 4, 5].map((day) => ({ day, enabled: true, start: "09:00", end: "18:00" }));
      const memory = new UiMemoryAdapter({ staff: [{ id: 1, name: "Ann Lee", photo: "", hours: [], version: 1 }] });
      const record = document.createElement("ui-record") as HTMLElement & { schema: UiSchema; data: UiDataClient; recordId: number | null; discard(): void };
      record.schema = {
        type: "object",
        resource: "staff",
        "x-ui-layout": { aside: ["photo"] },
        "x-ui-page": { recordActions: [{ name: "new-password", label: "test.staff.newPassword", confirm: true }] },
        properties: {
          id: { type: "integer", readOnly: true },
          name: { type: "string", title: "test.staff.name" },
          photo: { type: "string", title: "Photo", widget: "photo", "x-ui-options": { nameField: "name", store: "data-url", size: 32 } },
          hours: { type: "array", title: "test.staff.hours", widget: "week-hours", "x-ui-options": { reference: business } },
          colour: { type: "string", title: "Colour", widget: "color", "x-ui-options": { picker: false, palette: ["#0f766e", "#b91c1c"] } },
          accent: { type: "string", title: "Accent", widget: "color", "x-ui-options": { picker: "drawn" } },
        },
      } as unknown as UiSchema;
      record.data = new UiDataClient(memory);
      record.recordId = 1;
      document.getElementById("stage")!.append(record);
      try {
        await until(() => !!record.querySelector("ui-week-hours .ui-week-hours__row"), "the form");
        const aside = record.querySelector(".ui-form__aside")!;
        check(!!aside.querySelector("ui-photo") && !record.querySelector(".ui-form__main ui-photo"), "the photo in the aside only");
        check([...record.querySelectorAll(".ui-field__label")].some((l) => l.textContent?.startsWith("Full name")), "a title as a text key");
        // Colours: the palette only; a drawn picker stays closed until asked.
        await until(() => !!record.querySelector(".ui-color__popup"), "the drawn picker");
        const colour = [...record.querySelectorAll("ui-color")].find((c) => c.textContent?.includes("Colour"))!;
        check(colour.querySelector<HTMLElement>(".ui-color__row")!.hidden && colour.querySelector(".ui-color__swatches")?.getAttribute("aria-labelledby") !== null, "picker false: the palette only");
        const popup = record.querySelector<HTMLElement>(".ui-color__popup")!;
        check(!popup.matches(":popover-open") && getComputedStyle(popup).display === "none", `a closed drawn picker is hidden: ${getComputedStyle(popup).display}`);
        check(getComputedStyle(record.querySelector("ui-week-hours")!).gridColumnStart === "1" || record.querySelector(".ui-form__main")!.clientWidth < 640, "week hours span the row");
        const preview = record.querySelector<HTMLElement>(".ui-photo__preview")!;
        check(preview.dataset["uiKind"] === "initials" && preview.textContent === "AL", `initials: ${preview.textContent}`);
        // A picture chosen: drawn small and kept as a data: address.
        const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 40 });
        canvas.getContext("2d")!.fillRect(0, 0, 64, 40);
        const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/png"));
        const files = new DataTransfer();
        files.items.add(new File([blob], "me.png", { type: "image/png" }));
        const input = record.querySelector<HTMLInputElement>(".ui-photo__file")!;
        input.files = files.files;
        input.dispatchEvent(new Event("change"));
        await until(() => preview.dataset["uiKind"] === "picture", "the picture shown");
        const form = record.querySelector("ui-form") as HTMLElement & { form: { value: { peek(): Record<string, unknown> } } };
        check(String(form.form.value.peek()["photo"]).startsWith("data:image/png"), "a data address");
        // Week hours: every day differs from business hours until copied.
        const rows = (): HTMLElement[] => [...record.querySelectorAll<HTMLElement>(".ui-week-hours__row")];
        check(rows().length === 7 && rows()[0]!.hasAttribute("data-ui-differs") && !rows()[6]!.hasAttribute("data-ui-differs"), "weekdays differ, Sunday (closed) matches");
        const buttons = [...record.querySelectorAll<HTMLButtonElement>(".ui-week-hours__same")];
        check(buttons[0]!.textContent === "Same as Monday" && buttons[1]!.textContent === "Same as business hours", `buttons: ${buttons.map((b) => b.textContent)}`);
        buttons[1]!.click();
        check(rows().every((r) => !r.hasAttribute("data-ui-differs")), "business hours copied");
        const monday = rows()[0]!.querySelectorAll<HTMLInputElement>("input");
        monday[2]!.value = "07:00";
        monday[2]!.dispatchEvent(new Event("change"));
        check(rows()[0]!.hasAttribute("data-ui-differs") && monday[2]!.getAttribute("aria-invalid") === "true", "ends before it starts, and differs");
        monday[2]!.value = "17:00";
        monday[2]!.dispatchEvent(new Event("change"));
        buttons[0]!.click();
        const hours = form.form.value.peek()["hours"] as { day: number; enabled: boolean; end: string }[];
        check(hours.length === 7 && hours.every((d) => d.enabled && d.end === "17:00"), `same as Monday: ${JSON.stringify(hours)}`);
        // The record's own action: confirmed, then sent; the app shows its result once.
        const action = record.querySelector<HTMLButtonElement>(".ui-page__record-action")!;
        check(action.textContent === "Get new password", `action: ${action.textContent}`);
        let sent: { name: string; id: unknown } | undefined;
        record.addEventListener("ui-record-action", (e) => (sent = (e as CustomEvent<{ name: string; id: unknown }>).detail), { once: true });
        action.click();
        await until(() => !!document.querySelector("ui-confirm dialog[open]"), "asked first");
        [...document.querySelectorAll<HTMLButtonElement>("ui-confirm dialog[open] button")].find((b) => b.textContent === "Get new password")!.click();
        await until(() => sent !== undefined, "the action sent");
        check(sent!.name === "new-password" && sent!.id === 1, `sent: ${JSON.stringify(sent)}`);
        const shown = uiReveal(record, { title: "New password", value: "Xk7-pq2" });
        await until(() => !!document.querySelector("ui-confirm dialog[open] .ui-confirm__value"), "the value shown");
        const value = document.querySelector<HTMLInputElement>("ui-confirm dialog[open] .ui-confirm__value")!;
        check(value.value === "Xk7-pq2" && value.readOnly, "read only value");
        [...document.querySelectorAll<HTMLButtonElement>("ui-confirm dialog[open] button")].find((b) => b.textContent === "Close")!.click();
        await shown;
        check(!document.querySelector(".ui-confirm__value"), "nothing of the value left");
      } finally {
        record.discard();
        record.remove();
      }
    },
  ],
];
