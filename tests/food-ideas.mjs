import {test} from "node:test";
import assert from "node:assert/strict";
import {defaults} from "../src/core.ts";
import {mealCooldown, mealIdea, popupDue, foodProviders} from "../src/foodIdeas.ts";

test("meal popups opt in and have a three-hour cooldown", () => {
  assert.equal(defaults.foodSuggestions, false);
  assert.equal(popupDue(0, 100), true);
  assert.equal(popupDue(100, 101), false);
  assert.equal(popupDue(100, 100+mealCooldown-1), false);
  assert.equal(popupDue(100, 100+mealCooldown), true);
});
test("meal ideas vary by time and mood, and links share no mood or location", () => {
  const morning = new Date(2026,0,1,8), afternoon = new Date(2026,0,1,13);
  assert.notEqual(mealIdea("Happy",morning),mealIdea("Sad",morning));
  assert.notEqual(mealIdea("Happy",morning),mealIdea("Happy",afternoon));
  assert.equal(foodProviders("IN").length,2);
  assert.equal(foodProviders("XX").length,0);
  for (const p of foodProviders("IN")) {
    const url = new URL(p.url);
    assert.equal(url.protocol,"https:");
    assert.equal(url.search,"");
    assert.equal(url.pathname,"/");
  }
});
