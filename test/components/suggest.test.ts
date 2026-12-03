import { test } from "node:test";
import assert from "node:assert/strict";
import { findMatch, matchSuggestions, splitMatch } from "../../src/components/autocomplete/suggest.ts";

const cities = ["Amsterdam", "Berlin", "Kraków", "Łódź", "Los Angeles", "New York", "São Paulo", "Zürich", "Lisbon", "Paris"];

test("suggest: case and accents are ignored, letters with strokes too", () => {
  assert.deepEqual(matchSuggestions(cities, "sao"), ["São Paulo"]);
  assert.deepEqual(matchSuggestions(cities, "KRAKOW"), ["Kraków"]);
  assert.deepEqual(matchSuggestions(cities, "lodz"), ["Łódź"]);
  assert.deepEqual(matchSuggestions(cities, "zur"), ["Zürich"]);
  assert.deepEqual(matchSuggestions(["Straße"], "strasse"), ["Straße"]);
});

test("suggest: starts-with first, then a word start, then anywhere; list order within a rank", () => {
  assert.deepEqual(matchSuggestions(cities, "l"), ["Łódź", "Los Angeles", "Lisbon", "Berlin", "São Paulo"]);
  assert.deepEqual(matchSuggestions(cities, "an"), ["Los Angeles"]);
  assert.deepEqual(matchSuggestions(cities, "york"), ["New York"]);
  assert.deepEqual(matchSuggestions(["Pine Road", "Roadside", "Broad Street"], "road"), ["Roadside", "Pine Road", "Broad Street"]);
});

test("suggest: empty text gives the first ones; limit; duplicates dropped", () => {
  assert.deepEqual(matchSuggestions(cities, "", 3), ["Amsterdam", "Berlin", "Kraków"]);
  assert.deepEqual(matchSuggestions(cities, "  "), cities.slice(0, 8));
  assert.deepEqual(matchSuggestions(["a1", "a1", "a2"], "a"), ["a1", "a2"]);
  assert.deepEqual(matchSuggestions(cities, "xyz"), []);
});

test("suggest: the matched part is cut in the label's own characters", () => {
  assert.deepEqual(findMatch("São Paulo", "sao"), [0, 3]);
  assert.deepEqual(splitMatch("São Paulo", "paul"), [{ text: "São ", match: false }, { text: "Paul", match: true }, { text: "o", match: false }]);
  assert.deepEqual(splitMatch("Straße 5", "strasse"), [{ text: "Straße", match: true }, { text: " 5", match: false }]);
  // A decomposed accent (e + combining mark) stays with its letter.
  assert.deepEqual(splitMatch("Cafe\u0301 Bar", "cafe"), [{ text: "Cafe\u0301", match: true }, { text: " Bar", match: false }]);
  assert.deepEqual(splitMatch("Berlin", "x"), [{ text: "Berlin", match: false }]);
  assert.deepEqual(splitMatch("😀 Smile", "smile"), [{ text: "😀 ", match: false }, { text: "Smile", match: true }]);
});
