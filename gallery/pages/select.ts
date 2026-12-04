// Dependent selects (components.md 3.1, acceptance C1) over an in-memory backend with latency:
// Province → District → Ward, and a street suggested by the server for the district. The record being edited already has all three: their labels show at
// once, asked for by id. The request log shows what goes over the wire (cache, batching, cancels).
import { effect } from "../../src/core/signal.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import type { UiSchema } from "../../src/schema/types.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";

const provinces = [
  { id: "north", label: "Northland" },
  { id: "river", label: "Riverside" },
  { id: "hill", label: "Hillcrest" },
];
const districts = [
  { id: "old", provinceId: "north", label: "Old Town" },
  { id: "harbor", provinceId: "north", label: "Harbor" },
  { id: "lake", provinceId: "river", label: "Lakeside" },
  { id: "market", provinceId: "river", label: "Market" },
  { id: "central", provinceId: "hill", label: "Central" },
  { id: "west", provinceId: "hill", label: "Westgate" },
];
const streetNames = ["Mill Road", "Station Street", "Church Lane", "Park Avenue", "Bridge Street", "Garden Row", "Market Square", "Harbor View"];
const streets = districts.flatMap((d) => streetNames.map((s, n) => ({ id: `${d.id}-s${n}`, districtId: d.id, label: s })));
const wards = districts.flatMap((d) => [1, 2, 3].map((n) => ({ id: `${d.id}-${n}`, districtId: d.id, label: `${d.label} – ward ${n}` })));

export const address: UiSchema = {
  type: "object",
  required: ["province", "district", "ward"],
  properties: {
    recipient: { title: "Recipient", type: "string", minLength: 2 },
    province: { title: "Province", widget: "select", "x-ui-options": { resource: "provinces" } },
    district: { title: "District", widget: "select", "x-ui-options": { resource: "districts", filter: { provinceId: { $field: "/province" } } } },
    ward: { title: "Ward", widget: "select", "x-ui-options": { resource: "wards", filter: { districtId: { $field: "/district" } } } },
    street: {
      title: "Street",
      type: "string",
      widget: "autocomplete",
      "x-ui-options": { resource: "streets", filter: { districtId: { $field: "/district" } } },
      description: "Suggestions from the server for the chosen district; any other street is fine too.",
    },
    courier: {
      title: "Courier",
      widget: "listbox",
      enum: ["post", "express", "bike", "pickup"],
      "x-ui-options": { labels: { post: "Standard post", express: "Express (next day)", bike: "Bike courier", pickup: "Pick up in store" } },
    },
    extras: {
      title: "Extras",
      type: "array",
      widget: "listbox",
      items: { enum: ["gift", "insured", "signature", "eco", "call", "photo", "weekend", "doorstep", "quiet"] },
      uniqueItems: true,
      "x-ui-options": { labels: { gift: "Gift wrap", insured: "Insurance", signature: "Signature on delivery", eco: "Eco packaging", call: "Call before delivery", photo: "Photo on delivery", weekend: "Weekend delivery", doorstep: "Leave at the door", quiet: "Do not ring" } },
      description: "Several: Space ticks, Shift+arrows tick while moving, Ctrl/Cmd+A ticks all.",
    },
    delivery: {
      title: "Delivery window",
      enum: ["any", "morning", "noon", "afternoon", "evening", "weekend"],
      "x-ui-options": { labels: { any: "Any time", morning: "Morning", noon: "Noon", afternoon: "Afternoon", evening: "Evening", weekend: "Weekend only" } },
    },
  },
};

export function render(frame: HTMLElement): void {
  const log = document.createElement("ol");
  log.className = "gallery-log";
  log.setAttribute("aria-label", "Requests");
  const db = new UiMemoryAdapter({ provinces, districts, wards, streets }, {
    latency: 400,
    onRequest: (c) => {
      const q = c.query ? decodeURIComponent(new URLSearchParams(Object.entries({ ...(c.query.filter ? { filter: JSON.stringify(c.query.filter) } : {}), ...(c.query.q ? { q: c.query.q } : {}) })).toString()) : "";
      const li = document.createElement("li");
      li.textContent = `${c.method} /${c.resource}${c.id !== undefined ? `/${c.id}` : ""}${q ? ` ${q}` : ""}`;
      log.append(li);
    },
  });
  const form = new UiFormElement();
  form.data = new UiDataClient(db);
  form.schema = address;
  form.value = { recipient: "Ann Lee", province: "river", district: "lake", ward: "lake-2", delivery: "morning", courier: "express", extras: ["gift", "eco"] };
  form.save = (data) => data;

  const heading = document.createElement("h2");
  heading.className = "gallery-subtitle";
  heading.textContent = "Requests";
  const out = document.createElement("pre");
  out.className = "gallery-json";
  out.setAttribute("aria-label", "Draft as JSON");
  out.tabIndex = 0;
  frame.append(form, heading, log, out);
  effect(() => {
    out.textContent = JSON.stringify(form.form.value.value, null, 2);
  });

  // ui-transfer: 5,000 people on the server, read 100 at a time as the list scrolls, searched there.
  const first = ["Ann", "Bo", "Cy", "Dee", "Eli", "Fay", "Gus", "Hal", "Ida", "Jo"];
  const last = ["Lee", "Chen", "Ode", "Park", "Silva", "Novak", "Haas", "Moro", "Kade", "Ruiz"];
  const people = Array.from({ length: 5000 }, (_, i) => ({ id: i + 1, label: `${first[i % 10]} ${last[Math.floor(i / 10) % 10]} ${String(i + 1).padStart(4, "0")}` }));
  const team = new UiFormElement();
  team.data = new UiDataClient(new UiMemoryAdapter({ people }, { latency: 200 }));
  team.schema = {
    type: "object",
    properties: {
      members: { title: "Team members", type: "array", items: { type: "integer" }, widget: "transfer", "x-ui-options": { resource: "people" }, description: "Space ticks, Enter or a double click moves one, Shift+arrows tick a run." },
      days: { title: "Working days", type: "array", widget: "transfer", items: { enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] }, "x-ui-options": { labels: { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" } } },
    },
  } as UiSchema;
  team.value = { members: [12, 4711], days: ["mon", "tue", "wed"] };
  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = "Two lists (ui-transfer)";
  frame.append(h, team);
}
