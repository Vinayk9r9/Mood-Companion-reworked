import { test } from "node:test";
import assert from "node:assert/strict";
import { Tracker, rank, defaults, filters, currentMood } from "../src/core.ts";

test("live mood context updates independently of held recommendations", () => {
  const tracker = new Tracker();
  let live = "Uncertain";
  for (let n = 0; n < 4; n++) live = tracker.update({ Happy: 0.95, Sad: 0.05 });
  const held = currentMood("", true, live);
  assert.deepEqual(held, { name: "Happy", source: "camera" });
  for (let n = 0; n < 12; n++)
    live = tracker.update({ Happy: 0.05, Sad: 0.95 });
  const fresh = currentMood("", true, live);
  assert.deepEqual(fresh, { name: "Sad", source: "camera" });
  assert.equal(held.name, "Happy");
  const picks = (name) => rank(defaults, filters, {}, {}, name, "Match", 0, 12);
  assert(picks(held.name)[0].mood.includes("Happy"));
  assert(picks(fresh.name)[0].mood.includes("Sad"));
  assert.notEqual(picks(held.name)[0].id, picks(fresh.name)[0].id);
  assert.deepEqual(currentMood("Neutral", true, live), {
    name: "Neutral",
    source: "manual",
  });
  assert.deepEqual(currentMood("", false, live), {
    name: "Uncertain",
    source: "none",
  });
  assert.deepEqual(currentMood("", true, "Uncertain"), {
    name: "Uncertain",
    source: "none",
  });
  assert(!picks("Uncertain").some((i) => i.why.includes("Uncertain pick")));
});
