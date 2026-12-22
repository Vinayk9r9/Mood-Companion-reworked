import {test} from "node:test";
import assert from "node:assert/strict";
import {funCards,soundboard} from "../src/funMode.ts";
test("fun mode uses mood-matched original cards with bounded local tones",()=>{
  const sad=funCards("Sad");
  assert.ok(sad.length);
  assert.ok(sad.every(card=>card.mood.includes("Sad")));
  assert.ok(funCards("Angry").every(card=>card.mood.includes("Angry")));
  assert.ok(funCards("Uncertain").length>sad.length);
  assert.ok(sad.every(card=>card.sound.length<=3&&card.sound.every(note=>note>0&&note<1000)));
});

test("soundboard has eight unique bounded original audio patterns",()=>{
  assert.equal(soundboard.length,8);
  assert.equal(new Set(soundboard.map(s=>s.id)).size,8);
  assert.ok(soundboard.every(s=>s.notes.length<=4&&s.notes.every(n=>n>0&&n<=1200)));
});
