import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeMentions, encodeMentions, mentionQuery, mentionsOf } from "../../src/components/mention/mention-model.ts";

test("mention: tokens decode to shown text and back", () => {
  const value = "Ask @[Ann Lee](u1) about #[ORD-0042](42), cc @[Ann](u7).";
  const { text, mentions } = decodeMentions(value);
  assert.equal(text, "Ask @Ann Lee about #ORD-0042, cc @Ann.");
  assert.deepEqual(mentions.map((m) => m.id), ["u1", "42", "u7"]);
  assert.equal(encodeMentions(text, mentions), value);
  // A mention broken by an edit is plain text again; a longer word is not a mention.
  assert.equal(encodeMentions("Ask @Ann Le about @Anna", mentions), "Ask @[Ann](u7) Le about @Anna");
  assert.deepEqual(mentionsOf("no mentions"), []);
  assert.equal(encodeMentions("plain", []), "plain");
});

test("mention: the query being typed before the caret", () => {
  assert.deepEqual(mentionQuery("Hi @an", 6, ["@"]), { trigger: "@", at: 3, q: "an" });
  assert.deepEqual(mentionQuery("@", 1, ["@", "#"]), { trigger: "@", at: 0, q: "" });
  assert.deepEqual(mentionQuery("see (#ord", 9, ["@", "#"]), { trigger: "#", at: 5, q: "ord" });
  assert.equal(mentionQuery("mail me@host", 12, ["@"]), null);
  assert.equal(mentionQuery("Hi @ann lee", 11, ["@"]), null);
  assert.equal(mentionQuery("Hi @an", 6, ["#"]), null);
});
