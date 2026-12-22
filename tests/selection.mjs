import {test} from "node:test";
import assert from "node:assert/strict";
import {choiceIndex, choicePrompt} from "../src/selection.ts";
test("explicit choice by title, number or ordinal", () => {
  const titles = ["Blue Sky", "Quiet Piano", "Morning Light"];
  for (const input of ["number two", "play the second one", "Quiet Piano", "2", "select option 2", "How about Quiet Piano?", "What about Quiet Piano?"])
    assert.equal(choiceIndex(input, titles), 1);
  assert.equal(choiceIndex("recommend music", titles), null);
  assert.equal(choiceIndex("three", titles.slice(0,2)), -1);
  assert.equal(choiceIndex("Blue Sky", ["Blue Sky", "Blue Sky"]), null);
  assert.match(choicePrompt(titles, "music"), /Which would you like to listen to/);
  assert.match(choicePrompt(titles, "activity"), /Which would you like to try/);
});
