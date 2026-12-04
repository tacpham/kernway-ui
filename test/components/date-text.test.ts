// Dates typed and shown in the person's order (the drawn picker's text box).
import { test } from "node:test";
import assert from "node:assert/strict";
import { datePattern, dayHint, dayText, parseDay, parseTime } from "../../src/components/date/date-format.ts";

test("datePattern: the order and mark of a locale's numeric dates", () => {
  assert.deepEqual(datePattern("en-US"), { order: ["month", "day", "year"], separator: "/" });
  assert.deepEqual(datePattern("en-GB").order, ["day", "month", "year"]);
  assert.deepEqual(datePattern("de").order, ["day", "month", "year"]);
  assert.equal(datePattern("de").separator, ".");
  assert.deepEqual(datePattern("ja").order, ["year", "month", "day"]);
});

test("dayText and dayHint: shown in the locale's order", () => {
  assert.equal(dayText("2026-12-05", "en-GB"), "05/12/2026");
  assert.equal(dayText("2026-12-05", "en-US"), "12/05/2026");
  assert.equal(dayText("2026-12-05", "de"), "05.12.2026");
  assert.equal(dayText("not a day", "en-GB"), "");
  assert.equal(dayHint("en-GB"), "dd/mm/yyyy");
  assert.equal(dayHint("en-US"), "mm/dd/yyyy");
});

test("parseDay: read in the locale's order, any marks, short years, real days only", () => {
  assert.equal(parseDay("5/12/2026", "en-GB"), "2026-12-05");
  assert.equal(parseDay("12/5/2026", "en-US"), "2026-12-05");
  assert.equal(parseDay("05.12.26", "de"), "2026-12-05");
  assert.equal(parseDay("5 12 2026", "en-GB"), "2026-12-05");
  assert.equal(parseDay("31/02/2026", "en-GB"), undefined);
  assert.equal(parseDay("5/12", "en-GB"), undefined);
  assert.equal(parseDay("", "en-GB"), undefined);
});

test("parseTime: hours and minutes, with or without a mark", () => {
  assert.equal(parseTime("14:30"), "14:30");
  assert.equal(parseTime("9.5"), "09:05");
  assert.equal(parseTime("930"), "09:30");
  assert.equal(parseTime("1430"), "14:30");
  assert.equal(parseTime("9"), "09:00");
  assert.equal(parseTime("24:00"), undefined);
  assert.equal(parseTime("abc"), undefined);
});
