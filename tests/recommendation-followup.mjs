import {test} from "node:test";
import assert from "node:assert/strict";
import {wantsMorePicks} from "../src/selection.ts";

test("natural recommendation follow-ups and speech recognition homophones", () => {
  for (const phrase of [
    "Can you give me more pics?", "Can you give me more picks?",
    "Could you show me some more options please?", "Do you have any other suggestions?",
    "I'd like more recommendations", "Can I get different ones?", "more",
    "show me more", "give me more", "refresh", "try again", "another set",
    "something different", "what else do you have?",
  ]) assert.equal(wantsMorePicks(phrase, true), true, phrase);
});

test("genuine image requests, unrelated questions and negations do not refresh", () => {
  for (const phrase of ["Can you give me more pics?", "more pics", "more pic"])
    assert.equal(wantsMorePicks(phrase, false), false, phrase);
  for (const phrase of ["show me more pictures", "give me more pics of cats", "do not give me more picks",
    "what are picks", "can you explain that more simply", "more information about the artist",
    "I want to look at my photos"])
    assert.equal(wantsMorePicks(phrase, true), false, phrase);
  assert.equal(wantsMorePicks("can you give me more picks?", false), true);
});
