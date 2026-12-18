import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveChatMode, chatPayload} from "../src/chatMode.ts";
test("legacy local settings and new basic default", () => {
  assert.equal(resolveChatMode("", true), "local");
  assert.equal(resolveChatMode("", false), "basic");
  assert.equal(resolveChatMode("hosted", true), "hosted");
});
test("mode keeps private and hosted conversation histories separate", () => {
  const local = [{role:"user",content:"Private local question"}];
  const hosted = [{role:"user",content:"Earlier hosted question"}];
  assert.deepEqual(chatPayload("hosted", true, "Question", local, hosted), {
    mode:"hosted", hosted_consent:true, question:"Question", history:[], hosted_history:hosted,
  });
  assert.deepEqual(chatPayload("auto", false, "Question", local, hosted), {
    mode:"auto", hosted_consent:false, question:"Question", history:local, hosted_history:[],
  });
  assert.deepEqual(chatPayload("local", true, "Question", local, hosted), {
    mode:"local", hosted_consent:false, question:"Question", history:local, hosted_history:[],
  });
});
