import { test } from "node:test";
import assert from "node:assert/strict";
import { Tracker, rank, defaults, filters } from "../src/core.ts";
test("stability and uncertainty", () => {
  let t = new Tracker();
  for (let n = 0; n < 12; n++)
    assert.equal(t.update({ Happy: 0.51, Sad: 0.49 }), "Uncertain");
  t.clear();
  for (let n = 0; n < 8; n++)
    assert.equal(t.update({ Happy: n % 2, Sad: 1 - (n % 2) }), "Uncertain");
  t.clear();
  for (let n = 0; n < 4; n++)
    assert.equal(
      t.update({ Happy: 0.95, Sad: 0.05 }),
      n < 3 ? "Uncertain" : "Happy",
    );
});
test("ranking, duration, feedback, platform and language", () => {
  const picks = (f = {}, fb = {}, meta = {}) =>
    rank(defaults, { ...filters, ...f }, fb, meta, "Happy", "Match", 0, 9);
  assert(picks()[0].mood.includes("Happy"));
  assert(picks({ minutes: 10 }).every((x) => x.min <= 10));
  assert(
    !picks({}, { "A Walk": { hide: true } }).some((x) => x.title === "A Walk"),
  );
  assert.equal(picks({ language: "Japanese" })[0].title, "My Neighbor Totoro");
  assert.equal(
    picks(
      { platform: "Example" },
      {},
      { "tv/82728": { providers: ["Example"] } },
    )[0].title,
    "Bluey",
  );
  const start = performance.now();
  for (let n = 0; n < 1000; n++) picks();
  console.log("mean ranking ms", (performance.now() - start) / 1000);
});
