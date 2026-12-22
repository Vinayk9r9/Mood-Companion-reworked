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

test("each original soundboard and meme has a GIF and reduced-motion still",async()=>{
  const {readFileSync}=await import("node:fs");
  for (const id of new Set([...funCards("Uncertain").map(c=>c.id),...soundboard.map(s=>s.gif)])) {
    const gif=readFileSync(new URL("../public/fun-gifs/"+id+".gif",import.meta.url));
    const still=readFileSync(new URL("../public/fun-gifs/"+id+".png",import.meta.url));
    assert.equal(gif.subarray(0,6).toString(),"GIF89a");
    assert.equal(still.subarray(1,4).toString(),"PNG");
    assert.ok(gif.length<50000);
  }
});
