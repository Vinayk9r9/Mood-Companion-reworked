import {test} from "node:test";
import assert from "node:assert/strict";
import {moodQuestion, menuNavigation, menuQuestion} from "../src/appQuestions.ts";

test("answer precise current mood queries from local state, clarify ambiguous speech", () => {
  for (const q of ["What is my mood right now?", "Before that, can you tell me what was my mood right now?",
    "Current mood", "How am I feeling now?", "what's my mood?", "tell me my current mood"])
    assert.equal(moodQuestion(q), "mood", q);
  assert.equal(moodQuestion("Before that, can you tell me what was my board right now?"), "ambiguous");
  for (const q of ["what is a mood board?", "what was my board game", "what is my mood disorder?",
    "what was my mood yesterday", "I feel happy", "what is a mood"])
    assert.equal(moodQuestion(q), null, q);
});
test("specific app navigation remains separate from recommendation and factual questions", () => {
  for (const q of ["Open journal", "Take me to my journal", "show me my mood history", "journal", "history"])
    assert.deepEqual(menuNavigation(q), {kind:"page",page:6}, q);
  assert.deepEqual(menuNavigation("Okay, take me to my Jordan's"), {kind:"clarify-journal"});
  assert.deepEqual(menuNavigation("Could you take me to my saved list?"), {kind:"page",page:7});
  for (const q of ["I know Jordan", "what is the history of music", "show me music", "Could you show me music?", "music", "show me movies",
    "don't take me to my journal", "recommend a movie"])
    assert.equal(menuNavigation(q), null, q);
  assert.deepEqual(menuNavigation("Open settings"), {kind:"page",page:8});
  assert.deepEqual(menuNavigation("Open preferences"), {kind:"page",page:8});
  assert.equal(menuQuestion("and it is in the menu"), true);
  assert.equal(menuQuestion("what's in the menu?"), true);
  assert.equal(menuQuestion("what's on the restaurant menu?"), false);
});
