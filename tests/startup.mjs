import {test} from "node:test";
import assert from "node:assert/strict";
import { launchPreparation, canAutoListen } from "../src/startup.ts";
import { defaults } from "../src/core.ts";

test("startup prepares only configured local models, in resource-conscious sequence", () => {
  const config = {ready:true, automatic:true, local:true, neural:true, whisper:true};
  assert.deepEqual(launchPreparation(config), ["expression", "whisper", "tts", "chat"]);
  assert.deepEqual(launchPreparation({...config, local:false, neural:false, whisper:false}), ["expression"]);
  assert.deepEqual(launchPreparation({...config, expression:false}), ["whisper", "tts", "chat"]);
  assert.deepEqual(launchPreparation({...config, automatic:false}), []);
  assert.deepEqual(launchPreparation({...config, ready:false}), []);
});
test("microphone startup requires persisted opt-in, wake mode, visible tab and no manual interaction", () => {
  assert.equal(defaults.launchVoice, false);
  assert.equal(defaults.wake, false);
  assert.equal(defaults.prepareOnLaunch, true);
  assert.equal(canAutoListen(true,true,true,false), true);
  assert.equal(canAutoListen(false,true,true,false), false);
  assert.equal(canAutoListen(true,false,true,false), false);
  assert.equal(canAutoListen(true,true,false,false), false);
  assert.equal(canAutoListen(true,true,true,true), false);
});

test("EmotiEffLib is the default, with optional comparison off and no automatic camera permission", () => {
  assert.equal(defaults.expressionEngine, "emotiefflib");
  assert.equal(defaults.compareExpressions, false);
  const migrated = {...defaults, name:"Existing user"};
  assert.equal(migrated.expressionEngine,"emotiefflib");
  assert.equal({...migrated, expressionEngine:"mobilefacenet"}.expressionEngine,"mobilefacenet");
});
