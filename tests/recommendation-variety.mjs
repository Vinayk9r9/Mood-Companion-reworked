import { test } from "node:test";
import assert from "node:assert/strict";
import { rank, defaults, filters } from "../src/core.ts";

test("new offline picks rotate without losing or duplicating eligible items", () => {
  const pick = seed => rank(defaults, filters, {}, {}, "Happy", "Match", seed, 9);
  const first = pick(0), second = pick(1);
  assert.deepEqual(first.map(i=>i.id).sort(), second.map(i=>i.id).sort());
  assert.notDeepEqual(first.filter(i=>i.kind==="Music").slice(0,3).map(i=>i.id),
    second.filter(i=>i.kind==="Music").slice(0,3).map(i=>i.id));
  assert.deepEqual(pick(1), second);
});
