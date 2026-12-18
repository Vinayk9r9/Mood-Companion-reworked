import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogueMode, discoveryKey } from "../src/onlineState.ts";

test("online first never displays fallback while loading or successful", () => {
  assert.equal(catalogueMode(true, "idle"), "loading");
  assert.equal(catalogueMode(true, "loading"), "loading");
  assert.equal(catalogueMode(true, "ready"), "online");
  assert.equal(catalogueMode(true, "fallback"), "offline");
  assert.equal(catalogueMode(false, "ready"), "offline");
  assert.equal(catalogueMode(false, "loading"), "offline");
});

test("discovery key follows held mood, not navigation or live frames", () => {
  assert.equal(
    discoveryKey("IN", "Happy", "Match", 0),
    discoveryKey("IN", "Happy", "Match", 0),
  );
  assert.notEqual(
    discoveryKey("IN", "Happy", "Match", 0),
    discoveryKey("IN", "Sad", "Match", 0),
  );
  assert.notEqual(
    discoveryKey("IN", "Happy", "Match", 0),
    discoveryKey("US", "Happy", "Match", 0),
  );
  assert.notEqual(
    discoveryKey("IN", "Happy", "Match", 0),
    discoveryKey("IN", "Happy", "Change", 20),
  );
});
