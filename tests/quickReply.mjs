import test from "node:test";
import assert from "node:assert/strict";
import { quickReply } from "../src/quickReply.ts";
test("exact greetings and thanks bypass model, not general questions or actions", () => {
  for (const q of ["Hi!", " good morning ", "Thank you."]) assert.ok(quickReply(q));
  for (const q of ["Hello, recommend music", "What is jazz?", "thanks but save this", "stop listening"]) assert.equal(quickReply(q), null);
});
