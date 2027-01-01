import {test} from "node:test";
import assert from "node:assert/strict";
import {voicePhase} from "../src/voiceUi.ts";

test("voice states separate listening, processing, speaking and inactive sessions", () => {
  assert.equal(voicePhase("Standby · waiting for wake phrase",true),"listening");
  assert.equal(voicePhase("Awake · say your command",true),"listening");
  assert.equal(voicePhase("Dictating · microphone on",true),"listening");
  assert.equal(voicePhase("Listening",false),"idle");
  assert.equal(voicePhase("Processing",true),"working");
  assert.equal(voicePhase("Transcribing locally · microphone off",true),"working");
  assert.equal(voicePhase("Wake recognized · microphone paused for chime",true),"working");
  assert.equal(voicePhase("Speaking · microphone paused",true),"speaking");
  assert.equal(voicePhase("Local voice disconnected · microphone off",false),"idle");
});
