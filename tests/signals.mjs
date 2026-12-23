import { test } from "node:test";
import assert from "node:assert/strict";
import { fuse, personalClause } from "../src/signals.ts";
import { parseMoodReport } from "../src/moodHistory.ts";
import { defaults } from "../src/core.ts";

test("separate self report and requested experience, including speech transcripts", () => {
  assert.deepEqual(
    parseMoodReport("I'm sad, but I want something funny", true),
    { mood: "Sad", request: "i want something funny" },
  );
  assert.equal(
    parseMoodReport("I'm happy. Can you suggest a movie?", false).mood,
    "Happy",
  );
  for (const q of [
    "I feel sad and angry",
    "I am not sad",
    "I'm happy with the movie",
    "My friend is sad",
    "I am sad but I want to feel happy",
  ])
    assert.equal(parseMoodReport(q, false), null);
});
test("only classify first-person statements and separate the requested genre", () => {
  assert.equal(defaults.voiceSignal, false);
  assert.equal(defaults.textSignal, false);
  assert.equal(
    personalClause("I had a rough day. Can you suggest something funny?"),
    "i had a rough day",
  );
  assert.equal(
    personalClause("I'm feeling proud of myself, recommend a movie"),
    "i'm feeling proud of myself",
  );
  for (const q of [
    "I feel sad and frustrated",
    "My friend is sad",
    "I am not happy",
    "I want sad music",
    "I said I'm sad",
    "I'm watching a sad movie",
    "I'm not angry",
    "I feel sad but excited",
    "I like that song",
    "Recommend Inside Out",
    "I feel sad or angry",
  ])
    assert.equal(personalClause(q), "");
});
test("fusion abstains on conflict and uncertain signals and never suggests camera alone", () => {
  const sad = { label: "Sad", status: "ok", score: 0.91 };
  const happy = { ...sad, label: "Happy" };
  assert.equal(fuse("Uncertain", sad, happy).agreement, "conflict");
  assert.equal(fuse("Happy", sad, sad).proposal, null);
  assert.equal(fuse("Sad", sad, sad).agreement, "agree");
  assert.equal(fuse("Uncertain", sad, sad).proposal, "Sad");
  assert.equal(fuse("Uncertain", sad).agreement, "single");
  assert.equal(
    fuse("Uncertain", { ...sad, score: 0.45 }, { status: "missing" }).proposal,
    null,
  );
  assert.equal(
    fuse("Sad", undefined, { status: "insufficient" }).proposal,
    null,
  );
  assert.equal(fuse("Uncertain").agreement, "none");
});
