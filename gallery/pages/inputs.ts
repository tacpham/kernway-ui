// The value widgets on one form: email, URL, password with a strength meter, autocomplete, money, percent, date, time, date-time (in a fixed zone and in the
// browser's), chips (free and from a list), search. The JSON shows what each stores.
import type { UiSchema } from "../../src/schema/types.ts";
import { effect } from "../../src/core/signal.ts";
import "../../src/components/calendar/ui-calendar.ts";
import "../../src/components/period/ui-period.ts";
import "../../src/components/duration/ui-duration.ts";
import "../../src/components/recurrence/ui-recurrence.ts";
import "../../src/components/rich-text/ui-rich-text.ts";
import "../../src/components/markdown/ui-markdown.ts";
import "../../src/components/code/ui-code.ts";
import "../../src/components/json/ui-json.ts";
import "../../src/components/timezone/ui-timezone.ts";
import "../../src/components/mask/ui-mask.ts";
import "../../src/components/phone/ui-phone.ts";
import "../../src/components/otp/ui-otp.ts";
import "../../src/components/slider/ui-slider.ts";
import "../../src/components/rating/ui-rating.ts";
import "../../src/components/signature/ui-signature.ts";
import "../../src/components/mention/ui-mention.ts";
import "../../src/components/color/ui-color.ts";
import "../../src/components/reference-map/ui-reference-map.ts";
import { UiDataClient } from "../../src/data/client.ts";
import { UiMemoryAdapter } from "../../src/data/memory-adapter.ts";
import { UiFormElement } from "../../src/components/form/ui-form.ts";

export const inputs: UiSchema = {
  type: "object",
  required: ["startsOn"],
  properties: {
    email: { title: "Email", type: "string", format: "email" },
    site: { title: "Website", type: "string", format: "uri" },
    password: { title: "New password", type: "string", widget: "password", minLength: 8, "x-ui-options": { strength: true }, description: "At least 8 characters. The meter counts your email against it." },
    city: {
      title: "City",
      type: "string",
      widget: "autocomplete",
      "x-ui-options": { suggestions: ["Amsterdam", "Berlin", "Kraków", "Łódź", "Lisbon", "London", "Los Angeles", "Madrid", "Montréal", "München", "New York", "Paris", "São Paulo", "Zürich"] },
      description: "Suggestions while typing; any other city is fine too. Try \"sao\" or \"lodz\".",
    },
    q: { title: "Search", type: "string", widget: "search", description: "The value follows typing after a 300 ms pause." },
    price: { title: "Price", type: "number", widget: "money", minimum: 0, "x-ui-options": { currency: "EUR" } },
    discount: { title: "Discount", type: "number", widget: "percent", minimum: 0, maximum: 100, "x-ui-options": { fractionDigits: 1 } },
    startsOn: { title: "Starts on", type: "string", format: "date", "x-ui-options": { min: "2026-01-01", max: "2027-12-31" } },
    drawnOn: { title: "Delivery day (drawn picker)", type: "string", format: "date", "x-ui-options": { picker: "calendar", min: "2026-01-01" }, description: "Typed in your order, or chosen in the months (↓ opens them)." },
    opensAt: { title: "Opens at", type: "string", format: "time" },
    meeting: { title: "Meeting", type: "string", format: "date-time", "x-ui-timezone": "Europe/Berlin", description: "Shown in Berlin time, stored in UTC." },
    notify: { title: "Email me when an order ships", type: "boolean", widget: "switch" },
    period: {
      title: "Period",
      type: "object",
      "x-ui-range": { maxSpanDays: 92, presets: ["today", "yesterday", "last7", "last30", "thisWeek", "thisMonth", "lastMonth", "thisQuarter"] },
      description: "Up to 92 days. Stored half-open: to is the day after the last one.",
    },
    window: {
      title: "Report window",
      type: "object",
      format: "date-time",
      "x-ui-range": { openEnded: true, presets: ["last7", "thisMonth"] },
      "x-ui-timezone": "America/New_York",
      description: "Whole days in New York, stored as UTC instants.",
    },
    hours: {
      title: "Opening hours",
      type: "object",
      format: "time",
      "x-ui-range": { min: "06:00", max: "23:00" },
      description: "Between 06:00 and 23:00; the end cannot be picked before the start.",
    },
    shift: {
      title: "Night shift",
      type: "object",
      format: "time",
      "x-ui-range": { overnight: true },
      description: "May run past midnight.",
    },
    remindAt: { title: "Reminder", type: "string", format: "date-time", description: "Shown in this browser's time zone." },
    tags: { title: "Tags", type: "array", items: { type: "string" }, maxItems: 6, description: "Enter or a comma adds a tag; paste a list to add several." },
    view: {
      title: "View",
      enum: ["list", "board", "calendar"],
      widget: "segmented",
      "x-ui-options": { labels: { list: "List", board: "Board", calendar: "Calendar" } },
    },
    channels: {
      title: "Notify me by",
      type: "array",
      items: { type: "string", enum: ["email", "sms", "push"], "x-ui-options": { labels: { email: "Email", sms: "Text message", push: "App notification" } } },
      uniqueItems: true,
      "x-ui-options": { selectAll: true },
      description: "\"All\" shows mixed when only some are ticked.",
    },
    colors: {
      title: "Colors",
      widget: "chips",
      type: "array",
      items: { type: "string", enum: ["red", "green", "blue", "black"], "x-ui-options": { labels: { red: "Red", green: "Green", blue: "Blue", black: "Black" } } },
      uniqueItems: true,
    },
  },
} as UiSchema;

export function render(frame: HTMLElement): void {
  const form = new UiFormElement();
  form.schema = inputs;
  form.value = { price: 1234.5, discount: 12.5, startsOn: "2026-12-02", opensAt: "09:30", meeting: "2026-12-02T13:00:00.000Z", period: { from: "2026-11-01", to: "2026-12-01" }, hours: { from: "09:00", to: "17:30" }, shift: { from: "22:00", to: "06:00" }, tags: ["urgent", "wholesale"], colors: ["blue"], view: "board", channels: ["email"] };
  form.save = async (data) => data;
  const out = document.createElement("pre");
  out.className = "gallery-json";
  out.setAttribute("aria-label", "Stored values as JSON");
  out.tabIndex = 0;
  frame.append(form, out);
  effect(() => {
    out.textContent = JSON.stringify(form.form.value.value, null, 2);
  });

  // ui-calendar: on the page, no popup. The values sit away from today's month, so the pictures
  // the visual check compares do not change with the day they are taken.
  const cal = new UiFormElement();
  cal.registry = { dates: { holidays: (d: string) => ["2027-03-17", "2027-04-02", "2027-04-05"].includes(d) } };
  cal.schema = {
    type: "object",
    properties: {
      visit: { title: "Visit day", type: "string", format: "date", widget: "calendar", "x-ui-disabledDates": "holidays", "x-ui-options": { weekNumbers: true, min: "2027-03-03" }, description: "Holidays are greyed out; week numbers are ISO." },
      month: { title: "Billing month", type: "string", widget: "month", "x-ui-options": { min: "2025-01", max: "2027-12" }, description: "Stored as 2027-03." },
      quarter: { title: "Quarter", type: "string", widget: "quarter" },
      year: { title: "Fiscal year", type: "string", widget: "year" },
      week: { title: "Week", type: "string", widget: "week", description: "ISO weeks, Monday to Sunday." },
      estimate: { title: "Estimate", type: "string", format: "duration", description: "Stored as ISO 8601 (PT2H30M); 90 minutes becomes 1 h 30 min when you leave the field." },
      leave: { title: "Leave", type: "integer", widget: "duration", "x-ui-options": { parts: ["day", "hour"], unit: "hour" }, description: "Days and hours, stored as hours." },
      zone: { title: "Time zone", type: "string", widget: "timezone", description: "IANA names with their offset now; search by city or UTC+07." },
      months: { title: "Months", type: "object", widget: "month", "x-ui-range": {}, description: "A range of months, stored half-open as dates." },
      stay: { title: "Stay", type: "object", widget: "calendar", "x-ui-range": { maxSpanDays: 14 }, "x-ui-disabledDates": "holidays", "x-ui-options": { months: 2 }, description: "Two months; the first day starts the range, the second ends it (at most 14 days)." },
    },
  } as UiSchema;
  cal.value = { estimate: "PT2H30M", leave: 30, zone: "Asia/Ho_Chi_Minh", month: "2027-03", quarter: "2027-Q1", year: "2027", week: "2027-W10", months: { from: "2027-01-01", to: "2027-04-01" }, visit: "2027-03-10", stay: { from: "2027-03-29", to: "2027-04-02" } };
  const h = document.createElement("h2");
  h.className = "gallery-subtitle";
  h.textContent = "Dates and times W2 (ui-calendar, ui-month, ui-quarter, ui-year, ui-week, ui-duration, ui-timezone)";
  const out2 = document.createElement("output");
  out2.className = "gallery-log";
  cal.addEventListener("ui-change", () => (out2.textContent = JSON.stringify(cal.value)));
  frame.append(h, cal, out2);

  // Repeating: RRULE strings; the third was made elsewhere and is kept until changed.
  const rep = new UiFormElement();
  rep.schema = {
    type: "object",
    properties: {
      standup: { title: "Stand-up", type: "string", widget: "recurrence", description: "Stored as an RRULE: FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR." },
      rent: { title: "Rent", type: "string", widget: "recurrence" },
      review: { title: "Review", type: "string", widget: "recurrence", description: "A rule richer than these controls: said in words, kept until changed." },
      once: { title: "Reminder", type: "string", widget: "recurrence" },
    },
  } as UiSchema;
  rep.value = { standup: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", rent: "FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=12", review: "FREQ=MONTHLY;BYDAY=MO,TU;BYMONTH=3,9" };
  const hr = document.createElement("h2");
  hr.className = "gallery-subtitle";
  hr.textContent = "Repeating (ui-recurrence)";
  const outR = document.createElement("output");
  outR.className = "gallery-log";
  rep.addEventListener("ui-change", () => (outR.textContent = JSON.stringify(rep.value)));
  frame.append(hr, rep, outR);

  // Rich text: stored as allowed HTML only; pasted Word or web content is cleaned on the way in.
  const rich = new UiFormElement();
  rich.schema = {
    type: "object",
    properties: {
      notes: { title: "Delivery notes", type: "string", widget: "rich-text", maxLength: 500, description: "Paste from Word or a web page: only headings, marks, lists, links, pictures and tables stay." },
      terms: { title: "Terms (read only)", type: "string", widget: "rich-text", readOnly: true },
      readme: { title: "Read me (Markdown)", type: "string", widget: "markdown", description: "Side by side when there is room, Write and Preview tabs when not." },
      query: { title: "Report query", type: "string", widget: "code", "x-ui-options": { language: "sql" }, description: "Tab indents; Escape, then Tab, leaves." },
      settings: { title: "Settings (JSON)", type: "string", widget: "code", "x-ui-options": { language: "json" } },
      rules: {
        title: "Shipping rules",
        type: "object",
        widget: "json",
        description: "Checked against a schema: a rate must be 0 or more, a zone needs a name.",
        "x-ui-options": {
          schema: {
            type: "object",
            properties: {
              currency: { type: "string", enum: ["EUR", "USD", "VND"] },
              zones: { type: "array", items: { type: "object", required: ["name"], properties: { name: { type: "string", minLength: 1 }, rate: { type: "number", minimum: 0 } } } },
              freeOver: { type: ["number", "null"] },
            },
          },
        },
      },
    },
  } as UiSchema;
  rich.value = {
    notes: "<h3>Before you arrive</h3><p>Call <strong>ten minutes</strong> ahead and use the <em>back door</em>.</p><ul><li>Pallets to bay 2</li><li>Cold goods first</li></ul><p>Map: <a href=\"https://example.com/map\">site plan</a></p>",
    query: "-- Sales by store this month\nSELECT store, SUM(total) AS sales\nFROM orders\nWHERE created_at >= '2027-03-01'\nGROUP BY store\nORDER BY sales DESC;",
    settings: "{\n  \"currency\": \"EUR\",\n  \"pageSize\": 50,\n  \"darkMode\": false\n}",
    rules: { currency: "EUR", zones: [{ name: "City", rate: 4.5 }, { name: "Region", rate: -1 }], freeOver: null, express: true },
    readme: "## Opening\n\nDoors open at **8:00**; the *loading bay* at 6:30.\n\n- Badge in at the side gate\n- Coffee in the break room\n\n| Day | Hours |\n|---|---|\n| Mon–Fri | 8–20 |\n| Sat | 9–14 |\n\nMore on the [staff site](https://example.com/staff).",
    terms: "<p>Goods stay ours until paid in full.</p><table><thead><tr><th>Days late</th><th>Fee</th></tr></thead><tbody><tr><td>1–30</td><td>2%</td></tr><tr><td>31+</td><td>5%</td></tr></tbody></table>",
  };
  const hrt = document.createElement("h2");
  hrt.className = "gallery-subtitle";
  hrt.textContent = "Rich text, Markdown, code and JSON (ui-rich-text, ui-markdown, ui-code, ui-json)";
  const outT = document.createElement("output");
  outT.className = "gallery-log";
  rich.addEventListener("ui-change", () => (outT.textContent = JSON.stringify(rich.value)));
  frame.append(hrt, rich, outT);

  // Typed to a shape: a mask, a phone number stored as E.164, a one-time code.
  const h3 = document.createElement("h2");
  h3.className = "gallery-subtitle";
  h3.textContent = "Shaped text (ui-mask, ui-phone, ui-otp)";
  const shaped = new UiFormElement();
  shaped.schema = {
    type: "object",
    required: ["mobile"],
    properties: {
      taxId: { title: "Tax ID", type: "string", widget: "mask", pattern: "^\\d{10}$", "x-ui-options": { mask: "999-999-9999" }, description: "Stored as the 10 digits; paste 123.456.7890 to try." },
      plate: { title: "Licence plate", type: "string", widget: "mask", "x-ui-options": { mask: "AA-9999-*", store: "masked" }, description: "Letters made upper case; stored with the dashes." },
      mobile: { title: "Mobile", type: "string", widget: "phone", pattern: "^\\+[1-9]\\d{6,14}$", "x-ui-options": { country: "VN" }, description: "Stored as E.164; type +44 20 7946 0958 to switch country." },
      office: { title: "Office phone", type: "string", widget: "phone", "x-ui-options": { countries: ["DE", "AT", "CH"] } },
      code: { title: "Sign-in code", type: "string", widget: "otp", minLength: 6, maxLength: 6, description: "Paste the whole code; ui-complete fires when it is full." },
      pin: { title: "PIN", type: "string", widget: "otp", "x-ui-options": { length: 4, secret: true } },
    },
  } as UiSchema;
  shaped.value = { taxId: "1234567890", mobile: "+84901234567", office: "+41446681800" };
  const out3 = document.createElement("output");
  out3.className = "gallery-log";
  const log3 = (): void => void (out3.textContent = JSON.stringify(shaped.value));
  shaped.addEventListener("ui-change", log3);
  shaped.addEventListener("ui-complete", (e) => (out3.textContent = `ui-complete: ${(e as CustomEvent<{ code: string }>).detail.code}`));
  log3();
  frame.append(h3, shaped, out3);

  // Picked, not typed: a slider (one thumb or two), stars, a colour.
  const h4 = document.createElement("h2");
  h4.className = "gallery-subtitle";
  h4.textContent = "Picked values (ui-slider, ui-rating, ui-color, ui-signature, ui-mention, ui-reference-map)";
  const picked = new UiFormElement();
  // Teams for "Commission by team" (ui-reference-map): a field per team of the "service" kind.
  picked.data = new UiDataClient(new UiMemoryAdapter({ teams: [{ id: 1, name: "Hair", kind: "service" }, { id: 2, name: "Nails", kind: "service" }, { id: 3, name: "Spa", kind: "service" }, { id: 4, name: "Retail", kind: "product" }] }));
  picked.schema = {
    type: "object",
    properties: {
      volume: { title: "Volume", type: "integer", widget: "slider", minimum: 0, maximum: 100, multipleOf: 5, "x-ui-options": { format: { style: "unit", unit: "percent" } } },
      price: { title: "Price range", type: "object", widget: "slider", minimum: 0, maximum: 500, multipleOf: 50, properties: { from: { type: "number" }, to: { type: "number" } }, "x-ui-options": { ticks: true, labels: true, format: { style: "currency", currency: "USD", maximumFractionDigits: 0 } } },
      score: { title: "Your rating", type: "number", widget: "rating", maximum: 5, "x-ui-options": { half: true }, description: "Arrows step by half a star; click the value again to clear it." },
      brand: { title: "Brand colour", type: "string", widget: "color", pattern: "^#[0-9a-f]{6}$", description: "Type #0f766e, rgb(…), hsl(…) or a name like teal." },
      accent: { title: "Accent (drawn picker)", type: "string", widget: "color", "x-ui-options": { picker: "drawn" }, description: "The swatch opens a drawn area and hue bar instead of the system's dialog." },
      photo: { title: "Photo", type: "string", widget: "photo", "x-ui-options": { nameField: "name", store: "data-url", size: 128 }, description: "Initials until a picture is chosen, pasted or dropped." },
      name: { title: "Name", type: "string", default: "Ann Lee" },
      commission: {
        title: "Commission by team",
        type: "object",
        additionalProperties: { type: "number", minimum: 0, maximum: 100, default: 0 },
        widget: "reference-map",
        "x-ui-options": { resource: "teams", filter: { kind: "service" }, labelField: "name", value: { widget: "percent" }, cols: 3 },
        description: "A field per service team; an empty one counts as 0 %.",
      },
      hours: { title: "Working hours", type: "array", widget: "week-hours", "x-ui-options": { reference: [1, 2, 3, 4, 5].map((day) => ({ day, enabled: true, start: "09:00", end: "18:00" })) }, description: "Days that differ from business hours (Mon–Fri 09:00–18:00) are outlined." },
      signature: { title: "Signature", type: "string", widget: "signature", description: "Draw with a finger, pen or mouse, or type your name." },
      comment: {
        title: "Comment",
        type: "string",
        widget: "mention",
        description: "Type @ for a person, # for an order.",
        "x-ui-options": {
          mentions: [
            { trigger: "@", items: [{ id: "u1", label: "Ann Lee" }, { id: "u2", label: "Ben Moss" }, { id: "u3", label: "Cara Park" }, { id: "u4", label: "Émile Martin" }] },
            { trigger: "#", items: [{ id: "42", label: "ORD-0042" }, { id: "43", label: "ORD-0043" }] },
          ],
        },
      },
    },
  } as UiSchema;
  picked.value = { volume: 40, price: { from: 100, to: 300 }, score: 3.5, commission: { "1": 12.5 }, brand: "#2563eb", comment: "@[Ann Lee](u1), can you check #[ORD-0042](42)?" };
  const out4 = document.createElement("output");
  out4.className = "gallery-log";
  // The signature is a long data URL: the log shows its size only.
  const log4 = (): void => void (out4.textContent = JSON.stringify(picked.value, (k, v) => (k === "signature" && typeof v === "string" ? `(${v.length} characters of SVG)` : v)));
  picked.addEventListener("ui-change", log4);
  log4();
  frame.append(h4, picked, out4);
}
