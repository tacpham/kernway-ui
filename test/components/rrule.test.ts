import { test } from "node:test";
import assert from "node:assert/strict";
import { formatRRule, occurrences, parseRRule } from "../../src/components/recurrence/rrule.ts";
import { localToUtc, utcToLocal } from "../../src/components/date/date-format.ts";

test("rrule: read and write", () => {
  assert.deepEqual(parseRRule("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=10"), { freq: "WEEKLY", interval: 2, byDay: [{ day: "MO" }, { day: "WE" }], count: 10 });
  assert.deepEqual(parseRRule("FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20270331"), { freq: "MONTHLY", interval: 1, byDay: [{ day: "FR", n: -1 }], until: "2027-03-31" });
  assert.equal(parseRRule("FREQ=MONTHLY;UNTIL=20270331T225959Z")!.until, "2027-03-31T22:59:59Z");
  for (const bad of ["", "FREQ=HOURLY", "FREQ=WEEKLY;BYDAY=2MO", "FREQ=DAILY;COUNT=0", "FREQ=DAILY;COUNT=2;UNTIL=20270101", "FREQ=MONTHLY;BYSETPOS=1", "FREQ=DAILY;FREQ=DAILY", "FREQ=MONTHLY;BYMONTHDAY=32", "FREQ=YEARLY;BYMONTH=13", "FREQ=DAILY;INTERVAL=x"]) assert.equal(parseRRule(bad), null, bad);
  const text = "FREQ=YEARLY;INTERVAL=2;BYMONTH=3;BYDAY=2SU;UNTIL=20300101";
  assert.equal(formatRRule(parseRRule(text)!), text);
});

test("rrule: daily, weekly, monthly and yearly series", () => {
  const r = (t: string, start: string, range = {}): string[] => occurrences(parseRRule(t)!, start, range);
  assert.deepEqual(r("FREQ=DAILY;INTERVAL=2;COUNT=3", "2026-12-30T09:00"), ["2026-12-30T09:00", "2027-01-01T09:00", "2027-01-03T09:00"]);
  assert.deepEqual(r("FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR;COUNT=3", "2026-12-04T09:00"), ["2026-12-04T09:00", "2026-12-07T09:00", "2026-12-08T09:00"]);
  // Weekly from a Wednesday on Monday and Friday: the start counts, then Friday, then Monday.
  assert.deepEqual(r("FREQ=WEEKLY;BYDAY=MO,FR;COUNT=4", "2026-12-02T10:00"), ["2026-12-02T10:00", "2026-12-04T10:00", "2026-12-07T10:00", "2026-12-11T10:00"]);
  assert.deepEqual(r("FREQ=WEEKLY;INTERVAL=2;UNTIL=20261231", "2026-12-01T08:00"), ["2026-12-01T08:00", "2026-12-15T08:00", "2026-12-29T08:00"]);
  // The 31st: months without one are skipped; the last day: -1.
  assert.deepEqual(r("FREQ=MONTHLY;COUNT=3", "2027-01-31T12:00"), ["2027-01-31T12:00", "2027-03-31T12:00", "2027-05-31T12:00"]);
  assert.deepEqual(r("FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3", "2027-01-31T12:00"), ["2027-01-31T12:00", "2027-02-28T12:00", "2027-03-31T12:00"]);
  assert.deepEqual(r("FREQ=MONTHLY;BYDAY=-1FR;COUNT=3", "2026-12-25T15:00"), ["2026-12-25T15:00", "2027-01-29T15:00", "2027-02-26T15:00"]);
  assert.deepEqual(r("FREQ=MONTHLY;BYDAY=2TU", "2026-12-08T09:00", { limit: 2 }), ["2026-12-08T09:00", "2027-01-12T09:00"]);
  // Yearly: 29 February only in leap years; the second Sunday of March.
  assert.deepEqual(r("FREQ=YEARLY;COUNT=2", "2028-02-29T00:00"), ["2028-02-29T00:00", "2032-02-29T00:00"]);
  assert.deepEqual(r("FREQ=YEARLY;BYMONTH=3;BYDAY=2SU;COUNT=2", "2027-03-14T10:00"), ["2027-03-14T10:00", "2028-03-12T10:00"]);
});

test("rrule: a window, exceptions, an impossible rule ends", () => {
  const rule = parseRRule("FREQ=DAILY")!;
  assert.deepEqual(occurrences(rule, "2026-12-01T09:00", { from: "2026-12-10T00:00", to: "2026-12-13T00:00", except: ["2026-12-11T09:00"] }), ["2026-12-10T09:00", "2026-12-12T09:00"]);
  assert.deepEqual(occurrences(parseRRule("FREQ=MONTHLY;BYMONTH=2;BYMONTHDAY=30")!, "2026-01-30T09:00", { limit: 5 }), ["2026-01-30T09:00"]);
});

test("rrule: wall-clock times stay put across a clock change", () => {
  // 09:00 in Berlin every week across the end of summer time (2026-10-25).
  const zone = "Europe/Berlin";
  const starts = occurrences(parseRRule("FREQ=WEEKLY;COUNT=3")!, utcToLocal("2026-10-18T07:00:00Z", zone), { timeZone: zone }).map((l) => localToUtc(l, zone));
  assert.deepEqual(starts, ["2026-10-18T07:00:00.000Z", "2026-10-25T08:00:00.000Z", "2026-11-01T08:00:00.000Z"]);
  // UNTIL as an instant is read in the series' zone.
  const until = occurrences(parseRRule("FREQ=DAILY;UNTIL=20261020T070000Z")!, "2026-10-18T09:00", { timeZone: zone, toLocal: utcToLocal });
  assert.deepEqual(until, ["2026-10-18T09:00", "2026-10-19T09:00", "2026-10-20T09:00"]);
});

test("rrule: in words", async () => {
  const { describeRRule } = await import("../../src/components/recurrence/describe.ts");
  const say = (text: string): string => describeRRule(parseRRule(text)!, "en-US");
  assert.equal(say("FREQ=DAILY"), "Every day");
  assert.equal(say("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=10"), "Every 2 weeks on Monday and Wednesday, 10 times");
  assert.equal(say("FREQ=MONTHLY;BYDAY=-1FR;UNTIL=20270331"), "Every month on the last Friday, until March 31, 2027");
  assert.equal(say("FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=1"), "Every month on the last day, once");
  assert.equal(say("FREQ=MONTHLY;BYMONTHDAY=1,-3"), "Every month on day 1 and on 2 days before the last day");
  assert.equal(say("FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=14"), "Every year on March 14");
  assert.equal(say("FREQ=YEARLY;BYMONTH=3;BYDAY=2SU"), "Every year on the second Sunday in March");
  assert.equal(say("FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=1,15"), "Every 3 months on day 1 and 15");
});
