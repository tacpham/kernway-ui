// ui-scheduler: two reads per window, a series on Berlin's wall clock, overlaps side by side, month
// lanes with "+n more", the list view; moving an event by keyboard saves it; a series only tells.
import "../../src/components/scheduler/ui-scheduler.ts";
import type { UiScheduler } from "../../src/components/scheduler/ui-scheduler.ts";
import "../../src/components/resource-timeline/ui-resource-timeline.ts";
import type { UiResourceTimeline } from "../../src/components/resource-timeline/ui-resource-timeline.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiListQuery } from "../../src/data/types.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};
const eventually = async (ok: () => Promise<boolean>, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (await ok()) return;
  throw new Error(`timed out: ${what}`);
};

export const schedulerTests: [string, () => Promise<void>][] = [
  [
    "ui-scheduler: a week read in two requests; a series at 09:00 Berlin; overlaps side by side; Alt+Down saves a move; a series is only told; month lanes and +n more; list",
    async () => {
      const rows = [
        { id: 1, version: 1, title: "Stand-up", start: "2027-03-01T08:00:00Z", end: "2027-03-01T08:15:00Z", rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", tz: "Europe/Berlin", exdates: ["2027-03-12T09:00"] },
        { id: 2, version: 1, title: "Review", start: "2027-03-09T10:00:00Z", end: "2027-03-09T11:30:00Z", rrule: null },
        { id: 3, version: 1, title: "Call", start: "2027-03-09T10:30:00Z", end: "2027-03-09T11:00:00Z", rrule: null },
        { id: 4, version: 1, title: "Fair", start: "2027-03-10", end: "2027-03-13", allDay: true, rrule: null },
        { id: 5, version: 1, title: "Old", start: "2027-01-05T10:00:00Z", end: "2027-01-05T11:00:00Z", rrule: null },
      ];
      const asked: UiListQuery[] = [];
      const db = new UiMemoryAdapter({ events: rows }, { onRequest: (r) => void (r.query && asked.push(r.query)) });
      const cal = document.createElement("ui-scheduler") as UiScheduler;
      for (const [k, v] of Object.entries({ resource: "events", view: "week", date: "2027-03-10", tz: "Europe/Berlin", lang: "en-US", editable: "" })) cal.setAttribute(k, v);
      cal.style.inlineSize = "900px";
      cal.data = new UiDataClient(db);
      document.getElementById("stage")!.append(cal);
      const keys = (): string[] => [...cal.querySelectorAll<HTMLElement>(".ui-scheduler__event")].map((b) => b.dataset["uiKey"]!).sort();
      try {
        await until(() => cal.querySelectorAll(".ui-scheduler__event").length > 0, "events");
        if (asked.length !== 2) throw new Error(`two reads: ${JSON.stringify(asked)}`);
        // Mon 8 – Sun 14 March: stand-ups Mon–Thu (Fri 12 taken out), review, call, fair; not "Old".
        const want = ["1@2027-03-08T09:00", "1@2027-03-09T09:00", "1@2027-03-10T09:00", "1@2027-03-11T09:00", "2", "3", "4"];
        if (keys().join() !== want.join()) throw new Error(`week: ${keys().join()}`);
        const title = cal.querySelector(".ui-scheduler__title")!.textContent;
        if (title !== "Mar 8 – 14, 2027") throw new Error(`title: ${title}`);
        // Review and call overlap: half a column each.
        const review = cal.querySelector<HTMLElement>('[data-ui-key="2"]')!;
        const call = cal.querySelector<HTMLElement>('[data-ui-key="3"]')!;
        if (review.style.inlineSize !== "50%" || call.style.insetInlineStart !== "50%") throw new Error(`overlap: ${review.style.inlineSize} ${call.style.insetInlineStart}`);
        if (!review.getAttribute("aria-label")!.startsWith("Review, 11:00 AM – 12:30 PM, Tuesday, March 9")) throw new Error(`name: ${review.getAttribute("aria-label")}`);
        // Alt+Down moves the review by a slot (30 min) and saves it.
        const changes: Record<string, unknown>[] = [];
        cal.addEventListener("ui-event-change", (e) => void changes.push((e as CustomEvent<Record<string, unknown>>).detail));
        review.focus();
        review.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
        await eventually(async () => (await db.get("events", 2))["start"] === "2027-03-09T10:30:00.000Z", "saved");
        if (document.activeElement?.getAttribute("data-ui-key") !== "2") throw new Error("focus stays on the event");
        // A series occurrence: told, not saved.
        const standup = cal.querySelector<HTMLElement>('[data-ui-key="1@2027-03-09T09:00"]')!;
        standup.focus();
        standup.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
        if (changes.length !== 2 || changes[1]!["series"] !== true || (await db.get("events", 1))["start"] !== "2027-03-01T08:00:00Z") throw new Error(`series: ${JSON.stringify(changes[1])}`);
        // Month: the fair as one bar over 3 days; the list view by days.
        cal.querySelector<HTMLButtonElement>('[data-ui-view="month"]')!.click();
        await until(() => cal.querySelector(".ui-scheduler__month") !== null && cal.querySelectorAll('.ui-scheduler__month [data-ui-key="4"]').length === 1, "month");
        if (cal.querySelector<HTMLElement>('.ui-scheduler__month [data-ui-key="4"]')!.style.gridColumn !== "3 / span 3") throw new Error("a 3-day bar");
        cal.querySelector<HTMLButtonElement>('[data-ui-view="list"]')!.click();
        await until(() => cal.querySelector(".ui-scheduler__list") !== null, "list");
        const firstDay = cal.querySelector(".ui-scheduler__list-day")!.textContent;
        if (firstDay !== "Monday, March 1") throw new Error(`list: ${firstDay}`);
        // Next month: read again.
        const before = asked.length;
        cal.querySelector<HTMLButtonElement>('[aria-label="Next"]')!.click();
        await until(() => asked.length === before + 2, "April read");
        if (cal.getAttribute("date") !== "2027-04-10") throw new Error(`date: ${cal.getAttribute("date")}`);
      } finally {
        cal.remove();
      }
    },
  ],
  [
    "ui-resource-timeline: rows from a resource; bars across in lanes; unassigned row; Alt+Down moves a bar to the next row and saves the field",
    async () => {
      const bookings = [
        { id: 1, version: 1, title: "Board", start: "2027-03-10T08:00:00Z", end: "2027-03-10T10:00:00Z", room: 1, rrule: null },
        { id: 2, version: 1, title: "Interviews", start: "2027-03-10T09:00:00Z", end: "2027-03-10T12:00:00Z", room: 1, rrule: null },
        { id: 3, version: 1, title: "Loose", start: "2027-03-10T13:00:00Z", end: "2027-03-10T14:00:00Z", room: null, rrule: null },
      ];
      const db = new UiMemoryAdapter({ bookings, rooms: [{ id: 2, name: "Studio" }, { id: 1, name: "Atrium" }] });
      const tl = document.createElement("ui-resource-timeline") as UiResourceTimeline;
      for (const [k, v] of Object.entries({ resource: "bookings", resources: "rooms", "resource-field": "room", view: "day", date: "2027-03-10", tz: "UTC", lang: "en-US", editable: "" })) tl.setAttribute(k, v);
      tl.style.inlineSize = "900px";
      tl.data = new UiDataClient(db);
      document.getElementById("stage")!.append(tl);
      try {
        await until(() => tl.querySelectorAll(".ui-timeline__track").length === 3, "rows");
        const names = [...tl.querySelectorAll(".ui-timeline__name")].map((n) => n.textContent).join();
        if (names !== "Atrium,Studio,Unassigned") throw new Error(`rows: ${names}`);
        const board = tl.querySelector<HTMLElement>('[data-ui-key="1"]')!;
        const interviews = tl.querySelector<HTMLElement>('[data-ui-key="2"]')!;
        if (Math.abs(parseFloat(board.style.insetInlineStart) - (8 / 24) * 100) > 0.01 || interviews.style.getPropertyValue("--_lane") !== "1") throw new Error(`placed: ${board.style.insetInlineStart} ${interviews.style.getPropertyValue("--_lane")}`);
        if (!board.getAttribute("aria-label")!.endsWith(", Atrium")) throw new Error(`name: ${board.getAttribute("aria-label")}`);
        if (tl.querySelectorAll('[data-ui-view]:not(.ui-timeline__grid)').length !== 2) throw new Error("two views");
        board.focus();
        board.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
        await eventually(async () => (await db.get("bookings", 1))["room"] === 2, "moved to Studio");
        await until(() => tl.querySelector('.ui-timeline__track[data-ui-resource="2"] [data-ui-key="1"]') !== null, "drawn in Studio");
        tl.querySelector<HTMLElement>('[data-ui-key="1"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, shiftKey: true, bubbles: true }));
        await eventually(async () => (await db.get("bookings", 1))["end"] === "2027-03-10T10:30:00.000Z", "longer");
      } finally {
        tl.remove();
      }
    },
  ],
];
