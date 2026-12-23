import { test } from "node:test";
import assert from "node:assert/strict";
import { sample, summarize } from "../src/expressionBench.ts";

test("only count a matched, valid pair and keep expression-label data only", () => {
  const raw = { scores: { Happy: 0.9, Sad: 0.1 }, ms: 5 };
  assert.equal(sample("Happy", { mobilefacenet: raw }), null);
  assert.equal(
    sample("Uncertain", { mobilefacenet: raw, emotiefflib: raw }),
    null,
  );
  assert.deepEqual(
    sample("Sad", { mobilefacenet: raw, emotiefflib: raw }).mobilefacenet,
    { label: "Happy", ms: 5 },
  );
});
test("per-class precision, recall and macro F1 include abstentions", () => {
  const data = [
    ["Sad", "Sad"],
    ["Sad", "Happy"],
    ["Happy", "Happy"],
    ["Happy", "Uncertain"],
  ].map(([expected, label], i) => ({
    expected,
    emotiefflib: { label, ms: i + 1 },
  }));
  const r = summarize(data, "emotiefflib");
  assert.equal(r.labelsTested, 2);
  assert.equal(r.rows.find((x) => x.label === "Sad").precision, 1);
  assert.equal(r.rows.find((x) => x.label === "Happy").recall, 0.5);
  assert.equal(r.medianMs, 2.5);
  assert.equal(r.p95Ms, 4);
  assert.equal(r.accuracy, 0.5);
  assert.equal(r.macroF1, (2 / 3 + 0.5) / 2);
  assert.equal(r.matrix[0][7], 1);
  assert.equal(summarize([], "mobilefacenet").macroF1, null);
});
