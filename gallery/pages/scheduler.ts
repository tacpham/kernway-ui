// ui-scheduler and ui-resource-timeline (components.md 12.2, 12.3): events from a memory adapter, a weekly series in Berlin time,
// all-day and multi-day events, overlaps; editable: drag to create, move, resize; what it tells the
// app is logged below. The date is fixed so the pictures the visual check compares do not change.
import "../../src/components/scheduler/ui-scheduler.ts";
import "../../src/components/resource-timeline/ui-resource-timeline.ts";
import type { UiResourceTimeline } from "../../src/components/resource-timeline/ui-resource-timeline.ts";
import type { UiScheduler } from "../../src/components/scheduler/ui-scheduler.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";

export const sampleEvents = [
  { id: 1, version: 1, title: "Stand-up", start: "2027-03-01T08:00:00Z", end: "2027-03-01T08:15:00Z", rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", tz: "Europe/Berlin", exdates: ["2027-03-12T09:00"], color: 1 },
  { id: 2, version: 1, title: "Design review", start: "2027-03-09T10:00:00Z", end: "2027-03-09T11:30:00Z", rrule: null, color: 2 },
  { id: 3, version: 1, title: "Supplier call", start: "2027-03-09T10:30:00Z", end: "2027-03-09T11:00:00Z", rrule: null, color: 3 },
  { id: 4, version: 1, title: "Lunch with Ann", start: "2027-03-10T12:00:00Z", end: "2027-03-10T13:00:00Z", rrule: null, color: 4 },
  { id: 5, version: 1, title: "Trade fair", start: "2027-03-10", end: "2027-03-13", allDay: true, rrule: null, color: 5 },
  { id: 6, version: 1, title: "Stock count", start: "2027-03-11T14:00:00Z", end: "2027-03-11T17:00:00Z", rrule: null, color: 6 },
  { id: 7, version: 1, title: "Month close", start: "2027-03-31", end: "2027-04-01", allDay: true, rrule: "FREQ=MONTHLY;BYMONTHDAY=-1", color: 7 },
  { id: 8, version: 1, title: "Inventory audit", start: "2027-03-15T07:00:00Z", end: "2027-03-15T09:00:00Z", rrule: null, color: 8 },
  { id: 9, version: 1, title: "Team dinner", start: "2027-03-12T18:00:00Z", end: "2027-03-12T21:00:00Z", rrule: null, color: 9 },
];

export const rooms = [
  { id: 1, name: "Atrium" },
  { id: 2, name: "Board room" },
  { id: 3, name: "Studio" },
  { id: 4, name: "Workshop" },
];

export const bookings = [
  { id: 1, version: 1, title: "Workshop: onboarding", start: "2027-03-10T07:30:00Z", end: "2027-03-10T11:00:00Z", room: 4, rrule: null, color: 1 },
  { id: 2, version: 1, title: "Board meeting", start: "2027-03-10T08:00:00Z", end: "2027-03-10T10:00:00Z", room: 2, rrule: null, color: 2 },
  { id: 3, version: 1, title: "Interviews", start: "2027-03-10T09:00:00Z", end: "2027-03-10T12:30:00Z", room: 2, rrule: null, color: 3 },
  { id: 4, version: 1, title: "Photo shoot", start: "2027-03-10T12:00:00Z", end: "2027-03-10T16:00:00Z", room: 3, rrule: null, color: 4 },
  { id: 5, version: 1, title: "Daily cleaning", start: "2027-03-01T16:00:00Z", end: "2027-03-01T17:00:00Z", room: 1, rrule: "FREQ=DAILY", tz: "Europe/Berlin", color: 5 },
  { id: 6, version: 1, title: "Unplaced visit", start: "2027-03-10T13:00:00Z", end: "2027-03-10T14:00:00Z", room: null, rrule: null, color: 6 },
];

export function render(frame: HTMLElement): void {
  const log = document.createElement("output");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Scheduler events");
  const client = new UiDataClient(new UiMemoryAdapter({ events: structuredClone(sampleEvents) }, { latency: 100 }));
  const cal = document.createElement("ui-scheduler") as UiScheduler;
  for (const [k, v] of Object.entries({ resource: "events", view: "week", date: "2027-03-10", tz: "Europe/Berlin", label: "Team calendar", editable: "" })) cal.setAttribute(k, v);
  cal.data = client;
  const show = (name: string) => (e: Event): void => {
    const d = (e as CustomEvent<Record<string, unknown>>).detail;
    log.textContent = `${name}: ${JSON.stringify({ ...d, event: (d["event"] as { title?: string } | undefined)?.title })}`;
  };
  for (const name of ["ui-event-open", "ui-event-change", "ui-create", "ui-day-select"]) cal.addEventListener(name, show(name));
  const note = document.createElement("p");
  note.textContent = "Drag on an empty hour to make a range, drag an event to move it, its lower edge to change its end. Focus an event: Alt + arrows move it, Alt + Shift + Up/Down change its end. A series (the stand-up) is never changed here: the app is told and asks.";
  const heading = document.createElement("h2");
  heading.textContent = "By resource (ui-resource-timeline)";
  const timeline = document.createElement("ui-resource-timeline") as UiResourceTimeline;
  for (const [k, v] of Object.entries({ resource: "bookings", resources: "rooms", "resource-field": "room", view: "day", date: "2027-03-10", tz: "Europe/Berlin", label: "Rooms", editable: "" })) timeline.setAttribute(k, v);
  timeline.data = new UiDataClient(new UiMemoryAdapter({ bookings: structuredClone(bookings), rooms: structuredClone(rooms) }, { latency: 100 }));
  for (const name of ["ui-event-open", "ui-event-change", "ui-create"]) timeline.addEventListener(name, show(name));
  frame.append(note, cal, heading, timeline, log);
}
